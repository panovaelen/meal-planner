// Server-side bridge to Mealie. The browser never sees the Mealie token.
// Config comes from environment variables (set by the infra team on the container):
//   MEALIE_URL    e.g. https://mealie.kotah.ru
//   MEALIE_API_TOKEN  a Mealie API token for this app
import type { IncomingMessage, ServerResponse } from 'node:http'

// ---------- Types shared with the frontend (src/api.ts mirrors these) ----------

export type WeekMeal = {
  entryId: number // Mealie meal plan entry id
  slot: string // Breakfast, Lunch, Dinner, Side, ...
  name: string
  isRecipe: boolean // false for a text note entry
  recipeSlug?: string
  photo?: string // URL served by this server, e.g. /api/image/<recipeId>
  side?: string
}
export type WeekDay = { date: string; day: string; label?: string; meals: WeekMeal[] }
export type WeekResponse = { start: string; end: string; label: string; days: WeekDay[] }
export type ShoppingItem = { name: string; qty: string }
export type ShoppingGroup = { name: string; items: ShoppingItem[] }
export type ShoppingResponse = { start: string; end: string; groups: ShoppingGroup[] }

// ---------- Mealie access ----------

type MealieUnit = { name?: string; abbreviation?: string; pluralName?: string } | null
type MealieFood = { name?: string; label?: { name?: string } | null } | null
type MealieIngredient = {
  quantity?: number | null
  unit?: MealieUnit
  food?: MealieFood
  note?: string | null
  display?: string | null
  originalText?: string | null
  title?: string | null
}
type MealieRecipe = { id: string; slug: string; name: string; image?: string | null }
type MealiePlanEntry = {
  id: number
  date: string
  entryType: string
  title?: string | null
  text?: string | null
  recipeId?: string | null
  recipe?: MealieRecipe | null
}

function config() {
  const url = (process.env.MEALIE_URL ?? '').replace(/\/+$/, '')
  const token = process.env.MEALIE_API_TOKEN ?? ''
  if (!url || !token) {
    throw new HttpError(503, 'Mealie is not configured: set MEALIE_URL and MEALIE_API_TOKEN on the server.')
  }
  return { url, token }
}

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function mealie<T>(path: string): Promise<T> {
  const { url, token } = config()
  const res = await fetch(`${url}/api${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  })
  if (res.status === 401 || res.status === 403) {
    throw new HttpError(502, `Mealie refused the token (HTTP ${res.status}). Check MEALIE_API_TOKEN.`)
  }
  if (!res.ok) throw new HttpError(502, `Mealie returned HTTP ${res.status} for ${path}`)
  const type = res.headers.get('content-type') ?? ''
  if (!type.includes('json')) {
    throw new HttpError(502, 'Mealie returned a web page instead of data (is a login page like Authentik in front of /api?).')
  }
  return (await res.json()) as T
}

// ---------- Dates (plain YYYY-MM-DD, no time zones) ----------

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY_LABELS: Record<string, string> = { Thu: 'Shop', Fri: 'Cook', Sun: 'Big cook' }

function parseDate(s: string) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
function fmt(d: Date) {
  return d.toISOString().slice(0, 10)
}
function addDays(d: Date, n: number) {
  return new Date(d.getTime() + n * 86400000)
}
/** The plan week runs Thursday to Wednesday. Returns the Thursday on or before the given date. */
function weekStart(d: Date) {
  const back = (d.getUTCDay() - 4 + 7) % 7
  return addDays(d, -back)
}
function validStart(start: string | null) {
  if (start && /^\d{4}-\d{2}-\d{2}$/.test(start)) return weekStart(parseDate(start))
  const now = new Date()
  return weekStart(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())))
}
function rangeLabel(a: Date, b: Date) {
  const da = `${DAY_NAMES[a.getUTCDay()]} ${a.getUTCDate()}`
  const db = `${DAY_NAMES[b.getUTCDay()]} ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`
  return a.getUTCMonth() === b.getUTCMonth() ? `${da} – ${db}` : `${da} ${MONTHS[a.getUTCMonth()]} – ${db}`
}

async function planEntries(start: Date, end: Date) {
  const qs = new URLSearchParams({ start_date: fmt(start), end_date: fmt(end), page: '1', perPage: '-1' })
  const data = await mealie<{ items: MealiePlanEntry[] }>(`/households/mealplans?${qs}`)
  return data.items ?? []
}

// ---------- Week ----------

const SLOT_ORDER = ['breakfast', 'lunch', 'dinner', 'side', 'snack', 'dessert', 'drink']

/** Which meal a side entry belongs to, from a "for: lunch" style note. Defaults to dinner. */
export function sideTarget(e: { title?: string | null; text?: string | null }) {
  const m = /\bfor:\s*(breakfast|lunch|dinner)\b/i.exec(`${e.text ?? ''} ${e.title ?? ''}`)
  return (m?.[1] ?? 'dinner').toLowerCase()
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export async function getWeek(startParam: string | null): Promise<WeekResponse> {
  const start = validStart(startParam)
  const end = addDays(start, 6)
  const entries = await planEntries(start, end)

  const days: WeekDay[] = []
  for (let i = 0; i < 7; i++) {
    const date = addDays(start, i)
    const key = fmt(date)
    const dayName = DAY_NAMES[date.getUTCDay()]
    const todays = entries
      .filter((e) => e.date === key)
      .sort((a, b) => SLOT_ORDER.indexOf(a.entryType) - SLOT_ORDER.indexOf(b.entryType))

    const toMeal = (e: MealiePlanEntry): WeekMeal => {
      const r = e.recipe
      if (r) {
        return {
          entryId: e.id,
          slot: cap(e.entryType),
          name: r.name.trim(),
          isRecipe: true,
          recipeSlug: r.slug,
          photo: r.image ? `/api/image/${r.id}` : undefined,
        }
      }
      return { entryId: e.id, slot: cap(e.entryType), name: (e.title || e.text || 'Note').trim(), isRecipe: false }
    }

    // Mealie does not link a side to a meal, so the side entry's note says which one: "for: lunch".
    // Sides without such a note belong to dinner (what manual planning in Mealie usually means).
    const others = todays.filter((e) => e.entryType !== 'side').map(toMeal)
    const unplaced: WeekMeal[] = []
    for (const e of todays.filter((x) => x.entryType === 'side')) {
      const side = toMeal(e)
      const target = sideTarget(e)
      const meal = others.find((m) => m.slot.toLowerCase() === target)
      if (meal) meal.side = meal.side ? `${meal.side}, ${side.name}` : side.name
      else unplaced.push(side) // no matching meal that day: show the side as its own card
    }
    const meals = [...others, ...unplaced]

    days.push({ date: key, day: dayName, label: DAY_LABELS[dayName], meals })
  }
  return { start: fmt(start), end: fmt(end), label: rangeLabel(start, end), days }
}

// ---------- Shopping list ----------

function trimNum(n: number) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100)
}

export async function getShopping(startParam: string | null, excludeParam: string | null = null): Promise<ShoppingResponse> {
  const start = validStart(startParam)
  const end = addDays(start, 6)
  // Meals the user switched off (e.g. already in the freezer): their ingredients are left out.
  const excluded = new Set((excludeParam ?? '').split(',').map(Number).filter(Number.isFinite))
  const entries = (await planEntries(start, end)).filter((e) => !excluded.has(e.id))

  // Each recipe once per planned entry (a dish planned twice is bought twice).
  const slugs = entries.map((e) => e.recipe?.slug).filter((s): s is string => !!s)
  const unique = [...new Set(slugs)]
  const recipes = await Promise.all(
    unique.map((slug) => mealie<{ recipeIngredient?: MealieIngredient[] }>(`/recipes/${encodeURIComponent(slug)}`)),
  )
  const bySlug = new Map(unique.map((s, i) => [s, recipes[i]]))

  type Acc = { group: string; name: string; unit: string; qty: number; hasQty: boolean }
  const merged = new Map<string, Acc>()
  const loose: { group: string; text: string }[] = []

  for (const slug of slugs) {
    for (const ing of bySlug.get(slug)?.recipeIngredient ?? []) {
      const food = ing.food?.name?.trim()
      if (food) {
        const unit = (ing.unit?.abbreviation || ing.unit?.name || '').trim()
        const key = `${food.toLowerCase()}|${unit.toLowerCase()}`
        const group = ing.food?.label?.name?.trim() || 'Other'
        const acc = merged.get(key) ?? { group, name: food, unit, qty: 0, hasQty: false }
        if (ing.quantity) {
          acc.qty += ing.quantity
          acc.hasQty = true
        }
        merged.set(key, acc)
      } else {
        // Ingredient stored as plain text in Mealie: shown as written, not merged.
        const text = (ing.display || ing.note || ing.originalText || '').trim()
        if (text && !ing.title) loose.push({ group: 'Not parsed in Mealie yet', text })
      }
    }
  }

  const groups = new Map<string, ShoppingItem[]>()
  const add = (g: string, item: ShoppingItem) => groups.set(g, [...(groups.get(g) ?? []), item])
  for (const a of merged.values()) {
    add(a.group, { name: a.name, qty: a.hasQty ? `${trimNum(a.qty)}${a.unit ? ' ' + a.unit : ''}` : a.unit })
  }
  for (const l of loose) add(l.group, { name: l.text, qty: '' })

  const order = (n: string) => (n === 'Not parsed in Mealie yet' ? 2 : n === 'Other' ? 1 : 0)
  const out = [...groups.entries()]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
    .map(([name, items]) => ({ name, items: items.sort((x, y) => x.name.localeCompare(y.name)) }))
  return { start: fmt(start), end: fmt(end), groups: out }
}

// ---------- Recipe photos (proxied so the browser needs no Mealie access) ----------

async function pipeImage(recipeId: string, res: ServerResponse) {
  if (!/^[0-9a-f-]{36}$/i.test(recipeId)) throw new HttpError(400, 'Bad recipe id')
  const { url, token } = config()
  const upstream = await fetch(`${url}/api/media/recipes/${recipeId}/images/min-original.webp`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  if (!upstream.ok) throw new HttpError(404, 'No photo')
  res.writeHead(200, {
    'Content-Type': upstream.headers.get('content-type') ?? 'image/webp',
    'Cache-Control': 'public, max-age=86400',
  })
  res.end(Buffer.from(await upstream.arrayBuffer()))
}

// ---------- HTTP handler for /api/* (used by the dev server and the production server) ----------

function sendJson(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

/** Names of required environment variables that are missing (empty list = all set). */
export function missingEnv() {
  return ['MEALIE_URL', 'MEALIE_API_TOKEN'].filter((name) => !process.env[name])
}

/** Returns true if the request was /healthz or an /api request and has been answered. */
export async function handleApi(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  const u = new URL(req.url ?? '/', 'http://localhost')
  // Liveness: answered without calling Mealie, so it can never hang.
  if (u.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' })
    res.end('ok')
    return true
  }
  if (!u.pathname.startsWith('/api/')) return false
  try {
    if (req.method !== 'GET') throw new HttpError(405, 'Read-only for now')
    if (u.pathname === '/api/week') sendJson(res, 200, await getWeek(u.searchParams.get('start')))
    else if (u.pathname === '/api/shopping')
      sendJson(res, 200, await getShopping(u.searchParams.get('start'), u.searchParams.get('exclude')))
    else if (u.pathname.startsWith('/api/image/')) await pipeImage(u.pathname.slice('/api/image/'.length), res)
    else throw new HttpError(404, 'Not found')
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500
    const message = err instanceof Error ? err.message : 'Unexpected error'
    if (!res.headersSent) sendJson(res, status, { error: message })
    else res.end()
  }
  return true
}

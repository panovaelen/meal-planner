// Server-side bridge to Mealie. The browser never sees the Mealie token.
// Config comes from environment variables (set by the infra team on the container):
//   MEALIE_URL    e.g. https://mealie.kotah.ru
//   MEALIE_API_TOKEN  a Mealie API token for this app
import type { IncomingMessage, ServerResponse } from 'node:http'

import {
  alternativeMeal,
  getPlans,
  isPlanMarker,
  roleFor,
  applySwap,
  changeSide,
  clearSlot,
  planOptions,
  previewPlan,
  readJson,
  savePlan,
  sideOptions,
  swapOptions,
} from './plan.ts'

// ---------- Types shared with the frontend (src/api.ts mirrors these) ----------

export type WeekMeal = {
  entryId: number // Mealie meal plan entry id
  slot: string // Breakfast, Lunch, Dinner, Side, ...
  name: string
  isRecipe: boolean // false for a text note entry
  recipeSlug?: string
  photo?: string // URL served by this server, e.g. /api/image/<recipeId>
  side?: string
  leftover?: boolean // a "Leftovers: <dish>" note; name is the dish, photo the dish's photo
  role?: 'batch' | 'freezer' // label on the first day of a batch dish (see roleFor in plan.ts)
}
export type WeekDay = { date: string; day: string; label?: string; meals: WeekMeal[] }
export type WeekResponse = { start: string; end: string; label: string; days: WeekDay[] }
export type DaysResponse = { start: string; end: string; days: WeekDay[] }
export type ShoppingItem = { name: string; qty: string }
export type ShoppingGroup = { name: string; items: ShoppingItem[] }
export type ShoppingResponse = { start: string; end: string; groups: ShoppingGroup[] }
/** One ingredient of a dish. key joins the same food and unit across dishes; plain-text ingredients have no quantity. */
export type DishIngredient = { key: string; name: string; group: string; unit: string; quantity: number | null; text?: string }
/** A dish of the plan to shop for: the recipe on the day it is cooked, with the side planned with it that day. */
export type ShoppingDish = {
  entryId: number
  date: string
  slot: string
  name: string
  photo?: string
  side?: string
  ingredients: DishIngredient[]
  sideIngredients: DishIngredient[]
}
export type ShoppingDishesResponse = { start: string; end: string; dishes: ShoppingDish[] }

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
export type MealieRecipe = {
  id: string
  slug: string
  name: string
  image?: string | null
  recipeCategory?: { name: string }[] | null
  tags?: { name: string }[] | null
}
export type MealiePlanEntry = {
  id: number
  date: string
  entryType: string
  title?: string | null
  text?: string | null
  recipeId?: string | null
  recipe?: MealieRecipe | null
}

export function config() {
  const url = (process.env.MEALIE_URL ?? '').replace(/\/+$/, '')
  const token = process.env.MEALIE_API_TOKEN ?? ''
  if (!url || !token) {
    throw new HttpError(503, 'Mealie is not configured: set MEALIE_URL and MEALIE_API_TOKEN on the server.')
  }
  return { url, token }
}

export class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function mealie<T>(path: string): Promise<T> {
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

/** Write to Mealie (POST, PUT, DELETE). Used by Plan week, swap, clear and side changes. */
export async function mealieSend<T = unknown>(method: 'POST' | 'PUT' | 'DELETE', path: string, body?: unknown): Promise<T | null> {
  const { url, token } = config()
  const res = await fetch(`${url}/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  if (res.status === 401 || res.status === 403) {
    throw new HttpError(502, `Mealie refused the change (HTTP ${res.status}). Check that MEALIE_API_TOKEN may edit meal plans.`)
  }
  if (!res.ok) throw new HttpError(502, `Mealie returned HTTP ${res.status} for ${method} ${path}`)
  const text = await res.text()
  return text ? (JSON.parse(text) as T) : null
}

// ---------- Dates (plain YYYY-MM-DD, no time zones) ----------

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAY_LABELS: Record<string, string> = { Thu: 'Shop', Fri: 'Cook', Sun: 'Big cook' }

export function parseDate(s: string) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
export function fmt(d: Date) {
  return d.toISOString().slice(0, 10)
}
export function addDays(d: Date, n: number) {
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
export function rangeLabel(a: Date, b: Date) {
  const da = `${DAY_NAMES[a.getUTCDay()]} ${a.getUTCDate()}`
  const db = `${DAY_NAMES[b.getUTCDay()]} ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`
  return a.getUTCMonth() === b.getUTCMonth() ? `${da} – ${db}` : `${da} ${MONTHS[a.getUTCMonth()]} – ${db}`
}

export async function planEntries(start: Date, end: Date) {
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

// Recipe names to photos, so a "Leftovers: Bolognese" note can show the Bolognese photo.
// Cached for 5 minutes; a failure only means leftovers show without a photo.
export const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
let recipeCache: { at: number; items: MealieRecipe[]; byName: Map<string, MealieRecipe> } | undefined
/** All recipes with their categories and tags (cached 5 minutes). Throws if Mealie can't be reached. */
export async function allRecipes() {
  if (recipeCache && Date.now() - recipeCache.at < 5 * 60_000) return recipeCache
  const data = await mealie<{ items: MealieRecipe[] }>('/recipes?page=1&perPage=-1')
  const items = data.items ?? []
  recipeCache = { at: Date.now(), items, byName: new Map(items.map((r) => [norm(r.name), r])) }
  return recipeCache
}
async function recipesByName() {
  try {
    return (await allRecipes()).byName
  } catch {
    return recipeCache?.byName ?? new Map<string, MealieRecipe>()
  }
}

export async function getWeek(startParam: string | null): Promise<WeekResponse> {
  const start = validStart(startParam)
  const end = addDays(start, 6)
  const days = await buildDays(start, 7)
  return { start: fmt(start), end: fmt(end), label: rangeLabel(start, end), days }
}

/** Any run of days, starting exactly on the given date (the app asks for 3 weeks from a Monday). */
export async function getDays(startParam: string | null, countParam: string | null): Promise<DaysResponse> {
  if (!startParam || !/^\d{4}-\d{2}-\d{2}$/.test(startParam)) throw new HttpError(400, 'start must be YYYY-MM-DD')
  const count = Math.min(42, Math.max(1, Number(countParam) || 21))
  const start = parseDate(startParam)
  const days = await buildDays(start, count)
  return { start: fmt(start), end: fmt(addDays(start, count - 1)), days }
}

async function buildDays(start: Date, count: number): Promise<WeekDay[]> {
  const end = addDays(start, count - 1)
  const [all, byName] = await Promise.all([planEntries(start, end), recipesByName()])
  const entries = all.filter((e) => !isPlanMarker(e))

  const days: WeekDay[] = []
  for (let i = 0; i < count; i++) {
    const date = addDays(start, i)
    const key = fmt(date)
    const dayName = DAY_NAMES[date.getUTCDay()]
    const todays = entries
      .filter((e) => e.date === key)
      .sort((a, b) => SLOT_ORDER.indexOf(a.entryType) - SLOT_ORDER.indexOf(b.entryType))

    const toMeal = (e: MealiePlanEntry): WeekMeal => {
      const r = e.recipe
      if (r) {
        // "Batch cook" / "Freezer" label: the template's role for this day and meal, if the dish is a batch cook dish.
        const tags = byName.get(norm(r.name))?.tags ?? r.tags ?? []
        const isBatch = tags.some((t) => norm(t.name) === 'batch cook')
        return {
          entryId: e.id,
          slot: cap(e.entryType),
          name: r.name.trim(),
          isRecipe: true,
          recipeSlug: r.slug,
          photo: r.image ? `/api/image/${r.id}` : undefined,
          role: isBatch ? roleFor(date, e.entryType) : undefined,
        }
      }
      const text = (e.title || e.text || 'Note').trim()
      const left = /^leftovers?:\s*(.+)$/i.exec(text)
      if (left) {
        const dish = left[1].trim()
        const recipe = byName.get(norm(dish))
        return {
          entryId: e.id,
          slot: cap(e.entryType),
          name: dish,
          isRecipe: false,
          leftover: true,
          photo: recipe?.image ? `/api/image/${recipe.id}` : undefined,
        }
      }
      return { entryId: e.id, slot: cap(e.entryType), name: text, isRecipe: false }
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
  return days
}

// ---------- Shopping list ----------

function trimNum(n: number) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100)
}

export async function getShopping(
  startParam: string | null,
  excludeParam: string | null = null,
  endParam: string | null = null,
): Promise<ShoppingResponse> {
  // With an end date: exactly those days (the plan on screen). Without: the Thursday-to-Wednesday week.
  const exact = !!startParam && !!endParam && /^\d{4}-\d{2}-\d{2}$/.test(startParam) && /^\d{4}-\d{2}-\d{2}$/.test(endParam)
  const start = exact ? parseDate(startParam!) : validStart(startParam)
  let end = exact ? parseDate(endParam!) : addDays(start, 6)
  if (end < start) end = start
  if (end.getTime() - start.getTime() > 41 * 86400000) end = addDays(start, 41)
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

/** A recipe's ingredients in the shape the shopping list picker uses. */
function dishIngredients(list: MealieIngredient[] | undefined): DishIngredient[] {
  const out: DishIngredient[] = []
  for (const ing of list ?? []) {
    const food = ing.food?.name?.trim()
    if (food) {
      const unit = (ing.unit?.abbreviation || ing.unit?.name || '').trim()
      out.push({
        key: `${food.toLowerCase()}|${unit.toLowerCase()}`,
        name: food,
        group: ing.food?.label?.name?.trim() || 'Other',
        unit,
        quantity: ing.quantity || null,
      })
    } else {
      // Ingredient stored as plain text in Mealie: shown as written, never merged.
      const text = (ing.display || ing.note || ing.originalText || '').trim()
      if (text && !ing.title) out.push({ key: `text|${text.toLowerCase()}`, name: text, group: 'Not parsed in Mealie yet', unit: '', quantity: null, text })
    }
  }
  return out
}

/**
 * The dishes of a plan to choose from for the shopping list (Lena, 23 Dec 2026): every recipe on the day it is
 * cooked, with its ingredients. Leftover days are not dishes of their own; a side counts once, with the dish
 * it was planned with on the cook day.
 */
export async function getShoppingDishes(startParam: string | null, endParam: string | null): Promise<ShoppingDishesResponse> {
  const ok = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)
  if (!ok(startParam) || !ok(endParam)) throw new HttpError(400, 'start and end must be YYYY-MM-DD')
  const start = parseDate(startParam!)
  let end = parseDate(endParam!)
  if (end < start) end = start
  if (end.getTime() - start.getTime() > 41 * 86400000) end = addDays(start, 41)
  const entries = (await planEntries(start, end)).filter((e) => !isPlanMarker(e))

  const mains = entries.filter((e) => e.recipe && e.entryType !== 'side')
  const sides = entries.filter((e) => e.recipe && e.entryType === 'side')
  const sideOf = (m: MealiePlanEntry) => sides.find((s) => s.date === m.date && sideTarget(s) === m.entryType)

  const slugs = [...new Set([...mains, ...mains.map(sideOf)].map((e) => e?.recipe?.slug).filter((s): s is string => !!s))]
  const recipes = await Promise.all(
    slugs.map((slug) => mealie<{ recipeIngredient?: MealieIngredient[] }>(`/recipes/${encodeURIComponent(slug)}`)),
  )
  const bySlug = new Map(slugs.map((s, i) => [s, dishIngredients(recipes[i].recipeIngredient)]))

  const dishes = mains
    .sort((a, b) => a.date.localeCompare(b.date) || SLOT_ORDER.indexOf(a.entryType) - SLOT_ORDER.indexOf(b.entryType))
    .map((m) => {
      const r = m.recipe!
      const side = sideOf(m)?.recipe
      return {
        entryId: m.id,
        date: m.date,
        slot: cap(m.entryType),
        name: r.name.trim(),
        photo: r.image ? `/api/image/${r.id}` : undefined,
        side: side?.name.trim(),
        ingredients: bySlug.get(r.slug) ?? [],
        sideIngredients: side ? (bySlug.get(side.slug) ?? []) : [],
      }
    })
  return { start: fmt(start), end: fmt(end), dishes }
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

/** Returns true if the request has been answered: /healthz, an /api request, or an address that cannot be parsed (400). */
export async function handleApi(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  let u: URL
  try {
    u = new URL(req.url ?? '/', 'http://localhost')
  } catch {
    sendJson(res, 400, { error: 'Bad request address' }) // e.g. "//"
    return true
  }
  // Liveness: answered without calling Mealie, so it can never hang.
  if (u.pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' })
    res.end('ok')
    return true
  }
  if (!u.pathname.startsWith('/api/')) return false
  try {
    const q = (k: string) => u.searchParams.get(k)
    // Writes to Mealie: Plan week, swap, clear and side changes (server/plan.ts)
    if (req.method === 'POST') {
      const body = await readJson(req)
      if (u.pathname === '/api/plan/save') sendJson(res, 200, await savePlan(body))
      else if (u.pathname === '/api/swap') sendJson(res, 200, await applySwap(body))
      else if (u.pathname === '/api/clear') sendJson(res, 200, await clearSlot(body))
      else if (u.pathname === '/api/side') sendJson(res, 200, await changeSide(body))
      else throw new HttpError(404, 'Not found')
      return true
    }
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed')
    if (u.pathname === '/api/plan/preview') sendJson(res, 200, await previewPlan(q('start'), q('end')))
    else if (u.pathname === '/api/plan/alternative')
      sendJson(res, 200, await alternativeMeal(q('date'), q('slot'), q('avoid'), q('recipe')))
    else if (u.pathname === '/api/plans') sendJson(res, 200, await getPlans(q('from'), q('to')))
    else if (u.pathname === '/api/plan/options') sendJson(res, 200, await planOptions(q('date'), q('slot'), q('avoid')))
    else if (u.pathname === '/api/swap/options') sendJson(res, 200, await swapOptions(q('date'), q('slot')))
    else if (u.pathname === '/api/side/options') sendJson(res, 200, await sideOptions(q('slot')))
    else if (u.pathname === '/api/week') sendJson(res, 200, await getWeek(u.searchParams.get('start')))
    else if (u.pathname === '/api/days')
      sendJson(res, 200, await getDays(u.searchParams.get('start'), u.searchParams.get('days')))
    else if (u.pathname === '/api/shopping/dishes') sendJson(res, 200, await getShoppingDishes(q('start'), q('end')))
    else if (u.pathname === '/api/shopping')
      sendJson(res, 200, await getShopping(u.searchParams.get('start'), u.searchParams.get('exclude'), u.searchParams.get('end')))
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

// A pretend Mealie that lives in the browser, for the phone preview.
// It answers the few Mealie API calls that server/mealie.ts and server/plan.ts make,
// keeping the meal plan in memory and in this browser's localStorage.
import type { MealiePlanEntry } from '../server/mealie.ts'
import { RECIPES } from './recipes.ts'

export const SAMPLE_MEALIE_URL = 'https://mealie.sample.invalid'
const KEY = 'mp-preview-mealplans-v1'

type Stored = { nextId: number; entries: Omit<MealiePlanEntry, 'recipe'>[] }
let store: Stored = load()

function load(): Stored {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null')
    if (raw && Array.isArray(raw.entries) && typeof raw.nextId === 'number') return raw
  } catch {
    // storage blocked or unreadable: start fresh
  }
  return { nextId: 1, entries: [] }
}
function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(store))
  } catch {
    // storage blocked: changes last until the page is reloaded
  }
}
export const isEmpty = () => store.entries.length === 0
export function resetSample() {
  store = { nextId: 1, entries: [] }
  try {
    localStorage.removeItem(KEY)
  } catch {
    // nothing to remove
  }
}

const bySlug = new Map(RECIPES.map((r) => [r.slug, r]))
const byId = new Map(RECIPES.map((r) => [r.id, r]))
const summary = (r: (typeof RECIPES)[number]) => {
  const { recipeIngredient, ...rest } = r
  void recipeIngredient // the recipe list has no ingredients, like Mealie's
  return rest
}
const withRecipe = (e: Omit<MealiePlanEntry, 'recipe'>): MealiePlanEntry => {
  const r = e.recipeId ? byId.get(e.recipeId) : undefined
  return { ...e, recipe: r ? summary(r) : null }
}

const json = (status: number, body: unknown) =>
  new Response(body === null ? '' : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

/** Answers one request to the pretend Mealie, the way Mealie's API would. */
export function sampleMealie(url: URL, init?: RequestInit): Response {
  const method = (init?.method ?? 'GET').toUpperCase()
  const path = url.pathname.replace(/^\/api/, '')

  if (method === 'GET' && path === '/recipes') return json(200, { items: RECIPES.map(summary) })
  if (method === 'GET' && path.startsWith('/recipes/')) {
    const r = bySlug.get(decodeURIComponent(path.slice('/recipes/'.length)))
    return r ? json(200, r) : json(404, { detail: 'Recipe not found' })
  }
  if (method === 'GET' && path === '/households/mealplans') {
    const from = url.searchParams.get('start_date') ?? '0000-00-00'
    const to = url.searchParams.get('end_date') ?? '9999-99-99'
    const items = store.entries.filter((e) => e.date >= from && e.date <= to).map(withRecipe)
    return json(200, { items, page: 1, per_page: -1, total: items.length, total_pages: 1 })
  }
  if (method === 'POST' && path === '/households/mealplans') {
    const b = JSON.parse(String(init?.body ?? '{}')) as Partial<MealiePlanEntry>
    if (b.recipeId && !byId.has(b.recipeId)) return json(422, { detail: 'Unknown recipe' })
    const entry = {
      id: store.nextId++,
      date: String(b.date),
      entryType: String(b.entryType ?? 'dinner'),
      title: b.title ?? '',
      text: b.text ?? '',
      recipeId: b.recipeId ?? null,
    }
    store.entries.push(entry)
    save()
    return json(201, withRecipe(entry))
  }
  const del = /^\/households\/mealplans\/(\d+)$/.exec(path)
  if (method === 'DELETE' && del) {
    const id = Number(del[1])
    const found = store.entries.find((e) => e.id === id)
    if (!found) return json(404, { detail: 'Not found' })
    store.entries = store.entries.filter((e) => e.id !== id)
    save()
    return json(200, withRecipe(found))
  }
  return json(404, { detail: `The sample Mealie has no ${method} ${path}` })
}

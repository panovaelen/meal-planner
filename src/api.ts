import { useEffect, useState, useSyncExternalStore } from 'react'

// Mirrors the types in server/mealie.ts
export type WeekMeal = {
  entryId: number
  slot: string
  name: string
  isRecipe: boolean
  recipeSlug?: string
  photo?: string
  side?: string
  leftover?: boolean
  role?: 'batch' | 'freezer' // "Batch cook" / "Freezer" label
}
export type WeekDay = { date: string; day: string; label?: string; meals: WeekMeal[] }
export type WeekResponse = { start: string; end: string; label: string; days: WeekDay[] }
export type DaysResponse = { start: string; end: string; days: WeekDay[] }
// Plan week and swap (mirror server/plan.ts)
export type MealSlot = 'breakfast' | 'lunch' | 'dinner'
export type PlanMeal = {
  slot: MealSlot
  name: string
  recipeId?: string
  leftoverOf?: string
  photo?: string
  side?: { recipeId: string; name: string }
  role?: 'batch' | 'freezer'
}
export type PlanDay = { date: string; meals: PlanMeal[] }
export type PlanPreview = { start: string; end: string; days: PlanDay[]; replaces: number }
export type RecipeOption = { recipeId: string; name: string; photo?: string; kind?: string; fits?: boolean }
export type SwapOptions = { options: RecipeOption[]; current: string | null; cookDayOf: number }
export const slotKey = (slot: string) => slot.toLowerCase() as MealSlot
export type ShoppingItem = { name: string; qty: string }
export type ShoppingGroup = { name: string; items: ShoppingItem[] }
export type ShoppingResponse = { start: string; end: string; groups: ShoppingGroup[] }
export type DishIngredient = { key: string; name: string; group: string; unit: string; quantity: number | null; text?: string }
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

type State<T> = { data?: T; error?: string; loading: boolean }

/**
 * When the Authentik session expires, /api calls get redirected to the login page and fetch fails
 * (401, an opaque redirect, or a network TypeError). Reloading lets Authentik log the user back in.
 * Guarded so a real network outage does not cause a reload loop (at most once per minute).
 */
function reloadForLogin() {
  try {
    const last = Number(sessionStorage.getItem('mp-auth-reload') ?? 0)
    if (Date.now() - last < 60_000) return false
    sessionStorage.setItem('mp-auth-reload', String(Date.now()))
  } catch {
    // sessionStorage unavailable: reload anyway
  }
  window.location.reload()
  return true
}

/** POST JSON to the app's server (Plan week, swap, clear, side). */
export function apiPost<T>(url: string, body: unknown) {
  return apiFetch<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, { redirect: 'manual', credentials: 'same-origin', ...init })
  } catch (err) {
    if (err instanceof TypeError && reloadForLogin()) return new Promise<T>(() => {})
    throw new Error('Cannot reach the server. Check your connection.')
  }
  if (res.type === 'opaqueredirect' || res.status === 401) {
    if (reloadForLogin()) return new Promise<T>(() => {})
    throw new Error('Your login has expired. Reload the page to sign in again.')
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(body.error ?? `Request failed (HTTP ${res.status})`)
  return body as T
}

function useApi<T>(url: string): State<T> {
  const [state, setState] = useState<State<T>>({ loading: true })
  useEffect(() => {
    let cancelled = false
    setState((s) => ({ ...s, loading: true, error: undefined }))
    apiFetch<T>(url)
      .then(
        (data) => !cancelled && setState({ data, loading: false }),
        (err: Error) => !cancelled && setState({ error: err.message, loading: false }),
      )
    return () => {
      cancelled = true
    }
  }, [url])
  return state
}

// After a change is saved to Mealie, bumping this version makes every view load its data again.
let dataVersion = 0
const versionListeners = new Set<() => void>()
export function refreshData() {
  dataVersion++
  versionListeners.forEach((l) => l())
}
function useDataVersion() {
  return useSyncExternalStore(
    (cb) => {
      versionListeners.add(cb)
      return () => versionListeners.delete(cb)
    },
    () => dataVersion,
  )
}

export const useWeek = (start?: string) => useApi<WeekResponse>(`/api/week${start ? `?start=${start}` : ''}`)
/** A run of days from an exact start date (the app loads two weeks from a Monday). */
export function useDays(start: string, days: number) {
  const v = useDataVersion()
  return useApi<DaysResponse>(`/api/days?start=${start}&days=${days}&v=${v}`)
}
/** Saved plans (from their "Plan · …" notes in Mealie) that touch these days. */
export function usePlans(from: string, to: string) {
  const v = useDataVersion()
  return useApi<{ plans: { start: string; end: string }[] }>(`/api/plans?from=${from}&to=${to}&v=${v}`)
}
/** The dishes of the plan on screen, with their ingredients, to choose from for the shopping list. */
export function useShoppingDishes(start: string, end: string) {
  const v = useDataVersion()
  return useApi<ShoppingDishesResponse>(`/api/shopping/dishes?start=${start}&end=${end}&v=${v}`)
}

/**
 * The dishes on the shopping list, by Mealie plan entry id, each with the ingredients left out
 * (keys like "m:2" for the dish's third ingredient, "s:0" for its side's first).
 * Nothing is on the list until it is chosen (Lena, 23 Dec 2026), so a newly planned week starts empty:
 * its meals are new plan entries. Saved in this browser only for now; later this moves into Mealie.
 */
export function useShoppingPicks() {
  const KEY = 'mp-shopping-picks'
  const [picks, setPicks] = useState<Record<string, string[]>>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}')
      return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {}
    } catch {
      return {}
    }
  })
  const update = (change: (prev: Record<string, string[]>) => Record<string, string[]>) =>
    setPicks((prev) => {
      const next = change(prev)
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        // storage blocked: keep the list for this visit only
      }
      return next
    })
  return {
    has: (id: number) => String(id) in picks,
    leftOut: (id: number) => new Set(picks[String(id)] ?? []),
    add: (items: { id: number; leftOut: string[] }[]) =>
      update((prev) => ({ ...prev, ...Object.fromEntries(items.map((i) => [String(i.id), i.leftOut])) })),
    remove: (...ids: number[]) =>
      update((prev) => {
        const next = { ...prev }
        for (const id of ids) delete next[String(id)]
        return next
      }),
  }
}

/** Today's date in the browser's own time zone, as YYYY-MM-DD. */
export function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function shiftWeek(start: string, weeks: number) {
  return addDays(start, weeks * 7)
}

// ---------- Plain YYYY-MM-DD date helpers (no time zones) ----------

const toUtc = (s: string) => {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}
export function addDays(date: string, n: number) {
  const t = toUtc(date)
  t.setUTCDate(t.getUTCDate() + n)
  return t.toISOString().slice(0, 10)
}
/** 0 = Sunday ... 6 = Saturday */
export const weekday = (date: string) => toUtc(date).getUTCDay()
/** The Monday on or before the date. */
export const mondayOf = (date: string) => addDays(date, -((weekday(date) + 6) % 7))
/** The Thursday on or after the date (the plan week and the shop start on Thursday). */
export const thursdayFrom = (date: string) => addDays(date, (4 - weekday(date) + 7) % 7)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const FULL_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const dayNum = (date: string) => toUtc(date).getUTCDate()
export const monthName = (date: string) => MONTHS[toUtc(date).getUTCMonth()]
export const shortDay = (date: string) => DAYS[weekday(date)]
/** "23 Nov" */
export const dayMonth = (date: string) => `${dayNum(date)} ${monthName(date)}`
/** "Mon 23 – Sun 29 Nov", or "Mon 30 Nov – Sun 6 Dec" across months; withDay=false drops the weekday. */
export function rangeText(a: string, b: string, withDay = true) {
  const da = `${withDay ? shortDay(a) + ' ' : ''}${dayNum(a)}`
  const db = `${withDay ? shortDay(b) + ' ' : ''}${dayMonth(b)}`
  return monthName(a) === monthName(b) ? `${da} – ${db}` : `${da} ${monthName(a)} – ${db}`
}

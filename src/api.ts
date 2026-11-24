import { useEffect, useState } from 'react'

// Mirrors the types in server/mealie.ts
export type WeekMeal = {
  entryId: number
  slot: string
  name: string
  isRecipe: boolean
  recipeSlug?: string
  photo?: string
  side?: string
}
export type WeekDay = { date: string; day: string; label?: string; meals: WeekMeal[] }
export type WeekResponse = { start: string; end: string; label: string; days: WeekDay[] }
export type ShoppingItem = { name: string; qty: string }
export type ShoppingGroup = { name: string; items: ShoppingItem[] }
export type ShoppingResponse = { start: string; end: string; groups: ShoppingGroup[] }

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

async function apiFetch<T>(url: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(url, { redirect: 'manual', credentials: 'same-origin' })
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

export const useWeek = (start?: string) => useApi<WeekResponse>(`/api/week${start ? `?start=${start}` : ''}`)
export function useShopping(start?: string, exclude: number[] = []) {
  const qs = new URLSearchParams()
  if (start) qs.set('start', start)
  if (exclude.length) qs.set('exclude', [...exclude].sort((a, b) => a - b).join(','))
  const q = qs.toString()
  return useApi<ShoppingResponse>(`/api/shopping${q ? `?${q}` : ''}`)
}

/**
 * Meals switched off for the shopping list (e.g. already in the freezer), by Mealie plan entry id.
 * Saved in this browser only for now; later this moves into Mealie so all devices share it.
 */
export function useExcludedMeals() {
  const KEY = 'mp-excluded-meals'
  const [ids, setIds] = useState<number[]>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]')
      return Array.isArray(raw) ? raw.filter((n) => typeof n === 'number') : []
    } catch {
      return []
    }
  })
  const toggle = (id: number) =>
    setIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      try {
        localStorage.setItem(KEY, JSON.stringify(next))
      } catch {
        // storage blocked: keep the choice for this visit only
      }
      return next
    })
  return { ids, has: (id: number) => ids.includes(id), toggle }
}

/** Today's date in the browser's own time zone, as YYYY-MM-DD. */
export function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function shiftWeek(start: string, weeks: number) {
  const [y, m, d] = start.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + weeks * 7))
  return t.toISOString().slice(0, 10)
}

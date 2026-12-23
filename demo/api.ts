// The app's /api/* routes, answered in the browser for the phone preview.
// Same routes and the same server code as handleApi in server/mealie.ts; only Mealie itself is pretend.
// If a route is added there, add it here too.
import { getDays, getShopping, getShoppingDishes, getWeek, HttpError } from '../server/mealie.ts'
import {
  alternativeMeal,
  applySwap,
  changeSide,
  clearSlot,
  getPlans,
  planOptions,
  previewPlan,
  savePlan,
  sideOptions,
  swapOptions,
} from '../server/plan.ts'
import { withPhotos } from './photos.ts'

async function route(u: URL, method: string, body: unknown): Promise<unknown> {
  const q = (k: string) => u.searchParams.get(k)
  if (method === 'POST') {
    if (u.pathname === '/api/plan/save') return savePlan(body)
    if (u.pathname === '/api/swap') return applySwap(body)
    if (u.pathname === '/api/clear') return clearSlot(body)
    if (u.pathname === '/api/side') return changeSide(body)
    throw new HttpError(404, 'Not found')
  }
  if (method !== 'GET') throw new HttpError(405, 'Method not allowed')
  switch (u.pathname) {
    case '/api/plan/preview':
      return previewPlan(q('start'), q('end'))
    case '/api/plan/alternative':
      return alternativeMeal(q('date'), q('slot'), q('avoid'), q('recipe'))
    case '/api/plans':
      return getPlans(q('from'), q('to'))
    case '/api/plan/options':
      return planOptions(q('date'), q('slot'), q('avoid'))
    case '/api/swap/options':
      return swapOptions(q('date'), q('slot'))
    case '/api/side/options':
      return sideOptions(q('slot'))
    case '/api/week':
      return getWeek(q('start'))
    case '/api/days':
      return getDays(q('start'), q('days'))
    case '/api/shopping/dishes':
      return getShoppingDishes(q('start'), q('end'))
    case '/api/shopping':
      return getShopping(q('start'), q('exclude'), q('end'))
  }
  throw new HttpError(404, 'Not found')
}

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Answers one /api/* request from the app. */
export async function sampleApi(u: URL, init?: RequestInit): Promise<Response> {
  const method = (init?.method ?? 'GET').toUpperCase()
  // A short wait, so loading states look the way they do against the real server.
  await pause(method === 'POST' ? 350 : 120)
  try {
    const body = method === 'POST' ? JSON.parse(String(init?.body ?? '{}')) : undefined
    const result = await route(u, method, body)
    return new Response(withPhotos(JSON.stringify(result)), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    })
  } catch (err) {
    const status = err instanceof HttpError ? err.status : err instanceof SyntaxError ? 400 : 500
    const message = err instanceof Error ? err.message : 'Unexpected error'
    return new Response(JSON.stringify({ error: message }), { status, headers: { 'Content-Type': 'application/json' } })
  }
}

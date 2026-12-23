// Entry point of the phone preview (npm run build:demo). Only the demo build uses it: vite.config.ts
// swaps /src/main.tsx for this file in --mode demo, so the production build and server never include it.
//
// The real app code runs unchanged. Its /api/* calls are answered in the browser by the real
// server code (server/mealie.ts, server/plan.ts), and that code talks to a pretend Mealie with sample recipes.

// The app's styles load with the page, so this bar is styled before the app starts.
import '../src/index.css'
import { sampleApi } from './api.ts'
import { isEmpty, resetSample, SAMPLE_MEALIE_URL, sampleMealie } from './mealie.ts'
import { loadPhotos } from './photos.ts'

// The server code reads its settings from process.env. Point it at the pretend Mealie (no real address, no token).
;(globalThis as { process?: unknown }).process = {
  env: { NODE_ENV: 'production', MEALIE_URL: SAMPLE_MEALIE_URL, MEALIE_API_TOKEN: 'sample-only' },
}

const realFetch = window.fetch.bind(window)
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  if (href.startsWith(SAMPLE_MEALIE_URL + '/')) return sampleMealie(new URL(href), init)
  if (href.startsWith('/api/')) return sampleApi(new URL(href, 'http://preview.local'), init)
  return realFetch(input, init)
}

// ---------- Sample plans: last week and this week, planned by the app's own Plan week ----------

const pad = (n: number) => String(n).padStart(2, '0')
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
const plus = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)

async function planWeek(start: Date) {
  const qs = `start=${iso(start)}&end=${iso(plus(start, 6))}`
  const preview = await (await window.fetch(`/api/plan/preview?${qs}`)).json()
  await window.fetch('/api/plan/save', { method: 'POST', body: JSON.stringify(preview) })
}

async function seed() {
  const now = new Date()
  const thursday = plus(now, -((now.getDay() - 4 + 7) % 7)) // the plan week starts on Thursday
  await planWeek(plus(thursday, -7))
  await planWeek(thursday)
  // On Wednesday this week's plan has a day left, so the next one would already be planned.
  if (now.getDay() === 3) await planWeek(plus(thursday, 7))
}

// ---------- A thin bar that says this is the preview ----------

function banner() {
  const bar = document.createElement('div')
  bar.setAttribute('role', 'note')
  bar.style.cssText =
    'display:flex;align-items:center;justify-content:center;gap:12px;padding:6px 12px;font:13px/1.3 system-ui,sans-serif;' +
    'background:var(--muted);color:var(--foreground);border-bottom:1px solid var(--border)'
  const text = document.createElement('span')
  text.textContent = 'Preview with sample meals, not your Mealie'
  const reset = document.createElement('button')
  reset.type = 'button'
  reset.textContent = 'Reset'
  reset.style.cssText =
    'font:inherit;font-weight:500;color:var(--primary);background:none;border:0;padding:8px 4px;margin:-8px 0;cursor:pointer'
  let armed = false
  reset.addEventListener('click', async () => {
    if (!armed) {
      armed = true
      reset.textContent = 'Tap again to reset'
      setTimeout(() => {
        armed = false
        reset.textContent = 'Reset'
      }, 4000)
      return
    }
    resetSample()
    try {
      localStorage.removeItem('mp-excluded-meals')
    } catch {
      // nothing to remove
    }
    location.reload()
  })
  bar.append(text, reset)
  document.body.prepend(bar)
}

banner()
await loadPhotos(realFetch)
if (isEmpty()) await seed()
await import('../src/main.tsx')

// Runs the built preview (dist-demo) in Node with a tiny fake page and checks that the sample data answers /api
// with no network calls. Run after npm run build:demo: npm run check:demo
// The app itself stops at its first real page access; that is expected here.
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
const dir = process.argv[2] ?? 'dist-demo'
const mem = new Map()
const el = () => ({ style: {}, setAttribute() {}, append() {}, addEventListener() {}, set textContent(v) {}, set type(v) {} })
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) }
globalThis.sessionStorage = globalThis.localStorage
globalThis.document = { baseURI: pathToFileURL(`${dir}/index.html`).href, createElement: el, body: { prepend() {} }, getElementById: () => null, querySelectorAll: () => [], head: { appendChild() {} } }
globalThis.MutationObserver = class { observe() {} }
let networkCalls = 0
const realFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const href = String(input)
  if (href.startsWith('file:')) {
    // The preview's own files (photos/photos.json): read from disk, not the network
    const file = fileURLToPath(href)
    return existsSync(file) ? new Response(readFileSync(file)) : new Response('', { status: 404 })
  }
  networkCalls++
  return realFetch(input, init)
}
globalThis.window = globalThis
globalThis.location = { href: 'https://preview.example/index.html', reload() {} }
const entry = (await import('node:fs')).readdirSync(dir + '/assets').find((f) => f.startsWith('index-'))
try { await import(pathToFileURL(`${dir}/assets/${entry}`).href) } catch (e) { console.log('app start stopped (expected without a real page):', String(e).slice(0, 90)) }
const store = JSON.parse(mem.get('mp-preview-mealplans-v1') ?? '{"entries":[]}')
console.log('sample plan entries saved:', store.entries.length)
const r = await window.fetch('/api/days?start=2026-12-23&days=7'); const j = await r.json()
console.log('days status', r.status, j.error ?? j.days.map((d) => d.day + ':' + d.meals.map((m) => m.name).join('/')).join('  '))
const s = await window.fetch('/api/shopping?start=2026-12-24&end=2026-12-30'); const sj = await s.json()
console.log('shopping status', s.status, sj.error ?? sj.groups.map((g) => g.name).join(', '))
const dd = await window.fetch('/api/shopping/dishes?start=2026-12-24&end=2026-12-30'); const dj = await dd.json()
console.log('shopping dishes status', dd.status, dj.error ?? dj.dishes.map((d) => `${d.name}${d.side ? ' + ' + d.side : ''} (${d.ingredients.length + d.sideIngredients.length})`).join(', '))
const photos = j.days.flatMap((d) => d.meals.map((m) => m.photo)).filter(Boolean)
const real = photos.filter((p) => p.startsWith('file:'))
const missingFiles = real.filter((p) => !existsSync(fileURLToPath(p)))
console.log(`photos: ${real.length} recipe photos, ${photos.length - real.length} drawn, ${missingFiles.length} missing files`)
const foodMap = `${dir}/food-photos/photos.json`
const missingFood = existsSync(foodMap) ? Object.values(JSON.parse(readFileSync(foodMap, 'utf8'))).filter((f) => !existsSync(`${dir}/food-photos/${f}`)) : []
if (existsSync(foodMap)) console.log(`food photos: ${Object.keys(JSON.parse(readFileSync(foodMap, 'utf8'))).length} foods, ${missingFood.length} missing files`)
console.log('real network calls:', networkCalls)
if (!store.entries.length || r.status !== 200 || s.status !== 200 || dd.status !== 200 || !dj.dishes.length || networkCalls || missingFiles.length || missingFood.length) {
  console.error('Preview check failed')
  process.exit(1)
}
console.log('Preview check passed')

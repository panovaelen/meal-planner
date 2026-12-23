// Photos for the sample recipes. The real app shows Mealie's photos through /api/image/<id>; the preview has no
// Mealie to ask, so it loads copies of the household's recipe photos from the preview's own files (photos/,
// with photos.json mapping recipe name to file). They are added at build time from DEMO_PHOTOS and are never
// committed: this repo is public. Without them, each dish gets a drawn stand-in picture.
import { setFoodPhotos } from '../src/lib/food-icons.ts'
import { RECIPES } from './recipes.ts'

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase()
let files: Record<string, string> = {}

/** Reads photos/photos.json once at start. A missing file just means drawn pictures. */
export async function loadPhotos(fetchFile: typeof fetch) {
  try {
    const res = await fetchFile(new URL('photos/photos.json', document.baseURI))
    if (res.ok) files = await res.json()
  } catch {
    // no photos in this build
  }
  // Shopping list food photos (TheMealDB, added at build time from DEMO_FOOD_PHOTOS; never committed).
  try {
    const res = await fetchFile(new URL('food-photos/photos.json', document.baseURI))
    if (res.ok) {
      const map: Record<string, string> = await res.json()
      setFoodPhotos(Object.fromEntries(Object.entries(map).map(([food, file]) => [food, `food-photos/${encodeURIComponent(file)}`])))
    }
  } catch {
    // no food photos in this build: the shopping list keeps its 3D pictures
  }
}

const PICTURES: [RegExp, string][] = [
  [/prawn/i, '🦐'],
  [/waffle/i, '🧇'],
  [/blinchiki/i, '🥞'],
  [/shakshuka/i, '🍳'],
  [/soup/i, '🍲'],
  [/curry|tikka|butter chicken/i, '🍛'],
  [/chili/i, '🌶️'],
  [/pasta|lasagne|cannelloni|bolognese/i, '🍝'],
  [/pie|kurniki/i, '🥧'],
  [/gnocchi/i, '🥟'],
  [/rice|plov/i, '🍚'],
  [/flatbread|arayes/i, '🫓'],
  [/sausage/i, '🌭'],
  [/halloumi/i, '🧀'],
  [/sweet potato/i, '🍠'],
  [/corn/i, '🌽'],
  [/broccoli|veg/i, '🥦'],
  [/quinoa|bulgur|buckwheat/i, '🌾'],
  [/meatball/i, '🧆'],
  [/hummus/i, '🫘'],
  [/chicken/i, '🍗'],
  [/lamb|beef|brisket|rib/i, '🥩'],
]
const COLOURS = [
  ['#f6c28b', '#e8875a'],
  ['#f3d9a4', '#d9a45b'],
  ['#e9c6a0', '#c97f55'],
  ['#d8e3b5', '#9fb565'],
  ['#f2b8a2', '#d9725a'],
  ['#efd2b4', '#c99a6b'],
]

const cache = new Map<string, string>()

export function photoFor(recipeId: string) {
  const hit = cache.get(recipeId)
  if (hit) return hit
  const i = RECIPES.findIndex((r) => r.id === recipeId)
  const name = RECIPES[i]?.name ?? ''
  const file = files[norm(name)]
  if (file) {
    const url = new URL(`photos/${encodeURIComponent(file)}`, document.baseURI).href
    cache.set(recipeId, url)
    return url
  }
  const picture = PICTURES.find(([re]) => re.test(name))?.[1] ?? '🍽️'
  const [a, b] = COLOURS[Math.max(0, i) % COLOURS.length]
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>` +
    `<rect width="320" height="200" fill="url(#g)"/>` +
    `<text x="160" y="104" font-size="104" text-anchor="middle" dominant-baseline="central">${picture}</text></svg>`
  const url = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  cache.set(recipeId, url)
  return url
}

/** Swaps every /api/image/<id> address in an API answer for its stand-in picture. */
export function withPhotos(json: string) {
  return json.replace(/"\/api\/image\/([0-9a-f-]{36})"/gi, (_, id: string) => JSON.stringify(photoFor(id)))
}

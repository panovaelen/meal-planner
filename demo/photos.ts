// Stand-in "photos" for the sample recipes: a warm colour field with a food picture, drawn as SVG.
// The real app shows Mealie's photos through /api/image/<id>; the preview has no Mealie to ask.
import { RECIPES } from './recipes.ts'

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

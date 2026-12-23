// Small pictures for shopping list items (Lena, 23 Dec 2026): Microsoft Fluent Emoji, 3D style (MIT licence,
// see public/ingredients/LICENSE.txt), resized to 96 px in public/ingredients/.
// Mealie foods have no pictures, so the food name picks one here; the first rule that matches wins.
// A food that matches no rule gets the plate picture. Add a rule when a new food needs its own picture.
const RULES: [RegExp, string][] = [
  [/stock|broth/, 'pot_of_food'],
  [/wine/, 'wine_glass'],
  [/curry|roux/, 'curry_rice'],
  [/sweet potato/, 'roasted_sweet_potato'],
  [/tomato|passata/, 'tomato'],
  [/prawn|shrimp/, 'shrimp'],
  [/tuna|fish|salmon/, 'fish'],
  [/sausage/, 'hot_dog'],
  [/chicken|duck/, 'poultry_leg'],
  [/lamb|beef|pork|turkey|mince|brisket|ribs|cheek|meat|veal/, 'cut_of_meat'],
  [/garlic/, 'garlic'],
  [/onion|shallot|leek/, 'onion'],
  [/lemon/, 'lemon'],
  [/lime/, 'lime'],
  [/rosemary|coriander|cilantro|thyme|parsley|basil|dill|mint|oregano|herb/, 'herb'],
  [/spinach|lettuce|celery|cabbage|kale|salad/, 'leafy_green'],
  [/carrot/, 'carrot'],
  [/potato/, 'potato'],
  [/mushroom/, 'brown_mushroom'],
  [/capsicum|bell pepper/, 'bell_pepper'],
  [/chill?i/, 'hot_pepper'],
  [/zucchini|courgette|cucumber/, 'cucumber'],
  [/broccoli/, 'broccoli'],
  [/corn/, 'ear_of_corn'],
  [/banana/, 'banana'],
  [/butter/, 'butter'],
  [/cheese|parmesan|feta|cheddar|halloumi|mozzarella|ricotta/, 'cheese_wedge'],
  [/milk|cream|yoghurt|yogurt/, 'glass_of_milk'],
  [/\beggs?\b/, 'egg'],
  [/rice/, 'cooked_rice'],
  [/quinoa|bulgur|buckwheat|flour|oats|couscous/, 'sheaf_of_rice'],
  [/pasta|penne|spaghetti|cannelloni|lasagne|noodle|gnocchi|macaroni/, 'spaghetti'],
  [/pita|flatbread|wrap|tortilla/, 'flatbread'],
  [/bread|sourdough|panko|loaf|\bbuns?\b/, 'bread'],
  [/pastry/, 'croissant'],
  [/\bpies?\b/, 'pie'],
  [/bean|chickpea|lentil/, 'beans'],
  [/syrup|honey/, 'honey_pot'],
  [/\btins?\b|\bcans?\b|tinned|canned/, 'canned_food'],
  [/salt|paprika|masala|cumin|spice|seasoning|\brub\b|seeds|pepper/, 'salt'],
  [/paste|sauce|tahini|mustard|oil|jar/, 'jar'],
]

// Photos that replace the pictures above for some foods, by food name in lower case (file names relative to
// the app). Only the phone preview sets them, from TheMealDB's ingredient photos (Lena, 23 Dec 2026).
let photos: Record<string, string> = {}
export function setFoodPhotos(map: Record<string, string>) {
  photos = map
}

/** The picture for a food, as an address relative to the app (works under the preview's sub-path too). */
export function foodIcon(name: string) {
  const n = name.toLowerCase()
  const photo = photos[n.trim()]
  if (photo) return `${import.meta.env.BASE_URL}${photo}`
  const file = RULES.find(([re]) => re.test(n))?.[1] ?? 'fork_and_knife_with_plate'
  return `${import.meta.env.BASE_URL}ingredients/${file}.webp`
}

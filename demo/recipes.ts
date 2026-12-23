// Sample recipes for the phone preview. Names, categories and tags follow CLAUDE.md;
// the ingredients and quantities are made up, just enough for a believable shopping list.
import type { MealieRecipe } from '../server/mealie.ts'

export type SampleIngredient = {
  quantity?: number | null
  unit?: { name: string; abbreviation?: string } | null
  food?: { name: string; label?: { name: string } | null } | null
  note?: string | null
  display?: string | null
}
export type SampleRecipe = MealieRecipe & { recipeIngredient: SampleIngredient[] }

// name | categories | tags | ingredients ("food qty unit @label", or "~plain text" for one Mealie has not parsed)
const RAW: [string, string, string, string][] = [
  // Lunch, batch cook
  ['Lamb leg Granny', 'Lunch, Dinner', 'Batch cook, Low carb', 'Lamb leg 1.8 kg @Meat; Garlic 6 clove @Produce; Rosemary 1 bunch @Produce; Lemon 1 @Produce'],
  ['Brisket Sous Vide', 'Lunch, Dinner', 'Batch cook, Low carb', 'Beef brisket 2 kg @Meat; Smoked paprika 2 tbsp @Pantry; Onion 2 @Produce'],
  ['Mexican chicken', 'Lunch, Dinner', 'Batch cook, Low carb', 'Chicken thighs 1.5 kg @Meat; Tinned tomatoes 2 tin @Pantry; Onion 2 @Produce; Lime 2 @Produce; Coriander 1 bunch @Produce'],
  ['Lamb ragu', 'Lunch, Dinner', 'Batch cook, Low carb', 'Lamb shoulder 1.5 kg @Meat; Passata 700 g @Pantry; Carrot 2 @Produce; Onion 2 @Produce; Celery 2 stick @Produce'],
  ['Bolognese', 'Lunch', 'Batch cook', '~1.5 kg beef mince; ~2 tins tomatoes; Onion 2 @Produce; Carrot 2 @Produce'],
  ['Katsu curry', 'Lunch', 'Batch cook', 'Chicken breast 1 kg @Meat; Panko 200 g @Pantry; Japanese curry roux 1 pack @Pantry; Carrot 3 @Produce; Potato 4 @Produce'],
  ['Butter chicken', 'Lunch', 'Batch cook, Low carb', 'Chicken thighs 1.2 kg @Meat; Cream 300 ml @Dairy; Butter 80 g @Dairy; Tomato paste 2 tbsp @Pantry; Garam masala 2 tbsp @Pantry'],
  ['White chicken chili', 'Lunch', 'Batch cook, Carbs included', 'Chicken breast 1 kg @Meat; Cannellini beans 2 tin @Pantry; Chicken stock 1 l @Pantry; Green chillies 2 @Produce; Sour cream 200 g @Dairy'],
  ['Chili con carne', 'Lunch', 'Batch cook', 'Beef mince 1 kg @Meat; Kidney beans 2 tin @Pantry; Tinned tomatoes 2 tin @Pantry; Onion 2 @Produce; Capsicum 2 @Produce'],
  ['Plov', 'Lunch', 'Batch cook, Carbs included', 'Lamb shoulder 1 kg @Meat; Basmati rice 600 g @Pantry; Carrot 4 @Produce; Onion 2 @Produce; Garlic 1 head @Produce'],
  ['Beef cheeks', 'Lunch, Dinner', 'Batch cook, Low carb', 'Beef cheeks 1.5 kg @Meat; Red wine 500 ml @Pantry; Onion 2 @Produce; Carrot 2 @Produce'],
  ['Beef ribs', 'Lunch, Dinner', 'Batch cook, Low carb', 'Beef short ribs 2 kg @Meat; BBQ rub 3 tbsp @Pantry; Onion 1 @Produce'],
  ['Beef stroganoff', 'Lunch, Dinner', 'Batch cook, Low carb', 'Beef brisket 1.2 kg @Meat; Mushrooms 400 g @Produce; Sour cream 300 g @Dairy; Onion 2 @Produce'],
  ['Meatball soup', 'Lunch', 'Batch cook', '~beef and turkey mince; ~potatoes; ~carrots; ~dill'],
  ['Tomato soup', 'Lunch', 'Batch cook', 'Tomatoes 1.5 kg @Produce; Onion 2 @Produce; Cream 200 ml @Dairy; Vegetable stock 1 l @Pantry'],
  ['Tikka masala', 'Lunch, Dinner', 'Batch cook, Low carb', 'Chicken thighs 1.2 kg @Meat; Greek yoghurt 300 g @Dairy; Tikka paste 1 jar @Pantry; Tinned tomatoes 1 tin @Pantry; Onion 2 @Produce'],
  // Lunch, quick
  ['Mushroom gnocchi', 'Lunch', 'Quick, Carbs included', 'Gnocchi 1 kg @Pantry; Mushrooms 500 g @Produce; Cream 300 ml @Dairy; Parmesan 80 g @Dairy; Spinach 120 g @Produce'],
  ['Tuna/Chicken pasta', 'Lunch', 'Quick, Carbs included', 'Penne 500 g @Pantry; Tinned tuna 2 tin @Pantry; Sweetcorn 1 tin @Pantry; Cheddar 150 g @Dairy'],
  ['Lasagne', 'Lunch', 'Quick, Carbs included', 'Frozen lasagne 2 pack @Frozen'],
  // Dinner
  ['Arayes', 'Dinner', 'Quick, Carbs included', 'Lamb mince 600 g @Meat; Pita bread 6 @Bakery; Parsley 1 bunch @Produce; Onion 1 @Produce'],
  ['Boiled Prawns', 'Dinner', 'Quick, Low carb', 'Green prawns 1 kg @Seafood; Lemon 2 @Produce; Garlic 4 clove @Produce'],
  ['Cannelloni', 'Dinner', 'Batch cook, Carbs included, Pies', 'Cannelloni tubes 250 g @Pantry; Ricotta 500 g @Dairy; Spinach 300 g @Produce; Passata 700 g @Pantry; Mozzarella 200 g @Dairy'],
  ['Cheese and spinach Pie', 'Dinner', 'Batch cook, Carbs included, Pies', 'Puff pastry 2 sheet @Frozen; Feta 300 g @Dairy; Spinach 400 g @Produce; Eggs 4 @Dairy'],
  ['Chicken Sous Vide', 'Dinner', 'Batch cook, Low carb', 'Chicken breast 1.2 kg @Meat; Thyme 1 bunch @Produce; Butter 50 g @Dairy'],
  ['Kurniki', 'Dinner', 'Batch cook, Carbs included, Pies', 'Chicken thighs 800 g @Meat; Puff pastry 3 sheet @Frozen; Potato 4 @Produce; Onion 2 @Produce'],
  ['Chicken cutlets', 'Dinner', 'Batch cook, Quick, Low carb', 'Chicken mince 1 kg @Meat; Broccoli 1 head @Produce; Eggs 2 @Dairy; Onion 1 @Produce'],
  ['Halloumi', 'Dinner', 'Quick, Low carb', 'Halloumi 2 pack @Dairy; Lemon 1 @Produce; Cherry tomatoes 250 g @Produce'],
  ['Sausages', 'Dinner', 'Quick, Low carb', 'Pork sausages 12 @Meat; Onion 2 @Produce; Mustard 1 jar @Pantry'],
  ['Tomato meatballs', 'Dinner', 'Quick, Low carb', 'Beef mince 800 g @Meat; Passata 700 g @Pantry; Parmesan 50 g @Dairy; Basil 1 bunch @Produce'],
  ['Chicken nuggets', 'Dinner', 'Quick', 'Chicken nuggets 1 kg @Frozen'],
  ['Australian pies', 'Dinner', 'Quick, Pies', 'Party pies 2 pack @Frozen; Tomato sauce 1 bottle @Pantry'],
  // Breakfast
  ['Shakshuka', 'Breakfast', '', 'Eggs 6 @Dairy; Tinned tomatoes 2 tin @Pantry; Capsicum 2 @Produce; Feta 100 g @Dairy; Sourdough 1 loaf @Bakery'],
  ['Banana Waffles', 'Breakfast', '', 'Bananas 3 @Produce; Self-raising flour 300 g @Pantry; Milk 400 ml @Dairy; Eggs 2 @Dairy; Maple syrup 1 bottle @Pantry'],
  ['Sweet potato waffles', 'Breakfast', '', 'Sweet potato 1 @Produce; Self-raising flour 250 g @Pantry; Milk 300 ml @Dairy; Eggs 2 @Dairy'],
  ['Blinchiki', 'Breakfast', '', 'Plain flour 300 g @Pantry; Milk 750 ml @Dairy; Eggs 3 @Dairy; Sour cream 200 g @Dairy'],
  // Sides
  ['Quinoa', 'Side', 'Dinner carb', 'Quinoa 300 g @Pantry'],
  ['Buckwheat', 'Side', 'Dinner carb', 'Buckwheat 400 g @Pantry'],
  ['Sweet potato', 'Side', 'Dinner carb', 'Sweet potato 1 kg @Produce'],
  ['Corn', 'Side', 'Dinner carb', 'Corn cobs 4 @Produce'],
  ['Bulgur', 'Side', 'Dinner carb', 'Bulgur 300 g @Pantry'],
  ['Spiced rice', 'Side', 'Carb side', 'Basmati rice 400 g @Pantry; Cumin seeds 1 tsp @Pantry'],
  ['Flatbreads', 'Side', 'Carb side', 'Flatbreads 1 pack @Bakery'],
  ['Brown rice', 'Side', 'Carb side', 'Brown rice 400 g @Pantry'],
  ['Basmati rice', 'Side', 'Carb side', 'Basmati rice 400 g @Pantry'],
  ['Pasta', 'Side', 'Carb side', 'Spaghetti 500 g @Pantry'],
  ['Veg sauté', 'Side', 'Veg side', 'Zucchini 2 @Produce; Capsicum 2 @Produce'],
  ['Broccoli', 'Side', 'Veg side', 'Broccoli 2 head @Produce'],
  // Not planned (no category): never picked, but they exist in Mealie too
  ['Hummus', '', '', 'Chickpeas 2 tin @Pantry; Tahini 1 jar @Pantry'],
]

const list = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean)
    .map((name) => ({ name }))
const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
/** A stable id that looks like Mealie's (the server checks the 36-character shape for photos). */
function uuidFor(i: number) {
  const hex = (i + 1).toString(16).padStart(12, '0')
  return `5a3f1e00-0000-4000-8000-${hex}`
}
function ingredient(text: string): SampleIngredient {
  if (text.startsWith('~')) return { food: null, unit: null, quantity: null, note: text.slice(1), display: text.slice(1) }
  const m = /^(.+?)\s+([\d.]+)(?:\s+([a-z]+))?\s+@(.+)$/i.exec(text)
  if (!m) return { note: text, display: text }
  const [, food, qty, unit, label] = m
  return {
    quantity: Number(qty),
    unit: unit ? { name: unit, abbreviation: unit } : null,
    food: { name: food, label: { name: label } },
  }
}

export const RECIPES: SampleRecipe[] = RAW.map(([name, cats, tags, ings], i) => ({
  id: uuidFor(i),
  slug: slugify(name),
  name,
  image: 'sample',
  recipeCategory: list(cats),
  tags: list(tags),
  recipeIngredient: ings.split(';').map((s) => ingredient(s.trim())),
}))

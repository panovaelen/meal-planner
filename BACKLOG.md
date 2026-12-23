# Mealie backlog

Postponed tasks. Pick one, tell Claude "let's do backlog item N".
Each item needs a fresh Mealie API token (Profile > API Tokens), except where noted.

## 1. Add protein tags to recipes
Added 10 Nov 2026.
- New tags: Chicken, Beef, Lamb, Seafood, Vegetarian. Only on Lunch and Dinner recipes.
- Purpose: lets the week planner avoid repeats (e.g. no chicken twice for dinner).
- Proposed mapping:
  - Chicken: Mexican Shredded Chicken, Chicken tikka masala, Japanese Chicken Katsu Curry, Instant Pot Butter Chicken, Instant Pot White Chicken Chili, Chicken breast Sous Vide, Chicken and broccoli cutlets, Chicken nuggets, Курники
  - Beef: Beef Brisket Sous Vide, Beef Brisket Stroganoff, Щечки говяжьи, Ребрышки говяжьи, Bolognese, Brisket Chili Con Carne, Суп с фрикадельками (beef + turkey)
  - Lamb: Баранья нога, Slow cook lamb ragu, Plov Uzbek
  - Seafood: Boiled Prawns
  - Vegetarian: Pan-fried halloumi, Creamy Mushroom Gnocchi, Томатный суп, Пирог с сыром и шпинатом, Канеллони Шпинат-Рикотта
- Open questions for Dima (meat not clear from ingredients): Sausages, Meatballs in tomato sauce, Australian pies, Lasagne, Arayes ("any mince"), Pasta with canned tuna or chicken.
- Note: Fish/Prawns tags were dropped on 4 Nov because no rule used them; Seafood comes back for repeat-avoidance.

## 2. Fix ingredient lists for a usable shopping list
Added 10 Nov 2026.
- Many older recipes store ingredients as plain text (e.g. Bolognese "1.5 kg beef mince", Суп с фрикадельками with no quantities), so the shopping list can't merge or sum them.
- Goal: structured quantity + unit + food for every planned recipe, with clear food names (rename/merge duplicate foods).
- Approach: run Mealie's ingredient parser per recipe, review, then save. The 12 new recipes are already structured.
- Shopping lists in Mealie: "Planned week" (created 10 Nov) and "Kupikupi" (old).
- Add the missing serving extras to recipes so they reach the shopping list (Dima, 24 Nov 2026). Examples: Shakshuka needs bread, Блинчики need sour cream. Go through the planned recipes and add what is eaten with each dish.

## 3. Delete the old "Instant pot" tag
Added 10 Nov 2026. On hold by Dima.
- No recipe uses it any more, so it has no effect on planning.
- Blocked: the Mealie user has no "Can organize" permission (DELETE returned 403). Either an admin deletes it in the UI (Settings > Data Management > Tags), or grant that user "Can organize" and Claude deletes it via API.

## 4. Tag changes in Mealie (done by hand, in the Mealie UI)
Added 17 Nov 2026. You'll do these yourself later.
- **Rename tags** (needs "Can organize" or an admin: Settings > Data Management > Tags):
  - Carb side → **Lunch side**
  - Dinner carb → **Dinner side**
  - Meal plan rules keep working (they use tag IDs). CLAUDE.md still uses the current names, with a "to be renamed" note; after the rename, ask Claude to switch CLAUDE.md to the new names. Update `Mealie_planner_proposal.xlsx` too if you still use it.
- **Add the Low carb tag** (keep existing tags) to:
  - Bolognese
  - Japanese Chicken Katsu Curry
  - So they get a lunch side under the new side rules.
- Optional: tidy Tuesday 17 Nov in the meal plan, which has Roast sweet potato as a side twice.

## 5. Release the side changes as v0.1.1
Done 24 Nov 2026: tagged `v0.1.1`, image `ghcr.io/panovaelen/meal-planner:0.1.1` (also `:0.1`). Includes sides per meal, cart toggle per card and the design updates up to 18 Nov.
- Roll back: point the deployment at an older image tag (e.g. `:0.1.0`). Every release tag stays in git and GHCR.

## Waiting for the next release
Done 8 Dec 2026: everything below shipped in v0.2.0. Nothing is waiting for a release now.
- Version label at the bottom of the page ("Meal planner v0.x.y", grey). Version comes from the release tag via the Docker build arg `APP_VERSION` (added 24 Nov 2026).
- v10 layout, step 1 of item 6 (built 24 Nov 2026, local only, not committed): two Monday-to-Sunday weeks, desktop day-by-meal grid (v10 C), phone cards (v10 A), leftovers shown as their dish with its photo, opens scrolled to today, "Plan week" opens the day picker (desktop bar, phone bottom drawer); its "Plan N days" button is inactive until step 2. Shopping list = the Thursday-to-Wednesday week of the next shop. Replaced the 7-columns-in-one-row change, which was dropped.

## 6. Next app feature: Generate week (v0.2.0)
Added 17 Nov 2026. Done 8 Dec 2026: released as v0.2.0 (built as "Plan week", with swap, change side and clear a day). The last two points are still open, see item 7.
- One click fills Thursday to Wednesday from the meal plan rules and writes it to Mealie.
- Adds sides automatically: Low carb mains get one (lunch from Carb side, dinner from Dinner carb; Lunch side / Dinner side after item 4), leftover days repeat the first day's side, each side gets its `for: lunch` / `for: dinner` note.
- Breakfasts on Sat and Sun (added 24 Nov 2026): Sunday's must differ from Saturday's, and both should differ from the previous week's when there are enough Breakfast recipes (only 4 on 24 Nov). Mealie's Random can't do this, so Generate has to.
- Also: swap a dish, change a side from the side chip. First feature that writes to Mealie.
- Build it with the v10 design (design canvas, 24 Nov 2026): desktop = "v10 C" (day by meal grid, leftovers look like any dish), phone = "v10 A phone" (cards, planner in a bottom drawer). Monday-to-Sunday weeks, two weeks shown.
- Past days: not shown (Dima, 29 Nov 2026). The list starts with today; earlier ideas (scroll up, text link, photo strip, summary card in canvas v13) were dropped. Weeks that are fully over still show when reached with the back arrow.
- Planner default: start the day after the last planned day, 7 days, within the two weeks on screen (the picker shows only those two weeks).
- Decided 25 Nov 2026 (Dima): Plan week replans every selected day, replacing meals already planned there. Swapping a dish is part of step 2.
- Swap, decided 25 Nov 2026 (Dima): the new dish is chosen from a short list (dishes that suit the slot, e.g. for a leftovers lunch: Quick and Batch cook lunches), not random. Swapping one day of a multi-day dish makes that day its own dish: its leftovers note is replaced by the new recipe (plus a side if Low carb), the original dish shrinks to its other days (no double portion if it is down to one day). Swapping the cook day asks: swap both days, or swap this day only (the next day then becomes the cook day). Undo for a few seconds.
- Phone design (canvas v11, 25 Nov 2026): calendar planner (v11 planner 3), two views to test with a switch (v11 phone 2 columns and v11 phone 3 runs), "⋯" menu per card for shopping list and swap, a small floating Plan week button, and a bottom bar to switch between the plan and the shopping list.
- Also: save each meal's shopping-list on/off state (the cart button on the card) in Mealie, e.g. as a note on the plan entry, so all devices share it. Until then it's saved per browser (localStorage).
- Tell the infra team when it ships: their smoke test "add a shopping item" still needs a shopping-list write feature.

## 7. Open after v0.2.0
Added 23 Dec 2026, carried over from item 6.
- Save each meal's shopping-list on/off state (cart button) in Mealie so all devices share it. Still saved per browser (localStorage).
- Tell the infra team v0.2.0 shipped. Their smoke test "add a shopping item" still needs a shopping-list write feature, which the app doesn't have.

## Later ideas (not committed)
- **Read the meal plan rules from Mealie** instead of the copy in `server/plan.ts`, so changing a rule in Mealie is enough (added 27 Nov 2026). The cook and leftover days would still live in the app.
- **Plan-the-week engine** (n8n workflow): superseded by item 6, which builds Generate week into the app itself.
- **Own week-planner app:** built. Repo https://github.com/panovaelen/meal-planner, image `ghcr.io/panovaelen/meal-planner`, see CLAUDE.md.

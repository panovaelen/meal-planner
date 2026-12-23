# Mealie meal planner setup

Family meal planning in Mealie at https://mealie.kotah.ru (self-hosted, k3s, behind Traefik and possibly Authentik).
Goal: Mealie's meal planner picks lunches and dinners for a Thursday to Wednesday week, using categories, tags and meal plan rules.

Why this project exists (from the claude.ai Project "Food Planning App" intro, 3 Nov 2026): a short learning project. Main goal: learn AI-assisted design and prototyping (Claude, Figma, an AI prototyping tool, Claude skills). Second goal: something Dima actually uses every week to plan meals and shopping.

Source of truth: `Mealie_planner_proposal.xlsx` (kept outside this repo) (tabs: Tags, Week, Rules, Recipes, New recipes, Decisions). The tables below are a copy of it as of 4 Nov 2026.

## Working with Dima
- Be direct and concise. No em dashes.
- Show planned changes and wait for an OK before writing to Mealie.
- Never save the Mealie API token to a file. Ask for it and keep it in the shell environment only.
- Exception for the week planner app (this repo): it reads `MEALIE_URL` and `MEALIE_API_TOKEN` from container environment variables, set by the infra team (decided 17 Nov 2026). Never put the token in the repo, a Dockerfile or a .env file.
- Don't create script files for one-off API work; make the API calls directly.

## Status (4 Nov 2026)
Done in Mealie:
- [x] Categories created: Lunch, Dinner, Side, Breakfast
- [x] Tags created: Batch cook, Quick, Low carb, Carbs included, Pies, Dinner carb, Carb side, Veg side
- [x] 12 simple recipes created (the "New" table below), with ingredients and steps

Next, in this order:
1. [x] **Tag and categorize all 64 recipes** (done 4 Nov 2026, verified by read-back) via the Mealie API (see "How to apply" below).
2. [-] **Delete the old "Instant pot" tag**: on hold (Dima, 10 Nov 2026). The tag is unused by all recipes. Don't raise it unless Dima asks. If resumed: the Mealie user has no "Can organize" permission (DELETE returned 403), so an admin deletes it in the UI or grants the permission.
3. [x] **Meal plan rules**: 9 rules created via API on 5 Nov 2026 and read back. Still to do: Dima checks them by pressing Random 5 to 6 times per day.

Postponed work lives in [BACKLOG.md](BACKLOG.md). Add new postponed items there, not here.

## Week planner app (prototype, started 17 Nov 2026)
- Code in this repo: Vite + React + TypeScript + Tailwind v4 + shadcn/ui (base-nova style) + Lucide icons.
- Theme: Dima's tweakcn "v8 orange" theme in `src/index.css`, original values (his choice). Readable alternatives for 3 low-contrast values are in comments there.
- Design decisions come from the "Week Planner" design canvas, version 6 (https://claude.ai/artifact/3hpthUgY6P3A4RQHWirDT3): one card per recipe on desktop (4 + 3 days), tabs on phone, photo on every card, side dish as a chip, shopping list in a Sheet with "Copy for Keep". Leftover and freezer tags removed for now (Dima, 17 Nov 2026).
- Connected to Mealie, read-only: `server/mealie.ts` serves `/api/days?start=&days=` (the app loads 21 days from a Monday), `/api/week`, `/api/shopping` and `/api/image/<recipeId>` (photo proxy). Mealie "side" entries show as a chip on their meal. "Leftovers: <dish>" notes show as the dish with its photo. Shopping list (Thursday-to-Wednesday plan week of the next shop) merges structured ingredients by food + unit, grouped by the food's Mealie label; plain-text ingredients are listed under "Not parsed in Mealie yet".
- One plan per screen since 8 Dec 2026 (Dima): Save to Mealie also adds a note on the plan's first day (entry type snack, title "Plan · Tue 8 – Mon 14 Dec", text "plan: 2026-12-08..2026-12-14"); the app reads these via `/api/plans`, never shows them as meals, shortens older overlapping plans, and switches to the next plan once it is saved and the current one has a day or less left. Days no plan covers show as up to 7 days ("From today"). Past days in the plan are faded. The shopping list covers the plan on screen.
- Layout since 24 Nov 2026 (v10, local, not released yet), now per plan instead of two Monday-to-Sunday weeks; desktop = day-by-meal grid (canvas "v10 C"), phone = cards (canvas "v10 A phone"). "Plan week" opens the day picker (desktop pop-up, phone bottom drawer from a small floating button). Phone has four test views (days, week map from canvas v15, week map v5 from canvas v17 added 8 Dec 2026, one card per dish; the week map replaced the lunch-and-dinner columns view on 6 Dec 2026). In week map v5, "+ Plan" on an empty slot opens the dish list and saves one dish for that meal, chosen with the selector top right and remembered per browser; a bottom bar switches between the plan and the shopping list; each card has a "⋯" menu (shopping list on/off, swap). Since 8 Dec 2026 (Dima): Week map uses the canvas v19 "A+" cards (same 42px photo on every card, name under it, rows 108px) and side chip "A+" (white fill, 12px, larger tap area); week map v5 uses the same chip; week map v5 cards use canvas v16 "Option 1" (wide photo on top, 88px tall on every card, name under it, "⋯" bottom right, no dashed day lines, rows 154px). Dish name sizes (Dima, 8 Dec 2026): 15px medium on one card per dish, 14px medium in lists (Days view, Plan week summary, desktop), 13px medium in both week maps and their breakfast lists.
- Plan week summary (8 Dec 2026, Dima): a switch List | Week map | Dish cards shows the unsaved draft (remembered per browser, key `mp-plan-view`). In the draft views the "⋯" picks another dish (Surprise me or the list), the side only shows, the day squares do nothing; nothing reaches Mealie before Save. Uses `DraftContext` in `phone-views.tsx`.
- Shopping list, new flow (Lena, 23 Dec 2026, on branch `claude/phone-preview`, not released): the list is empty until dishes are chosen, so a newly planned week starts empty. Opening it shows the plan's dishes (each recipe on its cook day, with the side planned with it that day; leftover days are not separate dishes) from `/api/shopping/dishes?start=&end=`; each has a drop-down of its ingredients to tick and untick, then "Add N dishes to shop". Cards at the top show the dishes on the list, each with a remove button. Phone screen after Lena's reference picture (23 Dec 2026), in the app's own fonts, sizes and colours (her ask): no app header there; title with Copy (share icon) and "⋯" (add dishes, copy for Keep, clear the list); a folding "Dishes" panel of cards with a black ×; "N items" with an Aisle / A–Z sort; the merged list (food + unit, grouped by label) on a white sheet with empty boxes. Ticking an item crosses it out, then it slides away into "Ticked" at the bottom (tap again in time to keep it; untick under Ticked to put it back). A + button adds more dishes in a bottom sheet. Each item has a small food picture: Microsoft Fluent Emoji 3D (MIT, `public/ingredients/`, licence file there), picked by food name in `src/lib/food-icons.ts` (first matching rule; no match = plate picture; add a rule for a new food). The phone preview replaces most of them with TheMealDB's real ingredient photos (Lena's choice, 23 Dec 2026): `DEMO_FOOD_PHOTOS=/mnt/project-files/recipe-photos/ingredients-mealdb` at build time (folder with `photos.json`, food name to file), downloaded once through Sparekey's read-only `themealdb` service. Never commit them: TheMealDB is free for personal projects but states no image licence. Using them in the real app would mean loading them from TheMealDB at runtime (not built). The cart icon and the "⋯" menu on meal cards now add or remove a dish (all ingredients). Choices are saved per browser (localStorage `mp-shopping-picks`, by Mealie plan entry id); saving them in Mealie would be the app's first shopping-list write (BACKLOG item 7). The old `/api/shopping` route is no longer used by the app.
- Writes to Mealie (step 2, built 25 Nov 2026, local only): Plan week (calendar, preview, "Save to Mealie" replaces the chosen days), swap (short list; whole dish or this day only), change side (whole dish), clear a day. Logic in `server/plan.ts`.
- The app's week template in `server/plan.ts` is a copy of the Mealie meal plan rules (not read from Mealie). If a rule changes in Mealie, update `TEMPLATE`/`RULE` there too (Dima, 27 Nov 2026: fine for now; reading rules live is in BACKLOG.md "Later ideas").
- Run locally: `npm run local` asks for the Mealie token (hidden, kept in that process only) and starts the dev server (port 5173, also on the local network). `MEALIE_URL` comes from `.env` (gitignored, address only, never the token). Added 27 Nov 2026.
- Hosting contract: `HANDOVER.md` (copied from the infra team's handover note). This repo is public; images go to GHCR via `.github/workflows/release.yml` (multi-arch, semver tags only, never `latest`). Target host: `plan.mealie.kotah.ru` behind Authentik.
- Released: v0.1.0 (17 Nov 2026), v0.1.1 (24 Nov 2026), v0.2.0 (8 Dec 2026: Plan week with save, swap, side, clear; one plan per screen; phone views; first release that writes to Mealie). Repo https://github.com/panovaelen/meal-planner (public), image `ghcr.io/panovaelen/meal-planner:<version>`, plus `:0.1` / `:0.2` for the latest 0.1.x / 0.2.x (public, linux/amd64 + linux/arm64). Rollback = deploy an older version tag; no release branches. Release = `git tag vX.Y.Z && git push origin vX.Y.Z` from the repo root. `gh` CLI is logged in as panovaelen.
- Phone preview (23 Dec 2026, for Lena to try changes on her phone before a release): `npm run build:demo` builds the same app into `dist-demo/` with sample recipes instead of Mealie (`demo/`). The real server code (`server/mealie.ts`, `server/plan.ts`) runs in the browser against a pretend Mealie kept in localStorage, so Plan week, swap, side, clear and the shopping list all work; photos: build with `DEMO_PHOTOS=/mnt/project-files/recipe-photos/preview npm run build:demo` to add copies of the Mealie recipe photos (resized, with `photos.json` name-to-file map; never commit them, the repo is public); without it the dishes get drawn pictures. `npm run dev:demo` runs it locally; `npm run check:demo` checks the built preview answers /api from sample data (Vite turns `process.env` into `{}` in browser code, so the demo build maps it to `globalThis.process.env`; the first release of the preview failed on that). Only `--mode demo` uses `demo/`; the normal build and the Docker image never include it (`demo/` is in `.dockerignore`). Published as the claude.ai artifact "Meal planner preview" (https://claude.ai/artifact/SsWu4m7nF7yvb9DKtCJdU2); republish `dist-demo/` to that same artifact after each change. If a route is added to `handleApi`, add it to `demo/api.ts` too.
- Production: `Dockerfile` (node:24-alpine, runs `node server/index.ts` on port 8080, serves `dist/` plus the API). Needs `MEALIE_URL` and `MEALIE_API_TOKEN` env vars.

## How to apply tags and categories (step 1)
1. GET all tags (`/api/organizers/tags`), categories (`/api/organizers/categories`) and recipes (`/api/recipes`), paging with `page` and `perPage`. Auth: `Authorization: Bearer $MEALIE_API_TOKEN`.
2. Match recipes to the tables below by name, ignoring case and extra spaces (some Mealie names have double or trailing spaces). Stop and list any names that don't match.
3. Show Dima the planned changes (current vs planned) and wait for his OK.
4. For each recipe: `PATCH /api/recipes/{slug}` with `recipeCategory` and `tags` as lists of the existing objects (`id`, `name`, `slug`). This replaces existing tags, which is intended (it removes Instant pot).
5. Read every recipe back and report any mismatch.
If a request returns an HTML login page instead of JSON, Authentik is in front of the API; help Dima allow token requests through to `/api`.

## The system
**Categories** say which slot a recipe fills. **Tags** say how it's made.

| Name | Type | Meaning |
|---|---|---|
| Lunch | Category | Batch-cooked lunches and quick Saturday lunches |
| Dinner | Category | Main dish for dinner |
| Side | Category | Served next to a main |
| Breakfast | Category | Used only by the Saturday and Sunday breakfast rules |
| Batch cook | Tag | Big cook on Sunday or Friday, extra goes to the freezer |
| Quick | Tag | About 20 min, incl. ready-made from the freezer |
| Low carb | Tag | Main with no carbs |
| Carbs included | Tag | Main already has carbs, so skip the carb side |
| Pies | Tag | Pies and other allowed carb dinners (e.g. cannelloni) |
| Dinner carb | Tag | Dinner sides: complex carbs that suit dinner; the dinner Side rule picks from these. To be renamed "Dinner side" (see BACKLOG.md item 4) |
| Carb side | Tag | Lunch sides (rice, flatbread, pasta). To be renamed "Lunch side" (see BACKLOG.md item 4) |
| Veg side | Tag | Non-starchy veg, an extra next to the carb side |

A dinner = Dinner main (that day's rule) + one Dinner carb (side rule) + salad (always, not planned). Skip the side if the main is Carbs included.

Sides, decided 17 Nov 2026 (for the app's Generate week and side picker):
- A main tagged **Low carb** gets a side; others don't. Lunch sides come from **Carb side**, dinner sides from **Dinner carb**.
- Leftover days (e.g. Tue/Wed lunch) get the same side as the day the dish is first eaten.
- Mealie can't link a side to a meal, so the side entry's note says which one: `for: lunch` or `for: dinner`. Sides without that note are shown on dinner.
- Bolognese and Katsu curry should be tagged Low carb (to do by hand in Mealie, BACKLOG.md item 4).

## Meal plan rules
| Day | Meal | Filter |
|---|---|---|
| Thu | Lunch | Category = Lunch AND Tag = Batch cook |
| Thu | Dinner | Category = Dinner AND ( Tag = Quick OR Tag = Pies ) |
| Fri | Dinner | Category = Dinner AND Tag = Batch cook AND Tag = Low carb |
| Sat | Breakfast | Category = Breakfast |
| Sat | Lunch | Category = Lunch AND Tag = Quick |
| Sun | Breakfast | Category = Breakfast |
| Mon | Lunch | Category = Lunch AND Tag = Batch cook |
| Mon | Dinner | Category = Dinner AND ( Tag = Quick OR Tag = Pies ) |
| Tue | Dinner | Category = Dinner AND Tag = Batch cook AND Tag = Low carb |
| Any day | Side | Category = Side AND Tag = Dinner carb |

Created in Mealie via API on 5 Nov 2026 (decided 5 Nov: no pies on batch-cook dinners). Changed 24 Nov 2026 (Dima): added Thu Lunch and Tue Dinner, Mon Dinner changed to Quick OR Pies, Sun and Wed Dinner rules deleted. Read back the same day. Sun Breakfast added later on 24 Nov (10 rules); Sunday's breakfast should differ from Saturday's (Random can't enforce it, pick by hand or Generate).
Rules can be read and changed through the Mealie API from Dima's browser session (Chrome, signed in), no token needed.
Use the brackets exactly; without them the OR can match any pie, including desserts.
Mealie combines all rules that match a day and meal type, which is why each day has its own rule.
Leftover slots: add a note entry by hand (e.g. "Leftovers: Bolognese"); don't press Random there, since with no matching rule it picks from all recipes.

## The week (Thursday to Wednesday)
Changed 24 Nov 2026 (Dima).

| Day | Breakfast | Lunch | Dinner |
|---|---|---|---|
| Thu | - | Batch-cook lunch (rule) | Quick or pie dinner (rule) |
| Fri (cook) | - | Leftovers from Thu lunch (note) | Big-cook dinner (rule) |
| Sat | Breakfast (rule) | Quick lunch (rule), double portion | Leftovers from Fri (note) |
| Sun (cook lunch) | Breakfast (rule), not Saturday's | Leftovers from Sat lunch (note) | Leftovers from Fri (note) |
| Mon (cook dinner) | - | Sunday batch lunch (rule) | Quick or pie dinner (rule) |
| Tue | - | Leftovers from Mon (note) | Monday-night batch dinner (rule) |
| Wed | - | Leftovers from Mon (note) | Leftovers from Tue (note) |

Cooks: Fri dinner covers Fri to Sun dinners. Sunday cooks only the batch lunch (Mon to Wed lunches). Monday night cooks the batch dinner for Tue and Wed. Batch recipes are planned on the day first eaten, not the cook day. Low carb mains get a side; leftover days get the same side as the day first eaten.
No "Freezer lunch" notes: Thu lunch is a real Batch cook recipe. If it comes from the freezer, switch its cart icon off in the app so it stays off the shopping list.
"Note" = a text entry in Mealie, not a recipe. Shopping is Wed or Thu, so one shop covers the Fri, Sun and Mon cooks. Fish nights: add Boiled Prawns by hand as a second dinner.

## Key decisions
- Plan lunches, dinners and Saturday and Sunday breakfasts (Sunday added 24 Nov 2026). The evening salad is not planned.
- Keep categories (slot) separate from tags (how it's made).
- Fish and Prawns tags dropped for now: no rule used them.
- Rice stays Carb side, not Dinner carb. Lamb ragu tagged Low carb and cannelloni tagged Pies so every Dinner recipe is reachable by a rule.
- Instant pot tag removed. Poached eggs and soft-boiled eggs stay Not planned.

## Recipe plan: existing recipes (52)
Recipe names shortened in Mealie on 8 Dec 2026 (Dima); the tables use the new names. "Leftovers: <dish>" notes must use the exact recipe name. Japanese curry (added 11 Nov 2026) is not in these tables.
| Recipe | Categories | Tags |
|---|---|---|
| Lamb leg Granny | Lunch, Dinner | Batch cook, Low carb |
| Бисквитный рулет на желтках | Not planned | - |
| Бисквитный рулет | Not planned | - |
| Меренговый рулет | Not planned | - |
| Hummus | Not planned | - |
| Shakshuka | Breakfast | - |
| Arayes | Dinner | Quick, Carbs included |
| Brisket Sous Vide | Lunch, Dinner | Batch cook, Low carb |
| Mushroom gnocchi | Lunch | Quick, Carbs included |
| Boiled Prawns | Dinner | Quick, Low carb |
| Mexican chicken | Lunch, Dinner | Batch cook, Low carb |
| Set & Forget Yogurt | Not planned | - |
| Lamb ragu | Lunch, Dinner | Batch cook, Low carb |
| Паштет из куриной печени | Not planned | - |
| Рыба соленая | Not planned | - |
| Descale Barista Express | Not planned | - |
| Banana Waffles | Breakfast | - |
| Poached eggs | Not planned | - |
| Sweet potato waffles | Breakfast | - |
| Bolognese | Lunch | Batch cook |
| Japanese Curry Roux | Not planned | - |
| Katsu curry | Lunch | Batch cook |
| Butter chicken | Lunch | Batch cook, Low carb |
| White chicken chili | Lunch | Batch cook, Carbs included |
| Chili con carne | Lunch | Batch cook |
| Plov | Lunch | Batch cook, Carbs included |
| Beef cheeks | Lunch, Dinner | Batch cook, Low carb |
| Beef ribs | Lunch, Dinner | Batch cook, Low carb |
| Cannelloni | Dinner | Batch cook, Carbs included, Pies |
| Quinoa | Side | Dinner carb |
| Cheese and spinach Pie | Dinner | Batch cook, Carbs included, Pies |
| Buckwheat | Side | Dinner carb |
| Mashed potatoes | Not planned | - |
| Beef stroganoff | Lunch, Dinner | Batch cook, Low carb |
| Duck breast | Not planned | Low carb |
| Beetroot | Not planned | Veg side |
| Blinchiki | Breakfast | - |
| Spiced rice | Side | Carb side |
| Пирог ягодный | Not planned | Pies |
| Meatball soup | Lunch | Batch cook |
| Tomato soup | Lunch | Batch cook |
| Flatbreads | Side | Carb side |
| Cottage cheese | Not planned | - |
| Яйца всмятку | Not planned | - |
| Chicken Sous Vide | Dinner | Batch cook, Low carb |
| Pineapple salad | Not planned | - |
| Brown rice | Side | Carb side |
| Basmati rice | Side | Carb side |
| Kurniki | Dinner | Batch cook, Carbs included, Pies |
| Chicken cutlets | Dinner | Batch cook, Quick, Low carb |
| Tikka masala | Lunch, Dinner | Batch cook, Low carb |
| Veg sauté | Side | Veg side |

## Recipe plan: new recipes, already created in Mealie (12)
| Recipe | Categories | Tags |
|---|---|---|
| Sweet potato | Side | Dinner carb |
| Corn | Side | Dinner carb |
| Bulgur | Side | Dinner carb |
| Pasta | Side | Carb side |
| Broccoli | Side | Veg side |
| Halloumi | Dinner | Quick, Low carb |
| Sausages | Dinner | Quick, Low carb |
| Tomato meatballs | Dinner | Quick, Low carb |
| Chicken nuggets | Dinner | Quick |
| Tuna/Chicken pasta | Lunch | Quick, Carbs included |
| Lasagne | Lunch | Quick, Carbs included |
| Australian pies | Dinner | Quick, Pies |

"Not planned" = no category, so the planner never picks it. Tags shown on Not planned recipes still get applied.

## Related
- Mealie Tag Map (interactive overview, claude.ai artifact): https://claude.ai/artifact/1npxLzDHx2SChyZzyWWcXP
- Earlier work happened in the claude.ai Project "Food Planning App".

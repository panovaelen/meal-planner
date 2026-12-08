// Plan week, swap, clear and side changes: the app's writes to Mealie.
// The week template mirrors the meal plan rules in Mealie (CLAUDE.md, "The week" and "Meal plan rules").
import {
  addDays,
  allRecipes,
  fmt,
  HttpError,
  mealieSend,
  norm,
  parseDate,
  planEntries,
  rangeLabel,
  sideTarget,
  type MealiePlanEntry,
  type MealieRecipe,
} from './mealie.ts'

type Slot = 'breakfast' | 'lunch' | 'dinner'
const SLOTS: Slot[] = ['breakfast', 'lunch', 'dinner']
const isSlot = (s: unknown): s is Slot => typeof s === 'string' && (SLOTS as string[]).includes(s)

type Rule = { cat: string; all?: string[]; any?: string[] }
const RULE = {
  batchLunch: { cat: 'Lunch', all: ['Batch cook'] },
  quickLunch: { cat: 'Lunch', all: ['Quick'] },
  quickDinner: { cat: 'Dinner', any: ['Quick', 'Pies'] },
  batchDinner: { cat: 'Dinner', all: ['Batch cook', 'Low carb'] },
  breakfast: { cat: 'Breakfast' },
} satisfies Record<string, Rule>

// Per weekday (0 = Sunday): a slot is either cooked from a rule, or leftovers from N days earlier.
// role: how the dish gets onto the table that day, shown as a label on the cards
//   batch   = batch cooked (Fri dinner, Sunday's lunch batch eaten from Mon, Monday-night dinner eaten from Tue)
//   freezer = a batch dish taken from the freezer (Thu lunch)
export type Role = 'batch' | 'freezer'
type TemplateSlot = { cook: Rule; role?: Role } | { from: number }
const TEMPLATE: Record<number, Partial<Record<Slot, TemplateSlot>>> = {
  4: { lunch: { cook: RULE.batchLunch, role: 'freezer' }, dinner: { cook: RULE.quickDinner } }, // Thu
  5: { lunch: { from: 1 }, dinner: { cook: RULE.batchDinner, role: 'batch' } }, // Fri: big cook, dinners Fri to Sun
  6: { breakfast: { cook: RULE.breakfast }, lunch: { cook: RULE.quickLunch }, dinner: { from: 1 } }, // Sat: double lunch
  0: { breakfast: { cook: RULE.breakfast }, lunch: { from: 1 }, dinner: { from: 2 } }, // Sun: cooks the batch lunch
  1: { lunch: { cook: RULE.batchLunch, role: 'batch' }, dinner: { cook: RULE.quickDinner } }, // Mon: cooks Tuesday's batch dinner
  2: { lunch: { from: 1 }, dinner: { cook: RULE.batchDinner, role: 'batch' } }, // Tue
  3: { lunch: { from: 2 }, dinner: { from: 1 } }, // Wed
}
/** The label for a dish planned on this day and meal (only the first day of a batch dish gets one). */
export function roleFor(date: Date, slot: string): Role | undefined {
  const t = TEMPLATE[date.getUTCDay()]?.[slot as Slot]
  return t && 'cook' in t ? t.role : undefined
}
// All rules per meal, for the swap list.
const SLOT_RULES: Record<Slot, Rule[]> = {
  breakfast: [RULE.breakfast],
  lunch: [RULE.batchLunch, RULE.quickLunch],
  dinner: [RULE.quickDinner, RULE.batchDinner],
}
// Low carb mains get a side: lunch from "Carb side", dinner from "Dinner carb".
const SIDE_TAG: Record<Slot, string | undefined> = { breakfast: undefined, lunch: 'Carb side', dinner: 'Dinner carb' }

const named = (list: { name: string }[] | null | undefined, name: string) => (list ?? []).some((x) => norm(x.name) === norm(name))
const matches = (r: MealieRecipe, rule: Rule) =>
  named(r.recipeCategory, rule.cat) &&
  (rule.all ?? []).every((t) => named(r.tags, t)) &&
  (!rule.any || rule.any.some((t) => named(r.tags, t)))
const lowCarb = (r: MealieRecipe) => named(r.tags, 'Low carb')
/** A short label for choice lists: Quick (incl. ready-made from the freezer), Pie or Batch cook. */
const kindOf = (r: MealieRecipe) =>
  named(r.tags, 'Quick') ? 'Quick' : named(r.tags, 'Pies') ? 'Pie' : named(r.tags, 'Batch cook') ? 'Batch cook' : undefined
const photoOf = (r?: MealieRecipe) => (r?.image ? `/api/image/${r.id}` : undefined)
const randomOf = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)]
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The rule for a slot on a date. Leftover slots use the rule of the day the dish was cooked. */
function ruleFor(date: Date, slot: Slot): Rule {
  const t = TEMPLATE[date.getUTCDay()]?.[slot]
  if (!t) return { cat: cap(slot) }
  if ('cook' in t) return t.cook
  return ruleFor(addDays(date, -t.from), slot)
}

const LEFTOVER = /^leftovers?:\s*(.+)$/i
const isMain = (e: MealiePlanEntry, date: string, slot: Slot) => e.date === date && e.entryType === slot
const sidesOf = (entries: MealiePlanEntry[], date: string, slot: Slot) =>
  entries.filter((e) => e.date === date && e.entryType === 'side' && sideTarget(e) === slot)
/** The dish of an entry: its recipe name, or the dish of a "Leftovers: X" note. */
function dishOf(e?: MealiePlanEntry) {
  if (!e) return undefined
  if (e.recipe) return e.recipe.name.trim()
  const m = LEFTOVER.exec((e.title || e.text || '').trim())
  return m ? m[1].trim() : undefined
}
const isLeftoverNote = (e?: MealiePlanEntry) => !!e && !e.recipeId && LEFTOVER.test((e.title || e.text || '').trim())

function checkDate(s: unknown, what: string) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new HttpError(400, `${what} must be YYYY-MM-DD`)
  return parseDate(s)
}

// ---------- Plan week: preview ----------

export type PlanMeal = {
  slot: Slot
  name: string
  recipeId?: string // a dish to cook
  leftoverOf?: string // or leftovers of this dish
  photo?: string
  role?: Role
  side?: { recipeId: string; name: string }
}
export type PlanDay = { date: string; meals: PlanMeal[] }
export type PlanPreview = { start: string; end: string; days: PlanDay[]; replaces: number }

export async function previewPlan(startParam: unknown, endParam: unknown): Promise<PlanPreview> {
  const start = checkDate(startParam, 'start')
  const end = checkDate(endParam, 'end')
  const count = Math.round((end.getTime() - start.getTime()) / 86400000) + 1
  if (count < 1 || count > 31) throw new HttpError(400, 'Plan between 1 and 31 days at a time')

  const { items, byName } = await allRecipes()
  const existing = await planEntries(addDays(start, -7), end)
  const startKey = fmt(start)
  // Variety: avoid what was eaten in the week before, and repeats inside the plan.
  const recent = new Set(existing.filter((e) => e.date < startKey && e.recipeId).map((e) => e.recipeId as string))
  const used = new Set<string>()
  const pick = (rule: Rule, alsoAvoid?: string) => {
    const all = items.filter((r) => matches(r, rule) && r.id !== alsoAvoid)
    const fresh = all.filter((r) => !recent.has(r.id) && !used.has(r.id))
    const unused = all.filter((r) => !used.has(r.id))
    const r = randomOf(fresh.length ? fresh : unused.length ? unused : all)
    if (r) used.add(r.id)
    return r
  }
  const pickSide = (slot: Slot) => {
    const tag = SIDE_TAG[slot]
    const r = tag ? randomOf(items.filter((x) => matches(x, { cat: 'Side', all: [tag] }))) : undefined
    return r ? { recipeId: r.id, name: r.name.trim() } : undefined
  }
  const cookMeal = (slot: Slot, r: MealieRecipe, role?: Role): PlanMeal => ({
    slot,
    name: r.name.trim(),
    recipeId: r.id,
    photo: photoOf(r),
    side: lowCarb(r) ? pickSide(slot) : undefined,
    role,
  })

  const plan = new Map<string, Map<Slot, PlanMeal>>()
  for (let i = 0; i < count; i++) {
    const date = addDays(start, i)
    const key = fmt(date)
    const day = new Map<Slot, PlanMeal>()
    plan.set(key, day)
    for (const slot of SLOTS) {
      const t = TEMPLATE[date.getUTCDay()]?.[slot]
      if (!t) continue
      if ('cook' in t) {
        // Sunday breakfast must differ from Saturday's.
        let avoid: string | undefined
        if (slot === 'breakfast' && date.getUTCDay() === 0) {
          const satKey = fmt(addDays(date, -1))
          avoid = plan.get(satKey)?.get('breakfast')?.recipeId ?? existing.find((e) => isMain(e, satKey, 'breakfast'))?.recipeId ?? undefined
        }
        const r = pick(t.cook, avoid)
        if (r) day.set(slot, cookMeal(slot, r, t.role))
        continue
      }
      // Leftovers: the dish cooked on the source day, from this plan or already in Mealie.
      const srcKey = fmt(addDays(date, -t.from))
      let src = plan.get(srcKey)?.get(slot)
      if (!src && srcKey < startKey) {
        const e = existing.find((x) => isMain(x, srcKey, slot))
        const dish = dishOf(e)
        if (dish) {
          const side = sidesOf(existing, srcKey, slot)[0]
          src = {
            slot,
            name: dish,
            photo: photoOf(e?.recipe ?? byName.get(norm(dish))),
            side: side?.recipe ? { recipeId: side.recipe.id, name: side.recipe.name.trim() } : undefined,
          }
        }
      }
      if (src) day.set(slot, { slot, name: src.name, leftoverOf: src.name, photo: src.photo, side: src.side })
      else {
        // Nothing to take leftovers from: cook it here instead, using the source day's rule.
        const src = addDays(date, -t.from)
        const r = pick(ruleFor(src, slot))
        if (r) day.set(slot, cookMeal(slot, r, roleFor(src, slot)))
      }
    }
  }

  const replaces = new Set(
    existing.filter((e) => !isPlanMarker(e) && e.date >= startKey && e.date <= fmt(end)).map((e) => e.date),
  ).size
  return {
    start: startKey,
    end: fmt(end),
    replaces,
    days: [...plan.entries()].map(([date, slots]) => ({ date, meals: SLOTS.flatMap((s) => (slots.get(s) ? [slots.get(s)!] : [])) })),
  }
}

/**
 * One other dish for one meal of the preview (the shuffle button on a row). Uses the slot's rule;
 * a leftover day uses the rule of the day it was cooked. Avoids the dishes already in the preview.
 */
export async function alternativeMeal(
  dateParam: unknown,
  slotParam: unknown,
  avoidParam: unknown,
  recipeParam?: unknown,
): Promise<PlanMeal> {
  const date = checkDate(dateParam, 'date')
  if (!isSlot(slotParam)) throw new HttpError(400, 'slot must be breakfast, lunch or dinner')
  const slot = slotParam
  const avoid = new Set(typeof avoidParam === 'string' ? avoidParam.split(',').filter(Boolean) : [])
  const { items } = await allRecipes()
  let r: MealieRecipe | undefined
  if (typeof recipeParam === 'string' && recipeParam) {
    // A dish picked from the list
    r = items.find((x) => x.id === recipeParam)
    if (!r) throw new HttpError(400, 'Unknown recipe')
  } else {
    const recent = new Set(
      (await planEntries(addDays(date, -7), addDays(date, -1))).filter((e) => e.recipeId).map((e) => e.recipeId as string),
    )
    const all = items.filter((x) => matches(x, ruleFor(date, slot)) && !avoid.has(x.id))
    const fresh = all.filter((x) => !recent.has(x.id))
    r = randomOf(fresh.length ? fresh : all)
  }
  if (!r) throw new HttpError(404, 'No other dish fits this meal')
  const tag = SIDE_TAG[slot]
  const side = tag && lowCarb(r) ? randomOf(items.filter((x) => matches(x, { cat: 'Side', all: [tag] }))) : undefined
  return {
    slot,
    name: r.name.trim(),
    recipeId: r.id,
    photo: photoOf(r),
    side: side ? { recipeId: side.id, name: side.name.trim() } : undefined,
    role: roleFor(date, slot),
  }
}

/**
 * Dishes to choose from for one meal of the preview: first those that fit the slot's rule,
 * then the other rules of that meal (e.g. for a dinner: Quick dinners, incl. ready-made from the freezer).
 */
export async function planOptions(dateParam: unknown, slotParam: unknown, avoidParam: unknown) {
  const date = checkDate(dateParam, 'date')
  if (!isSlot(slotParam)) throw new HttpError(400, 'slot must be breakfast, lunch or dinner')
  const slot = slotParam
  const avoid = new Set(typeof avoidParam === 'string' ? avoidParam.split(',').filter(Boolean) : [])
  const { items } = await allRecipes()
  const own = items.filter((r) => matches(r, ruleFor(date, slot)) && !avoid.has(r.id))
  const ownIds = new Set(own.map((r) => r.id))
  const others = items.filter((r) => !ownIds.has(r.id) && !avoid.has(r.id) && SLOT_RULES[slot].some((rule) => matches(r, rule)))
  // All of them, sorted by name within each group (the app shows a scrollable list).
  const byName = (a: MealieRecipe, b: MealieRecipe) => a.name.trim().localeCompare(b.name.trim())
  const options = [
    ...[...own].sort(byName).map((r) => ({ recipeId: r.id, name: r.name.trim(), photo: photoOf(r), kind: kindOf(r), fits: true })),
    ...[...others].sort(byName).map((r) => ({ recipeId: r.id, name: r.name.trim(), photo: photoOf(r), kind: kindOf(r), fits: false })),
  ]
  return { options }
}

// ---------- Plans: which days were planned together ----------
// Mealie has no idea of a "plan", only meals per day. So when a plan is saved, the app adds one small note
// on its first day: title "Plan · Tue 8 – Mon 14 Dec", text "plan: 2026-12-08..2026-12-14".
// The app reads these to show one plan per screen, and never shows them as meals.

const PLAN_MARK = /^plan:\s*(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/
export const isPlanMarker = (e: { recipeId?: string | null; text?: string | null }) => !e.recipeId && PLAN_MARK.test((e.text ?? '').trim())
const markerRange = (e: MealiePlanEntry) => {
  const m = PLAN_MARK.exec((e.text ?? '').trim())!
  return { id: e.id, start: m[1], end: m[2] }
}
const addMarker = (start: string, end: string) =>
  mealieSend('POST', '/households/mealplans', {
    date: start,
    entryType: 'snack',
    title: `Plan · ${rangeLabel(parseDate(start), parseDate(end))}`,
    text: `plan: ${start}..${end}`,
  })

/** Saved plans that touch the given days, oldest first. */
export async function getPlans(fromParam: unknown, toParam: unknown) {
  const from = checkDate(fromParam, 'from')
  const to = checkDate(toParam, 'to')
  const entries = await planEntries(addDays(from, -42), to)
  const plans = entries
    .filter(isPlanMarker)
    .map(markerRange)
    .filter((p) => p.end >= fmt(from) && p.start <= fmt(to))
    .sort((a, b) => a.start.localeCompare(b.start))
    .map(({ start, end }) => ({ start, end }))
  return { plans }
}

// ---------- Plan week: save ----------

const create = (body: Record<string, unknown>) => mealieSend('POST', '/households/mealplans', { title: '', text: '', ...body })
const remove = (id: number) => mealieSend('DELETE', `/households/mealplans/${id}`)

export async function savePlan(body: unknown) {
  const b = body as { start?: unknown; end?: unknown; days?: PlanDay[] }
  const start = fmt(checkDate(b.start, 'start'))
  const end = fmt(checkDate(b.end, 'end'))
  if (!Array.isArray(b.days)) throw new HttpError(400, 'days missing')
  const { items } = await allRecipes()
  const ids = new Set(items.map((r) => r.id))
  for (const d of b.days) {
    if (typeof d.date !== 'string' || d.date < start || d.date > end) throw new HttpError(400, `Day ${d.date} is outside the plan`)
    for (const m of d.meals ?? []) {
      if (!isSlot(m.slot)) throw new HttpError(400, 'Unknown meal slot')
      if (m.recipeId && !ids.has(m.recipeId)) throw new HttpError(400, `Unknown recipe ${m.recipeId}`)
      if (m.side && !ids.has(m.side.recipeId)) throw new HttpError(400, `Unknown side ${m.side.recipeId}`)
      if (!m.recipeId && !m.leftoverOf) throw new HttpError(400, 'A meal needs a recipe or leftovers')
    }
  }

  // Plans saved earlier that overlap this one get shortened, so plans never overlap.
  const markers = (await planEntries(addDays(parseDate(start), -42), parseDate(end))).filter(isPlanMarker).map(markerRange)
  const dayAfter = fmt(addDays(parseDate(end), 1))
  const dayBefore = fmt(addDays(parseDate(start), -1))
  const keep: { start: string; end: string }[] = []
  for (const m of markers) {
    if (m.end < start || m.start > end) continue
    if (m.start < start) {
      await remove(m.id)
      keep.push({ start: m.start, end: dayBefore })
    }
    if (m.end > end) keep.push({ start: dayAfter, end: m.end })
  }

  // Replan = replace everything already planned on these days (including old plan notes there).
  const existing = await planEntries(parseDate(start), parseDate(end))
  for (const e of existing) await remove(e.id)
  for (const k of keep) await addMarker(k.start, k.end)
  await addMarker(start, end)
  let created = 0
  for (const d of b.days) {
    for (const m of d.meals ?? []) {
      if (m.recipeId) await create({ date: d.date, entryType: m.slot, recipeId: m.recipeId })
      else await create({ date: d.date, entryType: m.slot, title: `Leftovers: ${m.leftoverOf}` })
      created++
      if (m.side) {
        await create({ date: d.date, entryType: 'side', recipeId: m.side.recipeId, text: `for: ${m.slot}` })
        created++
      }
    }
  }
  return { ok: true, removed: existing.length, created }
}

// ---------- Swap, clear, side ----------

async function around(date: Date) {
  return planEntries(addDays(date, -14), addDays(date, 14))
}

/** Following days that are leftovers of the same dish (the rest of a run after its cook day). */
function leftoverDaysAfter(entries: MealiePlanEntry[], date: Date, slot: Slot, dish: string) {
  const out: MealiePlanEntry[] = []
  for (let i = 1; i <= 7; i++) {
    const e = entries.find((x) => isMain(x, fmt(addDays(date, i)), slot))
    if (!e || !isLeftoverNote(e) || norm(dishOf(e) ?? '') !== norm(dish)) break
    out.push(e)
  }
  return out
}

async function setSide(entries: MealiePlanEntry[], date: string, slot: Slot, side?: MealieRecipe) {
  for (const s of sidesOf(entries, date, slot)) await remove(s.id)
  if (side) await create({ date, entryType: 'side', recipeId: side.id, text: `for: ${slot}` })
}
function sideFor(items: MealieRecipe[], slot: Slot, r: MealieRecipe) {
  const tag = SIDE_TAG[slot]
  if (!tag || !lowCarb(r)) return undefined
  return randomOf(items.filter((x) => matches(x, { cat: 'Side', all: [tag] })))
}

export async function swapOptions(dateParam: unknown, slotParam: unknown) {
  const date = checkDate(dateParam, 'date')
  if (!isSlot(slotParam)) throw new HttpError(400, 'slot must be breakfast, lunch or dinner')
  const slot = slotParam
  const { items } = await allRecipes()
  const entries = await around(date)
  const e = entries.find((x) => isMain(x, fmt(date), slot))
  const dish = dishOf(e)
  // First the dishes that fit this slot's rule, then the other rules of the same meal
  // (e.g. for a lunch: Quick lunches and Batch cook lunches, which may be in the freezer).
  const notCurrent = (r: MealieRecipe) => !dish || norm(r.name) !== norm(dish)
  const own = items.filter((r) => matches(r, ruleFor(date, slot)) && notCurrent(r))
  const ownIds = new Set(own.map((r) => r.id))
  const others = items.filter((r) => !ownIds.has(r.id) && notCurrent(r) && SLOT_RULES[slot].some((rule) => matches(r, rule)))
  // Sorted by name, so a long list is easy to scan.
  const order = (list: MealieRecipe[]) => [...list].sort((a, b) => a.name.trim().localeCompare(b.name.trim()))
  // All dishes that fit (the app shows them in a scrollable list): this meal's rule first, then the other kinds.
  const options = [
    ...order(own).map((r) => ({ recipeId: r.id, name: r.name.trim(), photo: photoOf(r), kind: kindOf(r), fits: true })),
    ...order(others).map((r) => ({ recipeId: r.id, name: r.name.trim(), photo: photoOf(r), kind: kindOf(r), fits: false })),
  ]
  // If this is the cook day of a multi-day dish, the app asks: swap all days, or this day only.
  const following = e?.recipeId && dish ? leftoverDaysAfter(entries, date, slot, dish).length : 0
  return { options, current: dish ?? null, cookDayOf: following ? following + 1 : 0 }
}

export async function applySwap(body: unknown) {
  const b = body as { date?: unknown; slot?: unknown; recipeId?: unknown; scope?: unknown }
  const date = checkDate(b.date, 'date')
  if (!isSlot(b.slot)) throw new HttpError(400, 'slot must be breakfast, lunch or dinner')
  const slot = b.slot
  const { items } = await allRecipes()
  const r = items.find((x) => x.id === b.recipeId)
  if (!r) throw new HttpError(400, 'Unknown recipe')
  const key = fmt(date)
  const entries = await around(date)
  const e = entries.find((x) => isMain(x, key, slot))
  const dish = dishOf(e)
  const following = e?.recipeId && dish ? leftoverDaysAfter(entries, date, slot, dish) : []
  const side = sideFor(items, slot, r)

  if (b.scope === 'run' && following.length) {
    // Swap the whole dish: the cook day gets the new recipe, the leftover days follow it.
    if (e) await remove(e.id)
    await create({ date: key, entryType: slot, recipeId: r.id })
    await setSide(entries, key, slot, side)
    for (const f of following) {
      await remove(f.id)
      await create({ date: f.date, entryType: slot, title: `Leftovers: ${r.name.trim()}` })
      await setSide(entries, f.date, slot, side)
    }
  } else {
    // This day only. If it was the cook day, the next day becomes the cook day of the old dish.
    if (following.length && e?.recipeId) {
      await remove(following[0].id)
      await create({ date: following[0].date, entryType: slot, recipeId: e.recipeId })
    }
    if (e) await remove(e.id)
    await create({ date: key, entryType: slot, recipeId: r.id })
    await setSide(entries, key, slot, side)
  }
  return { ok: true }
}

export async function clearSlot(body: unknown) {
  const b = body as { date?: unknown; slot?: unknown }
  const date = checkDate(b.date, 'date')
  if (!isSlot(b.slot)) throw new HttpError(400, 'slot must be breakfast, lunch or dinner')
  const slot = b.slot
  const key = fmt(date)
  const entries = await around(date)
  const e = entries.find((x) => isMain(x, key, slot))
  if (!e) return { ok: true }
  const dish = dishOf(e)
  const following = e.recipeId && dish ? leftoverDaysAfter(entries, date, slot, dish) : []
  if (following.length) {
    // Clearing a cook day: the dish is now cooked on the next day.
    await remove(following[0].id)
    await create({ date: following[0].date, entryType: slot, recipeId: e.recipeId })
  }
  await remove(e.id)
  for (const s of sidesOf(entries, key, slot)) await remove(s.id)
  return { ok: true }
}

export async function sideOptions(slotParam: unknown) {
  if (!isSlot(slotParam)) throw new HttpError(400, 'slot must be breakfast, lunch or dinner')
  const tag = SIDE_TAG[slotParam]
  const { items } = await allRecipes()
  const list = tag ? items.filter((x) => matches(x, { cat: 'Side', all: [tag] })) : []
  return { options: list.map((r) => ({ recipeId: r.id, name: r.name.trim(), photo: photoOf(r) })) }
}

/** Change the side of a dish on every day it is eaten (the cook day and its leftover days). */
export async function changeSide(body: unknown) {
  const b = body as { date?: unknown; slot?: unknown; recipeId?: unknown }
  const date = checkDate(b.date, 'date')
  if (!isSlot(b.slot)) throw new HttpError(400, 'slot must be breakfast, lunch or dinner')
  const slot = b.slot
  const { items } = await allRecipes()
  const side = items.find((x) => x.id === b.recipeId && named(x.recipeCategory, 'Side'))
  if (!side) throw new HttpError(400, 'Unknown side')
  const entries = await around(date)
  const dish = dishOf(entries.find((x) => isMain(x, fmt(date), slot)))
  // Walk back to the cook day, then forward over the leftover days.
  let first = date
  while (dish) {
    const prev = addDays(first, -1)
    const cur = entries.find((x) => isMain(x, fmt(first), slot))
    const before = entries.find((x) => isMain(x, fmt(prev), slot))
    if (!isLeftoverNote(cur) || norm(dishOf(before) ?? '') !== norm(dish)) break
    first = prev
  }
  const days = [fmt(first), ...(dish ? leftoverDaysAfter(entries, first, slot, dish).map((e) => e.date) : [])]
  for (const d of days) await setSide(entries, d, slot, side)
  return { ok: true, days }
}

// ---------- HTTP ----------

export async function readJson(req: import('node:http').IncomingMessage) {
  const chunks: Buffer[] = []
  for await (const c of req) chunks.push(c as Buffer)
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.length > 200_000) throw new HttpError(413, 'Request too large')
  try {
    return text ? JSON.parse(text) : {}
  } catch {
    throw new HttpError(400, 'Body must be JSON')
  }
}

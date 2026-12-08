import { createContext, useContext, useState, type ReactNode } from 'react'
import { ArrowRightLeft, ChevronDown, Ellipsis, Plus, ShoppingCart, X } from 'lucide-react'

import { dayMonth, FULL_DAYS, mondayOf, addDays, shortDay, weekday, type WeekDay, type WeekMeal } from '@/api'
import { useMealActions } from '@/components/actions'
import { Photo } from '@/components/meal-card'
import type { PlanRange } from '@/components/planner'
import { Button } from '@/components/ui/button'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { cn } from '@/lib/utils'

// Three phone layouts to try side by side (canvas v11). Switch with the view selector in the header.
//   days    = v11 phone 1: days stacked, a "Cook · N days" tag on the day a repeated dish gets cooked
//   map     = v15: week map, one block per dish across its days (replaced the lunch-and-dinner columns view)
//   dishes  = v11 phone 3: one card per dish run, with the days it covers

export type PhoneView = 'days' | 'map' | 'map5' | 'dishes'
type Excluded = { has: (id: number) => boolean; toggle: (id: number) => void }
type Props = { days: WeekDay[]; now: string; range: Pick<PlanRange, 'has'>; excluded: Excluded }

/**
 * Plan week draft (Dima, 8 Dec 2026): the Week map and the dish cards can also show the unsaved plan.
 * Then the "⋯" on a dish offers another dish for the draft (from the planner), the side only shows,
 * and nothing on the card changes Mealie.
 */
export type Draft = { menu: (date: string, slot: string, name: string) => ReactNode }
export const DraftContext = createContext<Draft | null>(null)

const SLOTS = ['Breakfast', 'Lunch', 'Dinner'] as const
type Slot = (typeof SLOTS)[number]
const slotOf = (m: WeekMeal): Slot => (SLOTS.includes(m.slot as Slot) ? (m.slot as Slot) : 'Dinner')
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

// One stripe colour per repeated dish; they differ in lightness too, not only in hue.
const STRIPES = ['#0EA5E9', '#7C3AED', '#10B981', '#BE123C', '#D97706', '#64748B']

/** A dish eaten on consecutive days in the same slot (the cook day plus its leftovers). */
type Run = {
  key: string
  slot: Slot
  name: string
  photo?: string
  side?: string
  dates: string[]
  meals: WeekMeal[]
  cook?: WeekMeal // the first recipe entry, if it is cooked inside the loaded days
  cooks: WeekMeal[] // every recipe entry in the run (the same dish can be saved as a recipe on several days)
  stripe?: string
}

function findRuns(days: WeekDay[]) {
  const runs: Run[] = []
  const byEntry = new Map<number, Run>()
  let colour = 0
  for (const slot of SLOTS) {
    let open: Run | undefined
    let prevDate = ''
    for (const day of days) {
      const meal = day.meals.find((m) => slotOf(m) === slot)
      // The same dish on the next day joins the run, whether it is saved as "Leftovers: …" or as the recipe again.
      const continues = meal && open && same(open.name, meal.name) && addDays(prevDate, 1) === day.date
      if (meal && open && continues) {
        open.dates.push(day.date)
        open.meals.push(meal)
        if (meal.isRecipe) {
          open.cooks.push(meal)
          open.cook ??= meal
        }
        open.side ??= meal.side
      } else if (meal) {
        open = {
          key: `${slot}-${meal.entryId}`,
          slot,
          name: meal.name,
          photo: meal.photo,
          side: meal.side,
          dates: [day.date],
          meals: [meal],
          cook: meal.isRecipe ? meal : undefined,
          cooks: meal.isRecipe ? [meal] : [],
        }
        runs.push(open)
      } else open = undefined
      prevDate = day.date
    }
  }
  for (const r of runs) {
    if (r.dates.length > 1) r.stripe = STRIPES[colour++ % STRIPES.length]
    for (const m of r.meals) byEntry.set(m.entryId, r)
  }
  return { runs, byEntry }
}

/** "⋯" menu on a card: shopping list on/off (only where the dish gets cooked) and swap. */
function MealMenu({
  name,
  date,
  slot,
  cook,
  cooks,
  excluded,
  className,
}: {
  name: string
  date: string
  slot: string
  cook?: WeekMeal
  cooks?: WeekMeal[] // a joined dish saved as a recipe on several days: the shopping toggle covers all of them
  excluded: Excluded
  className?: string
}) {
  const actions = useMealActions()
  const entries = cooks?.length ? cooks : cook ? [cook] : []
  const onList = entries.length > 0 && entries.every((c) => !excluded.has(c.entryId))
  const toggle = () =>
    entries.forEach((c) => {
      if (onList !== excluded.has(c.entryId)) excluded.toggle(c.entryId)
    })
  return (
    <Menu>
      <MenuTrigger
        render={<Button variant="ghost" className={cn('size-10 shrink-0 p-0 text-muted-foreground', className)} />}
        aria-label={`More for ${name}`}
      >
        <Ellipsis className="size-[18px]" />
      </MenuTrigger>
      <MenuContent>
        {entries.length > 0 && (
          <MenuItem onClick={toggle}>
            <ShoppingCart />
            {onList ? 'Remove from shopping list' : 'Add to shopping list'}
          </MenuItem>
        )}
        <MenuItem onClick={() => actions.swap(date, slot, name)}>
          <ArrowRightLeft />
          Swap dish
        </MenuItem>
      </MenuContent>
    </Menu>
  )
}

/** The side as a chip; tapping it will let you change the side (step 2). */
function SideChip({ side, onClick }: { side: string; onClick?: () => void }) {
  // In the Plan week draft the side only shows (no arrow, nothing to tap)
  if (!onClick)
    return (
      <span className="flex h-6 max-w-full min-w-0 items-center rounded-full border px-2 text-xs text-muted-foreground">
        <span className="truncate">{side}</span>
      </span>
    )
  return (
    <Button
      onClick={onClick}
      variant="outline"
      size="xs"
      className={cn(
        // Full width of the side name; only truncates when it really doesn't fit
        '-ml-0.5 w-fit max-w-full min-w-0 shrink rounded-full bg-transparent font-normal text-muted-foreground',
      )}
      aria-label={`Change side, now ${side}`}
    >
      <span className="truncate">{side}</span>
      <ChevronDown data-icon="inline-end" />
    </Button>
  )
}

/**
 * Side chip "A+" (canvas v19): white fill so it stays crisp on tinted batch and freezer cards, 12px text,
 * and an invisible padding around it so the tap area is about 44px tall while the chip looks 22px.
 */
function SideChipPlus({ side, onClick, className }: { side: string; onClick?: () => void; className?: string }) {
  // In the Plan week draft the side only shows (no arrow, nothing to tap)
  if (!onClick)
    return (
      <span className={cn('flex h-[22px] max-w-full min-w-0 items-center self-start rounded-full border bg-card px-2 text-xs text-foreground/70', className)}>
        <span className="truncate">{side}</span>
      </span>
    )
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Change side, now ${side}`}
      className={cn('-mx-1.5 -my-[11px] flex max-w-[calc(100%+12px)] min-w-0 self-start px-1.5 py-[11px]', className)}
    >
      <span className="flex h-[22px] max-w-full min-w-0 items-center gap-[3px] rounded-full border bg-card px-2 text-xs text-foreground/70">
        <span className="truncate">{side}</span>
        <ChevronDown className="size-[11px] shrink-0" />
      </span>
    </button>
  )
}

function DayHeader({ day, now, inPlan }: { day: WeekDay; now: string; inPlan: boolean }) {
  const isToday = day.date === now
  return (
    <div className="flex min-h-6 items-center gap-1.5 px-1">
      {inPlan && <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary" />}
      <h2 className={cn('text-sm font-medium', isToday && 'text-primary')}>{FULL_DAYS[weekday(day.date)]}</h2>
      <span className="text-xs text-muted-foreground">{dayMonth(day.date)}</span>
      {isToday && <span className="ml-1 text-xs text-primary/75">Today</span>}
    </div>
  )
}

function Empty({ inPlan, className }: { inPlan: boolean; className?: string }) {
  return (
    <p
      className={cn(
        'flex items-center justify-center rounded-xl border border-dashed text-center text-xs text-muted-foreground',
        inPlan && 'border-primary/50',
        className,
      )}
    >
      {inPlan ? 'Empty. Plan week fills it' : 'Not planned'}
    </p>
  )
}

// ---------- View 1: days stacked, cook tag ----------

function DaysView({ days, now, range, excluded }: Props) {
  const actions = useMealActions()
  return (
    <div className="flex flex-col gap-[26px]">
      {days.map((day) => (
        <section
          key={day.date}
          id={`m-day-${day.date}`}
          aria-current={day.date === now ? 'date' : undefined}
          className={cn('flex scroll-mt-28 flex-col gap-3', day.date < now && 'opacity-55')}
        >
          <DayHeader day={day} now={now} inPlan={range.has(day.date)} />
          {day.meals.map((meal) => {
            return (
              <div key={meal.entryId} className="flex h-[76px] items-center gap-3 rounded-xl border bg-card pr-2 pl-2.5 shadow-xs">
                <Photo src={meal.photo} role={meal.role} badge="lg" className="size-14 rounded-[10px]" />
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                  <span className="max-w-full truncate text-sm font-medium">{meal.name}</span>
                  {meal.side && (
                    <div className="flex w-full min-w-0 items-center gap-2">
                      {meal.side && <SideChip side={meal.side} onClick={() => actions.side(day.date, meal.slot, meal.name, meal.side)} />}
                    </div>
                  )}
                </div>
                <MealMenu name={meal.name} date={day.date} slot={meal.slot} cook={meal.isRecipe ? meal : undefined} excluded={excluded} />
              </div>
            )
          })}
          {!day.meals.length && <Empty inPlan={range.has(day.date)} className="px-3 py-5 text-[13px]" />}
        </section>
      ))}
    </div>
  )
}

// ---------- View 2: week map (canvas v15) ----------
// Days down the side, Lunch and Dinner columns. A dish eaten on several days is one tall block;
// a one-day dish is a small block. Side as a chip (tap to change), swap button on every dish.
// Breakfasts are listed under the calendar.

type MapBlock = { key: string; run: Run; slot: 'Lunch' | 'Dinner'; row: number; span: number; first: string }

function MapBlockCard({ b, now, excluded }: { b: MapBlock; now: string; excluded: Excluded }) {
  const actions = useMealActions()
  const draft = useContext(DraftContext)
  const r = b.run
  const multi = b.span > 1
  const past = b.run.dates[b.run.dates.length - 1] < now
  const tint =
    r.cook?.role === 'batch'
      ? 'border-orange-600/35 bg-orange-600/[0.07]'
      : r.cook?.role === 'freezer'
        ? 'border-sky-600/35 bg-sky-600/[0.07]'
        : 'bg-card'
  // Canvas v19 "A+": every dish has the same 42px photo with the name under it, then the side chip
  return (
    <div
      className={cn('relative flex min-w-0 flex-col gap-[5px] overflow-hidden rounded-xl border p-2', tint, past && 'opacity-50')}
      style={{ gridRow: `${b.row} / span ${b.span}`, gridColumn: b.slot === 'Lunch' ? 2 : 3 }}
    >
      {/* flex, not block: a block wrapper adds a line box under the badge photo and pushes the name out of short cards */}
      <div className="flex shrink-0 self-start">
        <Photo src={r.photo} role={r.cook?.role} badge="sm" className="size-[42px] rounded-[9px]" />
      </div>
      {/* One text style for all dish names, so the map is easy to scan */}
      <span className={cn('shrink-0 text-[13px] leading-tight font-medium', multi ? 'line-clamp-3' : r.side ? 'line-clamp-1' : 'line-clamp-2')}>{r.name}</span>
      {r.side && <SideChipPlus side={r.side} onClick={draft ? undefined : () => actions.side(b.first, r.slot, r.name, r.side)} />}
      {/* "⋯": shopping list on/off (where the dish gets cooked) and swap; in the draft: another dish */}
      {draft ? (
        <div className="absolute top-0.5 right-0.5">{draft.menu(b.first, r.slot, r.name)}</div>
      ) : (
        <MealMenu
          name={r.name}
          date={b.first}
          slot={r.slot}
          cook={r.cook}
          cooks={r.cooks}
          excluded={excluded}
          className="absolute top-0.5 right-0.5 size-8 [&_svg]:size-4"
        />
      )}
    </div>
  )
}

function WeekMapView({ days, now, range, excluded }: Props) {
  const draft = useContext(DraftContext)
  const { runs } = findRuns(days)
  // One map per Monday-to-Sunday week
  // One grid for the whole plan on screen (it can start on any day)
  const weeks: WeekDay[][] = days.length ? [days] : []
  const breakfasts = days.flatMap((d) => d.meals.filter((m) => slotOf(m) === 'Breakfast').map((m) => ({ day: d, meal: m })))
  return (
    <div className="flex flex-col gap-7">
      {weeks.map((w) => {
        const rowOf = new Map(w.map((d, i) => [d.date, i + 2]))
        // A run is cut where the week ends, so each week's map stands on its own.
        const blocks: MapBlock[] = runs.flatMap((r) => {
          if (r.slot === 'Breakfast') return []
          const inWeek = r.dates.filter((d) => rowOf.has(d))
          if (!inWeek.length) return []
          return [{ key: `${r.key}-${inWeek[0]}`, run: r, slot: r.slot, row: rowOf.get(inWeek[0])!, span: inWeek.length, first: inWeek[0] }]
        })
        const taken = new Set(blocks.flatMap((b) => Array.from({ length: b.span }, (_, i) => `${b.slot}-${b.row + i}`)))
        return (
          <section key={w[0].date} className="flex flex-col gap-2">
            <div
              className="grid gap-1.5"
              style={{ gridTemplateColumns: '38px minmax(0, 1fr) minmax(0, 1fr)', gridTemplateRows: `20px repeat(${w.length}, 108px)` }}
            >
              <span />
              <span className="pl-0.5 text-xs font-medium text-muted-foreground">Lunch</span>
              <span className="pl-0.5 text-xs font-medium text-muted-foreground">Dinner</span>
              {w.map((d, i) => (
                <span
                  key={d.date}
                  id={`m-day-${d.date}`}
                  className={cn('flex items-start gap-1 pt-2 text-[13px] font-semibold', d.date === now && 'text-primary', d.date < now && 'opacity-50')}
                  style={{ gridRow: i + 2, gridColumn: 1 }}
                >
                  {range.has(d.date) && <span aria-hidden="true" className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary" />}
                  {shortDay(d.date)}
                </span>
              ))}
              {blocks.map((b) => (
                <MapBlockCard key={b.key} b={b} now={now} excluded={excluded} />
              ))}
              {/* Empty lunch or dinner: a faint dashed cell, so gaps are easy to spot */}
              {w.flatMap((d, i) =>
                (['Lunch', 'Dinner'] as const)
                  .filter((slot) => !taken.has(`${slot}-${i + 2}`))
                  .map((slot) => (
                    <div
                      key={`${d.date}-${slot}`}
                      className={cn('rounded-xl border border-dashed', range.has(d.date) && 'border-primary/40')}
                      style={{ gridRow: i + 2, gridColumn: slot === 'Lunch' ? 2 : 3 }}
                    />
                  )),
              )}
            </div>
          </section>
        )
      })}
      {breakfasts.length > 0 && (
        <section className="flex flex-col gap-1 px-1">
          <h2 className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Breakfast</h2>
          {breakfasts.map(({ day, meal }) => (
            <div key={meal.entryId} className={cn('flex min-h-12 items-center gap-3', day.date < now && 'opacity-50')}>
              <span className={cn('w-9 text-[13px] font-semibold', day.date === now && 'text-primary')}>
                {shortDay(day.date)}
              </span>
              <Photo src={meal.photo} className="size-[38px] rounded-[9px]" />
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{meal.name}</span>
              {draft ? (
                draft.menu(day.date, meal.slot, meal.name)
              ) : (
                <MealMenu name={meal.name} date={day.date} slot={meal.slot} cook={meal.isRecipe ? meal : undefined} excluded={excluded} />
              )}
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

// ---------- View 4: week map v5 (canvas v17), cards from canvas v16 "Option 1" ----------
// Every block shows the same wide photo across its top (88px tall, also for one-day dishes: Dima, 8 Dec 2026),
// then the name across the full width and the side chip (A+, canvas v19). The "⋯" sits bottom right,
// off the photo. Rows are 154px so a one-day block fits photo, name (13px) and chip. Also: an orange line across today, "+ Plan" in empty slots and short side names.
// No dashed day lines inside long blocks: under the tall photo they would cut through the name.

const ROW_V5 = 154
const GAP_V5 = 6
const shortSide = (s: string) => s.replace(/\s*\(.*\)\s*$/, '')

function V5Block({ b, excluded }: { b: MapBlock; excluded: Excluded }) {
  const actions = useMealActions()
  const r = b.run
  const multi = b.span > 1
  const role = r.cook?.role
  return (
    <div
      className={cn(
        'relative flex min-w-0 flex-col gap-[5px] overflow-hidden rounded-xl border p-2',
        role === 'batch' ? 'border-orange-600/30 bg-orange-600/[0.06]' : role === 'freezer' ? 'border-sky-600/30 bg-sky-600/[0.06]' : 'bg-card',
      )}
      style={{ gridRow: `${b.row} / span ${b.span}`, gridColumn: b.slot === 'Lunch' ? 2 : 3 }}
    >
      <Photo src={r.photo} role={role} wide className="h-[88px] w-full rounded-lg" />
      {/* Full width for the name; without a side chip under it, keep clear of the "⋯" in the corner */}
      <span className={cn('text-[13px] leading-tight font-medium', multi ? 'line-clamp-2' : 'line-clamp-1', !r.side && 'pr-7')}>{r.name}</span>
      {r.side && (
        <SideChipPlus
          side={shortSide(r.side)}
          onClick={() => actions.side(b.first, r.slot, r.name, r.side)}
          className="max-w-[calc(100%-22px)]"
        />
      )}
      <MealMenu
        name={r.name}
        date={b.first}
        slot={r.slot}
        cook={r.cook}
        cooks={r.cooks}
        excluded={excluded}
        className="absolute right-0 bottom-0 size-10 [&_svg]:size-4"
      />
    </div>
  )
}

function WeekMapV5View({ days, now, excluded }: Props) {
  const actions = useMealActions()
  const { runs } = findRuns(days)
  // One grid for the whole plan on screen (it can start on any day)
  const weeks: WeekDay[][] = days.length ? [days] : []
  const breakfasts = days.flatMap((d) => d.meals.filter((m) => slotOf(m) === 'Breakfast').map((m) => ({ day: d, meal: m })))
  return (
    <div className="flex flex-col gap-7">
      {weeks.map((w) => {
        const rowOf = new Map(w.map((d, i) => [d.date, i + 2]))
        const blocks: MapBlock[] = runs.flatMap((r) => {
          if (r.slot === 'Breakfast') return []
          const inWeek = r.dates.filter((d) => rowOf.has(d))
          if (!inWeek.length) return []
          return [{ key: `${r.key}-${inWeek[0]}`, run: r, slot: r.slot, row: rowOf.get(inWeek[0])!, span: inWeek.length, first: inWeek[0] }]
        })
        const taken = new Set(blocks.flatMap((b) => Array.from({ length: b.span }, (_, i) => `${b.slot}-${b.row + i}`)))
        return (
          <div
            key={w[0].date}
            className="grid gap-x-1.5"
            style={{
              gridTemplateColumns: '38px minmax(0, 1fr) minmax(0, 1fr)',
              gridTemplateRows: `22px repeat(${w.length}, ${ROW_V5}px)`,
              rowGap: GAP_V5,
            }}
          >
            <span />
            <span className="pl-0.5 text-xs font-medium text-muted-foreground">Lunch</span>
            <span className="pl-0.5 text-xs font-medium text-muted-foreground">Dinner</span>
            {w.map((d, i) =>
              d.date === now ? (
                <div
                  key={`line-${d.date}`}
                  aria-hidden="true"
                  className="pointer-events-none z-10 -mt-1 self-start border-t-2 border-primary"
                  style={{ gridRow: i + 2, gridColumn: '1 / 4' }}
                />
              ) : null,
            )}
            {w.map((d, i) => (
              <div key={d.date} id={`m-day-${d.date}`} className="flex flex-col gap-0.5 pt-1.5" style={{ gridRow: i + 2, gridColumn: 1 }}>
                <span className={cn('text-[13px] font-semibold', d.date === now && 'text-primary')}>{shortDay(d.date)}</span>
                {d.date === now && <span className="text-[10px] font-semibold text-primary">Today</span>}
              </div>
            ))}
            {/* Empty lunch or dinner: "+ Plan" opens the dish list for just that meal */}
            {w.flatMap((d, i) =>
              (['Lunch', 'Dinner'] as const)
                .filter((slot) => !taken.has(`${slot}-${i + 2}`))
                .map((slot) => (
                  <button
                    key={`${d.date}-${slot}`}
                    type="button"
                    onClick={() => actions.swap(d.date, slot, '')}
                    aria-label={`Plan ${slot.toLowerCase()} on ${FULL_DAYS[weekday(d.date)]}`}
                    className="flex flex-col items-center justify-center gap-0.5 rounded-xl border border-dashed text-muted-foreground/70 hover:bg-muted/50"
                    style={{ gridRow: i + 2, gridColumn: slot === 'Lunch' ? 2 : 3 }}
                  >
                    <Plus className="size-[18px]" />
                    <span className="text-[11px]">Plan</span>
                  </button>
                )),
            )}
            {blocks.map((b) => (
              <V5Block key={b.key} b={b} excluded={excluded} />
            ))}
          </div>
        )
      })}
      {breakfasts.length > 0 && (
        <section className="flex flex-col gap-1 px-1">
          <h2 className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Breakfast</h2>
          {breakfasts.map(({ day, meal }) => (
            <div key={meal.entryId} className="flex min-h-12 items-center gap-3">
              <span className={cn('w-9 text-[13px] font-semibold', day.date === now && 'text-primary')}>
                {shortDay(day.date)}
              </span>
              <Photo src={meal.photo} className="size-[38px] rounded-[9px]" />
              <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{meal.name}</span>
              <MealMenu name={meal.name} date={day.date} slot={meal.slot} cook={meal.isRecipe ? meal : undefined} excluded={excluded} />
            </div>
          ))}
        </section>
      )}
    </div>
  )
}

// ---------- View 3: one card per dish run ----------

const LETTERS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

function RunCard({ run, now, excluded }: { run: Run; now: string; excluded: Excluded }) {
  const actions = useMealActions()
  const draft = useContext(DraftContext)
  const [day, setDay] = useState<string | null>(null)
  const week = mondayOf(run.dates[0])
  const past = run.dates[run.dates.length - 1] < now
  return (
    <div className={cn('flex flex-col gap-3 rounded-[14px] border bg-card py-3.5 pr-2 pl-3.5 shadow-xs', past && 'opacity-55')}>
      <div className="flex items-center gap-3.5">
        <Photo src={run.photo} role={run.cook?.role} badge="lg" className="size-14 rounded-[10px]" />
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
          <span className="max-w-full truncate text-[15px] font-medium">{run.name}</span>
          {!run.cook && <span className="text-[13px] text-muted-foreground">Leftovers from earlier</span>}
          {run.side && <SideChip side={run.side} onClick={draft ? undefined : () => actions.side(run.dates[0], run.slot, run.name, run.side)} />}
        </div>
        {draft ? (
          <div className="self-start">{draft.menu(run.dates[0], run.slot, run.name)}</div>
        ) : (
          <MealMenu name={run.name} date={run.dates[0]} slot={run.slot} cook={run.cook} cooks={run.cooks} excluded={excluded} className="self-start" />
        )}
      </div>
      <div className="grid grid-cols-7 gap-1" aria-label={`Eaten on ${run.dates.map((d) => FULL_DAYS[weekday(d)]).join(', ')}`}>
        {LETTERS.map((letter, i) => {
          const date = addDays(week, i)
          const on = run.dates.includes(date)
          const picked = day === date
          return (
            <button
              key={date}
              type="button"
              // In the Plan week draft the day squares only show the days (no single-day actions yet)
              disabled={!on || !!draft}
              aria-pressed={picked}
              aria-label={on ? `${FULL_DAYS[weekday(date)]}: change only this day` : `${FULL_DAYS[weekday(date)]}: not this dish`}
              onClick={() => setDay(picked ? null : date)}
              className={cn(
                'flex h-9 items-center justify-center rounded-lg text-[11px] outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                // Every day of the dish in the same light orange, cook day included (Dima, 8 Dec 2026)
                on ? 'bg-primary/16 font-semibold text-orange-800' : 'bg-muted text-muted-foreground/70',
                on && !draft ? 'cursor-pointer' : 'cursor-default',
                picked ? 'ring-2 ring-foreground ring-inset' : date === now && 'ring-[1.5px] ring-primary ring-inset',
              )}
            >
              {letter}
            </button>
          )
        })}
      </div>
      {/* Tapping one day of the run acts on that day only */}
      {day && (
        <div className="flex flex-col gap-0.5 rounded-xl bg-muted p-2">
          <div className="flex items-center justify-between px-1.5 pb-1">
            <span className="text-xs font-medium text-muted-foreground">
              {FULL_DAYS[weekday(day)]} {dayMonth(day)} · {run.slot}
            </span>
            <Button variant="ghost" size="icon-sm" aria-label="Close" onClick={() => setDay(null)}>
              <X />
            </Button>
          </div>
          <Button variant="outline" className="h-11 justify-start gap-2.5 bg-background" onClick={() => actions.swap(day, run.slot, run.name, true)}>
            <ArrowRightLeft />
            Swap for this day only
          </Button>
          <Button variant="outline" className="h-11 justify-start gap-2.5 bg-background" onClick={() => actions.clear(day, run.slot, run.name)}>
            <X />
            Clear this day
          </Button>
        </div>
      )}
    </div>
  )
}

function DishesView({ days, now, excluded }: Props) {
  const draft = useContext(DraftContext)
  const [tab, setTab] = useState<Slot>('Dinner')
  const { runs } = findRuns(days)
  // Group the days by their Monday-to-Sunday week (earlier days may be hidden).
  // One grid for the whole plan on screen (it can start on any day)
  const weeks: WeekDay[][] = days.length ? [days] : []
  return (
    <div className="flex flex-col gap-5">
      {/* The meal tabs stay visible under the header while scrolling */}
      {/* Not sticky in the Plan week draft: there the page header is not above it */}
      <div className={cn(draft ? '' : 'sticky top-(--header-h) z-10 -mx-4 bg-background/95 px-4 py-2 backdrop-blur')}>
      <div role="tablist" aria-label="Meal" className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
        {(['Breakfast', 'Lunch', 'Dinner'] as const).map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={cn('h-9 rounded-[9px] text-sm', tab === t ? 'bg-background font-semibold shadow-xs' : 'font-medium text-muted-foreground')}
          >
            {t}
          </button>
        ))}
      </div>
      </div>
      {weeks.map((w) => {
        const list = runs.filter((r) => r.slot === tab && r.dates[0] >= w[0].date && r.dates[0] <= w[w.length - 1].date)
        return (
          <section key={w[0].date} className="flex flex-col gap-3">
            {list.map((r) => (
              <RunCard key={r.key} run={r} now={now} excluded={excluded} />
            ))}
            {!list.length && <Empty inPlan={false} className="px-3 py-5 text-[13px]" />}
          </section>
        )
      })}
    </div>
  )
}

export function PhoneViews({ view, ...props }: Props & { view: PhoneView }) {
  if (view === 'map') return <WeekMapView {...props} />
  if (view === 'map5') return <WeekMapV5View {...props} />
  if (view === 'dishes') return <DishesView {...props} />
  return <DaysView {...props} />
}

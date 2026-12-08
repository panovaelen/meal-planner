import { useState } from 'react'
import { ChevronLeft, ChevronRight, Ellipsis, RefreshCw, Shuffle } from 'lucide-react'

import {
  addDays,
  apiFetch,
  apiPost,
  dayMonth,
  dayNum,
  FULL_DAYS,
  mondayOf,
  rangeText,
  refreshData,
  useDays,
  weekday,
  type MealSlot,
  type PlanMeal,
  type PlanPreview,
  type RecipeOption,
  type WeekDay,
} from '@/api'
import { Photo } from '@/components/meal-card'
import { DraftContext, PhoneViews, type Draft } from '@/components/phone-views'
import { Button } from '@/components/ui/button'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { cn } from '@/lib/utils'

export const PLAN_LENGTH = 7
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)

/**
 * Which days "Plan week" fills. Default: the day after the last planned day (never before today), 7 days.
 * In the calendar, the first tap picks the first day and the second tap the last day.
 */
export function usePlanRange(days: WeekDay[], now: string) {
  const [picked, setPicked] = useState<{ start: string; end: string } | null>(null)
  const [next, setNext] = useState<'start' | 'end'>('start')
  const lastPlanned = [...days].reverse().find((d) => d.meals.length)?.date
  let defStart = lastPlanned ? addDays(lastPlanned, 1) : now
  if (defStart < now) defStart = now
  const start = picked?.start ?? defStart
  const end = picked?.end ?? addDays(defStart, PLAN_LENGTH - 1)
  return {
    start,
    end,
    count: daysBetween(start, end) + 1,
    has: (date: string) => date >= start && date <= end,
    pick: (date: string) => {
      if (date < now) return
      if (next === 'end' && date >= start) {
        setPicked({ start, end: date })
        setNext('start')
      } else {
        setPicked({ start: date, end: date })
        setNext('end')
      }
    },
    reset: () => {
      setPicked(null)
      setNext('start')
    },
  }
}
export type PlanRange = ReturnType<typeof usePlanRange>

/** Month calendar: the range as a soft band, today outlined, a dot on days that are already planned. */
function MonthCalendar({ range, now }: { range: PlanRange; now: string }) {
  // Opens on the current month, so this month can be replanned; the arrows go to the next months.
  const [month, setMonth] = useState(() => now.slice(0, 7)) // YYYY-MM
  const first = `${month}-01`
  const gridStart = mondayOf(first)
  const data = useDays(gridStart, 42)
  const planned = new Set((data.data?.days ?? []).filter((d) => d.meals.length).map((d) => d.date))
  const [y, m] = month.split('-').map(Number)
  const shift = (n: number) => {
    const d = new Date(Date.UTC(y, m - 1 + n, 1))
    setMonth(d.toISOString().slice(0, 7))
  }
  const rows = Math.ceil((daysBetween(gridStart, addDays(`${month}-01`, new Date(Date.UTC(y, m, 0)).getUTCDate() - 1)) + 1) / 7)
  const single = range.start === range.end
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <Button variant="ghost" size="icon" className="size-10" aria-label="Previous month" onClick={() => shift(-1)}>
          <ChevronLeft />
        </Button>
        <span className="text-sm font-semibold">
          {MONTHS[m - 1]} {y}
        </span>
        <Button variant="ghost" size="icon" className="size-10" aria-label="Next month" onClick={() => shift(1)}>
          <ChevronRight />
        </Button>
      </div>
      <div className="grid grid-cols-7 pb-0.5 text-center text-[11px] text-muted-foreground">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {Array.from({ length: rows * 7 }, (_, i) => {
          const date = addDays(gridStart, i)
          const col = i % 7
          const past = date < now
          const inRange = range.has(date)
          const edge = date === range.start || date === range.end
          const isPlanned = planned.has(date) && !past
          return (
            <div
              key={date}
              className={cn(
                'flex h-12 items-center justify-center',
                inRange && !single && 'bg-primary/16',
                inRange && !single && (date === range.start || col === 0) && 'rounded-l-full',
                inRange && !single && (date === range.end || col === 6) && 'rounded-r-full',
              )}
            >
              <button
                type="button"
                disabled={past}
                aria-pressed={inRange}
                aria-label={`${FULL_DAYS[weekday(date)]} ${dayMonth(date)}${isPlanned ? ', planned' : ''}${past ? ', past' : ''}`}
                onClick={() => range.pick(date)}
                className={cn(
                  'flex size-11 flex-col items-center justify-center gap-0.5 rounded-full text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
                  edge ? 'bg-primary font-semibold text-primary-foreground' : past ? 'text-muted-foreground/60' : 'cursor-pointer',
                  date === now && !edge && 'font-semibold ring-[1.5px] ring-primary ring-inset',
                  !date.startsWith(month) && 'opacity-45',
                )}
              >
                <span className="leading-none">{dayNum(date)}</span>
                <span
                  aria-hidden="true"
                  className={cn('size-1 rounded-full', isPlanned ? (edge ? 'bg-primary-foreground' : 'bg-muted-foreground') : 'bg-transparent')}
                />
              </button>
            </div>
          )
        })}
      </div>
      <div className="flex items-center gap-1.5 pt-1 text-xs text-muted-foreground">
        <span aria-hidden="true" className="size-1.5 rounded-full bg-muted-foreground" />
        Already planned
      </div>
      <PlannedWarning range={range} planned={planned} />
    </div>
  )
}

function PlannedWarning({ range, planned }: { range: PlanRange; planned: Set<string> }) {
  const n = Array.from({ length: range.count }, (_, i) => addDays(range.start, i)).filter((d) => planned.has(d)).length
  if (!n) return null
  return <p className="text-[13px] text-amber-700">Replaces meals on {n} already planned {n === 1 ? 'day' : 'days'}</p>
}

/**
 * The shuffle button on a preview row: "Surprise me" picks at random, or choose from a short list
 * (the dishes that fit this meal first, then the other kinds, e.g. Quick dinners from the freezer).
 */
function RowChooser({
  date,
  slot,
  avoid,
  label,
  disabled,
  spinning,
  onPick,
  more,
}: {
  date: string
  slot: string
  avoid: () => string
  label: string
  disabled: boolean
  spinning: boolean
  onPick: (recipeId?: string) => void
  more?: boolean // "⋯" button, as on the Week map and dish cards (instead of the shuffle button of a list row)
}) {
  const [options, setOptions] = useState<RecipeOption[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  return (
    <Menu
      onOpenChange={(open) => {
        if (!open) return
        setOptions(null)
        setError(null)
        apiFetch<{ options: RecipeOption[] }>(`/api/plan/options?date=${date}&slot=${slot}&avoid=${avoid()}`).then(
          (d) => setOptions(d.options),
          (e: Error) => setError(e.message),
        )
      }}
    >
      <MenuTrigger
        render={
          <Button
            variant="ghost"
            className={cn('shrink-0 p-0 text-muted-foreground', more ? 'size-8 [&_svg]:size-4' : '-my-1 size-10')}
            disabled={disabled}
          />
        }
        aria-label={label}
        title="Another dish"
      >
        {more ? <Ellipsis className={cn(spinning && 'animate-pulse')} /> : <Shuffle className={cn(spinning && 'animate-pulse')} />}
      </MenuTrigger>
      <MenuContent className="max-h-[60svh] w-[300px] overflow-y-auto">
        <MenuItem onClick={() => onPick()}>
          <Shuffle />
          Surprise me
        </MenuItem>
        <div className="px-2.5 pt-2 pb-1 text-xs text-muted-foreground">Or choose: fits this meal</div>
        {error && <div className="px-2.5 py-2 text-sm text-destructive">{error}</div>}
        {!options && !error && <div className="px-2.5 py-2 text-sm text-muted-foreground">Loading…</div>}
        {options?.map((o, i) => (
          <div key={o.recipeId}>
          {o.fits === false && (i === 0 || options[i - 1].fits !== false) && (
            <div className="px-2.5 pt-2 pb-1 text-xs text-muted-foreground">Also possible</div>
          )}
          <MenuItem onClick={() => onPick(o.recipeId)}>
            <Photo src={o.photo} className="size-8 rounded-md" />
            <span className="min-w-0 flex-1 truncate">{o.name}</span>
            {o.kind && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{o.kind}</span>}
          </MenuItem>
          </div>
        ))}
      </MenuContent>
    </Menu>
  )
}

/**
 * Plan week, in the desktop pop-up and the phone drawer:
 * 1. pick the days in the calendar, 2. see the suggested meals, shuffle if you like, 3. save to Mealie.
 */
// How the Plan week summary shows the draft (Dima, 8 Dec 2026: try which works best). Remembered per browser.
type DraftView = 'list' | 'map' | 'dishes'
const DRAFT_VIEWS: { id: DraftView; label: string }[] = [
  { id: 'list', label: 'List' },
  { id: 'map', label: 'Week map' },
  { id: 'dishes', label: 'Dish cards' },
]
const DRAFT_VIEW_KEY = 'mp-plan-view'
const SLOT_LABEL: Record<MealSlot, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' }

/** The draft as days and meals, the same shape the plan views get from Mealie (negative ids: not saved yet). */
function draftDays(preview: PlanPreview): WeekDay[] {
  return preview.days.map((d, i) => ({
    date: d.date,
    day: FULL_DAYS[weekday(d.date)],
    meals: d.meals.map((m, j) => ({
      entryId: -(i * 10 + j + 1),
      slot: SLOT_LABEL[m.slot],
      name: m.name,
      isRecipe: !!m.recipeId && !m.leftoverOf,
      photo: m.photo,
      side: m.side?.name,
      leftover: !!m.leftoverOf,
      role: m.role,
    })),
  }))
}
const NO_RANGE = { has: () => false }
const NO_EXCLUDED = { has: () => false, toggle: () => {} }

export function PlanFlow({ range, now, onDone }: { range: PlanRange; now: string; onDone: () => void }) {
  const [preview, setPreview] = useState<PlanPreview | null>(null)
  const [view, setView] = useState<DraftView>(() => {
    try {
      const v = localStorage.getItem(DRAFT_VIEW_KEY)
      return v === 'map' || v === 'dishes' ? v : 'list'
    } catch {
      return 'list'
    }
  })
  const chooseView = (v: DraftView) => {
    setView(v)
    try {
      localStorage.setItem(DRAFT_VIEW_KEY, v)
    } catch {
      // not remembered, fine
    }
  }
  const [busy, setBusy] = useState<'preview' | 'save' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    setBusy('preview')
    setError(null)
    try {
      setPreview(await apiFetch<PlanPreview>(`/api/plan/preview?start=${range.start}&end=${range.end}`))
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(null)
    }
  }
  // Shuffle one meal. A cook day takes its leftover days along (same dish, same side);
  // a leftover day becomes its own dish, the other days stay as they are.
  const [rolling, setRolling] = useState<string | null>(null)
  const avoidIds = () => (preview?.days ?? []).flatMap((d) => d.meals.map((m) => m.recipeId).filter(Boolean)).join(',')
  const reroll = async (date: string, slot: PlanMeal['slot'], recipeId?: string) => {
    if (!preview) return
    const key = `${date}|${slot}`
    setRolling(key)
    setError(null)
    try {
      const alt = await apiFetch<PlanMeal>(
        `/api/plan/alternative?date=${date}&slot=${slot}&avoid=${avoidIds()}${recipeId ? `&recipe=${recipeId}` : ''}`,
      )
      setPreview((p) => {
        if (!p) return p
        const days = p.days.map((d) => ({ ...d, meals: [...d.meals] }))
        const i = days.findIndex((d) => d.date === date)
        const j = days[i].meals.findIndex((m) => m.slot === slot)
        const old = days[i].meals[j]
        days[i].meals[j] = alt
        if (old.recipeId) {
          for (let k = i + 1; k < days.length; k++) {
            const n = days[k].meals.findIndex((m) => m.slot === slot && m.leftoverOf === old.name)
            if (n < 0 || addDays(days[k - 1].date, 1) !== days[k].date) break
            days[k].meals[n] = { slot, name: alt.name, leftoverOf: alt.name, photo: alt.photo, side: alt.side }
          }
        }
        return { ...p, days }
      })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setRolling(null)
    }
  }

  const save = async () => {
    if (!preview) return
    setBusy('save')
    setError(null)
    try {
      await apiPost('/api/plan/save', preview)
      refreshData()
      onDone()
    } catch (e) {
      setError((e as Error).message)
      setBusy(null)
    }
  }

  // Week map and dish cards in the draft: their "⋯" picks another dish, like the shuffle button of a list row
  const draft: Draft = {
    menu: (date, slot, name) => {
      const s = slot.toLowerCase() as MealSlot
      return (
        <RowChooser
          more
          date={date}
          slot={s}
          avoid={avoidIds}
          label={`Another dish instead of ${name}`}
          disabled={busy !== null || rolling !== null}
          spinning={rolling === `${date}|${s}`}
          onPick={(id) => reroll(date, s, id)}
        />
      )
    },
  }

  // The title "Plan week" (with its separator line) comes from the pop-up or drawer around this.
  const summary = (
    <div className="text-[15px] font-medium">
      {rangeText(range.start, range.end)}{' '}
      <span className="text-[13px] font-normal text-muted-foreground">
        · {range.count} {range.count === 1 ? 'day' : 'days'}
      </span>
    </div>
  )

  if (!preview) {
    return (
      <div className="flex flex-col gap-4">
        {summary}
        <MonthCalendar range={range} now={now} />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button className="h-11 text-[15px]" onClick={load} disabled={busy !== null}>
          <RefreshCw className={cn(busy === 'preview' && 'animate-spin')} />
          {busy === 'preview' ? 'Planning…' : `Plan ${range.count} ${range.count === 1 ? 'day' : 'days'}`}
        </Button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">

      <div>
        {summary}
        {/* Only the warning stays; the grey "Suggested from your rules…" hint was removed (Dima, 8 Dec 2026) */}
        {preview.replaces > 0 && (
          <p className="mt-1 text-[13px] text-amber-700">
            Replaces meals on {preview.replaces} already planned {preview.replaces === 1 ? 'day' : 'days'}.
          </p>
        )}
      </div>
      <div role="tablist" aria-label="Show the plan as" className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1">
        {DRAFT_VIEWS.map((v) => (
          <button
            key={v.id}
            role="tab"
            type="button"
            aria-selected={view === v.id}
            onClick={() => chooseView(v.id)}
            className={cn('h-9 rounded-[9px] text-sm', view === v.id ? 'bg-background font-semibold shadow-xs' : 'font-medium text-muted-foreground')}
          >
            {v.label}
          </button>
        ))}
      </div>
      {view !== 'list' && (
        <DraftContext.Provider value={draft}>
          <PhoneViews view={view} days={draftDays(preview)} now={now} range={NO_RANGE} excluded={NO_EXCLUDED} />
        </DraftContext.Provider>
      )}
      {view === 'list' && <div className="flex flex-col gap-3">
        {preview.days.map((d) => (
          <section key={d.date} className="flex flex-col gap-1.5">
            <h3 className="text-xs font-medium text-muted-foreground">
              {FULL_DAYS[weekday(d.date)]} {dayMonth(d.date)}
            </h3>
            {d.meals.map((m) => (
              <div key={m.slot} className="flex items-center gap-3 rounded-xl border px-2.5 py-2">
                <Photo src={m.photo} role={m.role} badge="sm" className="size-10 rounded-lg" />
                {/* Like the plan views: the dish and its side, no meal or "leftovers" label (Dima, 8 Dec 2026) */}
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-sm font-medium">{m.name}</span>
                  {m.side && <span className="truncate text-xs text-muted-foreground">{m.side.name}</span>}
                </div>
                <RowChooser
                  date={d.date}
                  slot={m.slot}
                  avoid={avoidIds}
                  label={`Another dish for ${m.slot} on ${FULL_DAYS[weekday(d.date)]}${m.recipeId ? ', with its leftover days' : ''}`}
                  disabled={busy !== null || rolling !== null}
                  spinning={rolling === `${d.date}|${m.slot}`}
                  onPick={(id) => reroll(d.date, m.slot, id)}
                />
              </div>
            ))}
            {!d.meals.length && <p className="text-xs text-muted-foreground">No meals planned on this day of the week</p>}
          </section>
        ))}
      </div>}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="sticky bottom-0 -mx-1 flex gap-2 bg-popover px-1 pt-2">
        <Button variant="outline" className="h-11" onClick={() => setPreview(null)} disabled={busy !== null}>
          Back
        </Button>
        <Button variant="outline" className="h-11" onClick={load} disabled={busy !== null || rolling !== null}>
          <Shuffle />
          Shuffle all
        </Button>
        <Button className="h-11 flex-1" onClick={save} disabled={busy !== null}>
          {busy === 'save' ? 'Saving…' : 'Save'}
        </Button>
      </div>
    </div>
  )
}

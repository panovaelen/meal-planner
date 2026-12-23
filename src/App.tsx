import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  CalendarCheck,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  LayoutGrid,
  LayoutList,
  Plus,
  Rows3,
  ShoppingCart,
  X,
} from 'lucide-react'

import {
  addDays,
  dayMonth,
  FULL_DAYS,
  rangeText,
  today,
  useDays,
  usePlans,
  weekday,
  type WeekDay,
  type WeekMeal,
} from '@/api'
import { MealCard } from '@/components/meal-card'
import { PhoneViews, type PhoneView } from '@/components/phone-views'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { MealActionsProvider } from '@/components/actions'
import { PlanFlow, usePlanRange, type PlanRange } from '@/components/planner'
import { ShoppingList, useShoppingList } from '@/components/shopping-list'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

type Excluded = { has: (id: number) => boolean; toggle: (id: number) => void }

const APP_VERSION: string = import.meta.env.VITE_APP_VERSION || 'dev'

/** Matches Tailwind's md breakpoint (48rem): desktop grid above, phone cards below. */
function useIsDesktop() {
  const query = '(min-width: 48rem)'
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', cb)
      return () => m.removeEventListener('change', cb)
    },
    () => window.matchMedia(query).matches,
  )
}

/**
 * One plan per screen (Dima, 8 Dec 2026). A "screen" is a saved plan (from its "Plan · …" note in Mealie),
 * or, for days no plan covers, up to 7 "not planned" days.
 */
type Screen = { start: string; end: string; kind: 'plan' | 'open' }
const daysFrom = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000)

function defaultScreen(plans: Screen[], now: string): Screen {
  const current = plans.find((p) => p.start <= now && now <= p.end)
  const next = plans.find((p) => p.start > now)
  // Switch to the next plan once it is saved and the current one has a day or less left.
  if (current && next && daysFrom(now, current.end) <= 1) return next
  if (current) return current
  const end = next && next.start <= addDays(now, 6) ? addDays(next.start, -1) : addDays(now, 6)
  return { start: now, end, kind: 'open' }
}
function prevScreen(plans: Screen[], base: Screen): Screen {
  const p = [...plans].reverse().find((x) => x.end < base.start)
  if (p && addDays(p.end, 1) === base.start) return p
  const from = addDays(base.start, -7)
  return { start: p && p.end >= from ? addDays(p.end, 1) : from, end: addDays(base.start, -1), kind: 'open' }
}
function nextScreen(plans: Screen[], base: Screen): Screen {
  const q = plans.find((x) => x.start > base.end)
  if (q && q.start === addDays(base.end, 1)) return q
  const to = addDays(base.end, 7)
  return { start: addDays(base.end, 1), end: q && q.start <= to ? addDays(q.start, -1) : to, kind: 'open' }
}
function screenTitle(s: Screen, now: string) {
  // Days no saved plan covers (they may still have meals, e.g. planned before plans were remembered)
  if (s.kind === 'open') return s.start <= now && now <= s.end ? 'From today' : s.end < now ? 'Earlier days' : 'Later days'
  if (s.start <= now && now <= s.end) return 'This plan'
  return s.start > now ? 'Next plan' : 'Earlier plan'
}

const SLOTS = ['Breakfast', 'Lunch', 'Dinner'] as const
/** Meals per grid column. Anything else (a snack, a side without its meal) goes with dinner. */
function bySlot(meals: WeekMeal[]) {
  const out: Record<(typeof SLOTS)[number], WeekMeal[]> = { Breakfast: [], Lunch: [], Dinner: [] }
  for (const m of meals) (SLOTS.includes(m.slot as never) ? out[m.slot as (typeof SLOTS)[number]] : out.Dinner).push(m)
  return out
}
const isWeekend = (date: string) => weekday(date) === 0 || weekday(date) === 6

function EmptySlot({ inPlan, className }: { inPlan: boolean; className?: string }) {
  return (
    <div
      className={cn(
        'flex items-center justify-center rounded-xl border border-dashed text-xs text-muted-foreground',
        inPlan && 'border-primary/50',
        className,
      )}
    >
      {inPlan ? 'Empty. Plan week fills it' : 'Not planned'}
    </div>
  )
}

/** Orange dot next to a day name: the day is in the range "Plan week" would fill. */
function PlanDot({ show }: { show: boolean }) {
  return show ? <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-primary" /> : null
}

const GRID = 'grid min-w-[880px] grid-cols-[180px_minmax(0,0.85fr)_minmax(0,1fr)_minmax(0,1fr)] gap-x-5'

/** Desktop (v10 C): one row per day, columns Breakfast, Lunch, Dinner. */
function DesktopGrid({ days, now, range, excluded }: { days: WeekDay[]; now: string; range: PlanRange; excluded: Excluded }) {
  return (
    <section aria-label="Meals" className="mx-auto hidden w-full max-w-[1360px] flex-col overflow-x-auto md:flex">
      <div className={cn(GRID, 'px-3 pb-2 text-xs font-medium text-muted-foreground')}>
        <span />
        {SLOTS.map((s) => (
          <span key={s}>{s}</span>
        ))}
      </div>
      {days.map((day) => {
        const isToday = day.date === now
        const cells = bySlot(day.meals)
        const inPlan = range.has(day.date)
        return (
          <div
            key={day.date}
            id={`d-day-${day.date}`}
            aria-current={isToday ? 'date' : undefined}
            className={cn(
              GRID,
              // Today: only the orange day name and "Today", no background (same as the phone)
              'scroll-mt-24 items-center border-b border-border/60 px-3 py-4',
              day.date < now && 'opacity-55',
            )}
          >
            <div className="flex min-w-0 items-center gap-2">
              <PlanDot show={inPlan} />
              <div className="flex min-w-0 flex-col gap-0.5">
                <h2 className={cn('text-[15px] font-medium', isToday && 'text-primary')}>{FULL_DAYS[weekday(day.date)]}</h2>
                <span className={cn('text-xs', isToday ? 'text-primary/75' : 'text-muted-foreground')}>
                  {dayMonth(day.date)}
                  {isToday && ' · Today'}
                </span>
              </div>
            </div>
            {SLOTS.map((slot) => (
              <div key={slot} className="flex min-w-0 flex-col gap-2.5">
                {cells[slot].map((meal) => (
                  <MealCard
                    key={meal.entryId}
                    meal={meal}
                    date={day.date}
                    size="grid"
                    onList={!excluded.has(meal.entryId)}
                    onToggleList={() => excluded.toggle(meal.entryId)}
                  />
                ))}
                {/* Breakfast is planned on Saturday and Sunday only, so a weekday breakfast stays blank */}
                {!cells[slot].length && (slot !== 'Breakfast' || isWeekend(day.date)) && (
                  <EmptySlot inPlan={inPlan} className="h-[76px]" />
                )}
              </div>
            ))}
          </div>
        )
      })}
    </section>
  )
}

// Phone views to try (canvas v11). The choice is remembered in this browser.
const PHONE_VIEWS: { id: PhoneView; label: string; icon: typeof Rows3 }[] = [
  { id: 'days', label: 'Days, cook tags', icon: Rows3 },
  { id: 'map', label: 'Week map', icon: LayoutGrid },
  { id: 'map5', label: 'Week map v5', icon: LayoutDashboard },
  { id: 'dishes', label: 'One card per dish', icon: LayoutList },
]
function usePhoneView() {
  const KEY = 'mp-phone-view'
  const [view, setView] = useState<PhoneView>(() => {
    try {
      const v = localStorage.getItem(KEY)
      // 'columns' was the old lunch-and-dinner view; the week map replaced it
      return v === 'map' || v === 'columns' ? 'map' : v === 'map5' ? 'map5' : v === 'dishes' ? 'dishes' : 'days'
    } catch {
      return 'days'
    }
  })
  const choose = (v: PhoneView) => {
    setView(v)
    try {
      localStorage.setItem(KEY, v)
    } catch {
      // storage blocked: keep the choice for this visit only
    }
  }
  return [view, choose] as const
}

export default function App() {
  const now = today()
  const isDesktop = useIsDesktop()
  const [chosen, setChosen] = useState<Screen | null>(null) // null = the default screen for today
  const [listOpen, setListOpen] = useState(false)
  const [planOpen, setPlanOpen] = useState(false)
  const [phoneView, setPhoneView] = usePhoneView()
  const plansData = usePlans(addDays(now, -180), addDays(now, 180))
  const plans: Screen[] = (plansData.data?.plans ?? []).map((p) => ({ ...p, kind: 'plan' as const }))
  const screen = chosen ?? defaultScreen(plans, now)
  const data = useDays(screen.start, daysFrom(screen.start, screen.end) + 1)

  const loaded = data.data?.start === screen.start ? data.data.days : []
  // Past days stay on screen, faded, so the whole plan is visible.
  const days = loaded
  const range = usePlanRange(loaded, now)

  // Shopping list: dishes of the plan on screen, nothing on it until chosen. The cards' cart icons add or remove a dish.
  const list = useShoppingList(screen.start, screen.end)
  const excluded = list.cart

  // The header's height, as --header-h, so things can stick right under it (the meal tabs on the phone).
  const headerRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const el = headerRef.current
    if (!el) return
    const set = () => document.documentElement.style.setProperty('--header-h', `${el.offsetHeight}px`)
    set()
    const ro = new ResizeObserver(set)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const go = (step: number) => {
    setChosen(step < 0 ? prevScreen(plans, screen) : nextScreen(plans, screen))
    window.scrollTo({ top: 0 })
  }
  const planSaved = () => {
    setPlanOpen(false)
    setChosen(null) // show the plan that was just saved, if it is the current or next one
  }
  const openPlan = () => {
    range.reset()
    setPlanOpen(true)
  }
  const CurrentViewIcon = PHONE_VIEWS.find((v) => v.id === phoneView)?.icon ?? Rows3

  const status =
    data.loading && !days.length ? (
      <p className="text-sm text-muted-foreground">Loading your plan…</p>
    ) : data.error ? (
      <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">{data.error}</p>
    ) : null

  return (
    <MealActionsProvider isDesktop={isDesktop}>
    <div className="flex min-h-svh flex-col bg-background">
      {/* App bar. Desktop: one row (title, weeks, actions). Phone: title and actions, weeks below. */}
      <header ref={headerRef} className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/80">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-4 pt-2.5 pb-1.5 md:h-16 md:flex-nowrap md:px-6 md:py-0">
          <h1 className="text-[22px] font-bold tracking-tight md:text-2xl">Meal planner</h1>
          <div className="ml-auto flex items-center gap-2 md:order-3">
            {/* Phone: choose one of the three test views. Desktop: shopping list and Plan week in the header. */}
            <Menu>
              <MenuTrigger
                render={<Button variant="outline" className="size-10 p-0 md:hidden" />}
                aria-label="Choose how the plan is shown"
              >
                <CurrentViewIcon />
              </MenuTrigger>
              <MenuContent>
                {PHONE_VIEWS.map((v) => (
                  <MenuItem key={v.id} onClick={() => setPhoneView(v.id)} className={cn(v.id === phoneView && 'font-medium')}>
                    <v.icon />
                    {v.label}
                    {v.id === phoneView && <Check className="ml-auto text-primary!" />}
                  </MenuItem>
                ))}
              </MenuContent>
            </Menu>
            <Button
              variant="outline"
              className={cn('hidden h-9 px-3.5 md:inline-flex', listOpen && 'bg-muted')}
              aria-expanded={listOpen}
              aria-controls="shopping-panel"
              aria-label={listOpen ? 'Hide shopping list' : 'Show shopping list'}
              onClick={() => setListOpen((o) => !o)}
            >
              <ShoppingCart />
              Shopping list
            </Button>
            <Button className="hidden h-9 px-3.5 md:inline-flex" aria-expanded={planOpen} aria-controls="planning" onClick={openPlan}>
              <CalendarCheck />
              Plan week
            </Button>
          </div>
          <nav aria-label="Weeks" className="flex w-full items-center justify-center gap-0.5 md:order-2 md:w-auto">
            <Button variant="ghost" size="icon" className="size-10 translate-y-0! md:size-8" aria-label="Previous plan" onClick={() => go(-1)}>
              <ChevronLeft />
            </Button>
            <p className="truncate px-2 text-sm leading-8">
              <span className="font-semibold">{screenTitle(screen, now)}</span>
              <span className="ml-1.5 text-muted-foreground">{rangeText(screen.start, screen.end, isDesktop)}</span>
            </p>
            <Button variant="ghost" size="icon" className="size-10 translate-y-0! md:size-8" aria-label="Next plan" onClick={() => go(1)}>
              <ChevronRight />
            </Button>
          </nav>
        </div>
      </header>

      <div className="flex flex-1">
        <main className="flex min-w-0 flex-1 flex-col gap-8 px-4 pt-5 pb-28 md:px-8 md:py-8">
          {status}

          {/* Phone: the bottom bar switches between the plan and the shopping list */}
          {listOpen && !isDesktop ? (
            <div className="flex flex-col gap-4">
              <div>
                <h2 className="text-lg font-semibold">Shopping list</h2>
                {list.data && <p className="text-sm text-muted-foreground">{rangeText(list.data.start, list.data.end)}</p>}
              </div>
              <ShoppingList list={list} />
            </div>
          ) : isDesktop ? (
            <DesktopGrid days={days} now={now} range={range} excluded={excluded} />
          ) : (
            <PhoneViews view={phoneView} days={days} now={now} range={range} excluded={excluded} />
          )}

          {/* Version: set from the release tag at build time, "dev" when running locally */}
          <footer className="mt-auto pt-2 text-center text-xs text-muted-foreground">
            Meal planner {APP_VERSION === 'dev' ? 'dev' : `v${APP_VERSION}`}
          </footer>
        </main>

        {/* Desktop: shopping list as a side panel next to the plan, not a pop-up */}
        {listOpen && isDesktop && (
          <aside
            id="shopping-panel"
            aria-label="Shopping list"
            className="sticky top-16 flex h-[calc(100svh-4rem)] w-[380px] shrink-0 flex-col border-l bg-background"
          >
            <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
              <div>
                <h2 className="text-base font-semibold">Shopping list</h2>
                <p className="text-sm text-muted-foreground">
                  {list.data ? `${rangeText(list.data.start, list.data.end)}. ` : ''}
                  Choose the dishes to shop for, then untick what you have.
                </p>
              </div>
              <Button variant="ghost" size="icon" aria-label="Close shopping list" onClick={() => setListOpen(false)}>
                <X />
              </Button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 py-4">
              <ShoppingList list={list} />
            </div>
          </aside>
        )}
      </div>

      {/* Phone: bottom bar (plan or shopping list) and a small floating Plan week button above it */}
      {!isDesktop && (
        <>
          <nav
            aria-label="Main"
            className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-2 gap-2 border-t bg-background/95 px-8 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur"
          >
            {[
              { label: 'Plan', icon: CalendarDays, active: !listOpen, go: () => setListOpen(false) },
              { label: 'Shopping list', icon: ShoppingCart, active: listOpen, go: () => setListOpen(true) },
            ].map((t) => (
              <button
                key={t.label}
                type="button"
                aria-pressed={t.active}
                onClick={() => {
                  t.go()
                  window.scrollTo({ top: 0 })
                }}
                className={cn(
                  'flex h-12 flex-col items-center justify-center gap-0.5 rounded-lg text-[11px]',
                  t.active ? 'font-semibold text-primary' : 'font-medium text-muted-foreground',
                )}
              >
                <t.icon className="size-5" />
                {t.label}
              </button>
            ))}
          </nav>
          {!listOpen && (
            <Button
              aria-label="Plan week"
              title="Plan week"
              onClick={openPlan}
              className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 size-14 rounded-full p-0 shadow-lg [&_svg]:size-7!"
            >
              <Plus />
            </Button>
          )}
        </>
      )}

      {/* Desktop: the planner opens in a pop-up window */}
      <Dialog open={planOpen && isDesktop} onOpenChange={(open) => setPlanOpen(open)}>
        <DialogContent id="planning" className="max-w-[440px] gap-4 p-7">
          <DialogTitle className="-mr-1 border-b pb-4">Plan week</DialogTitle>
          {planOpen && <PlanFlow range={range} now={now} onDone={planSaved} />}
        </DialogContent>
      </Dialog>

      {/* Phone: the planner opens as a drawer from the bottom */}
      <Sheet open={planOpen && !isDesktop} onOpenChange={(open) => setPlanOpen(open)}>
        <SheetContent id="planning" side="bottom" className="max-h-[92svh] gap-3 overflow-y-auto rounded-t-[20px] px-4 pt-2 pb-6">
          <div aria-hidden="true" className="mx-auto h-1 w-9 shrink-0 rounded-full bg-border" />
          <SheetTitle className="border-b pb-3.5 text-lg font-semibold">Plan week</SheetTitle>
          {planOpen && <PlanFlow range={range} now={now} onDone={planSaved} />}
        </SheetContent>
      </Sheet>
    </div>
    </MealActionsProvider>
  )
}

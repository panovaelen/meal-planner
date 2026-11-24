import { useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, RefreshCw, ShoppingCart, X } from 'lucide-react'

import { shiftWeek, today, useExcludedMeals, useWeek, type WeekDay } from '@/api'
import { MealCard } from '@/components/meal-card'
import { ShoppingList, useShoppingList } from '@/components/shopping-list'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type Excluded = ReturnType<typeof useExcludedMeals>

const FULL_DAY: Record<string, string> = {
  Mon: 'Monday',
  Tue: 'Tuesday',
  Wed: 'Wednesday',
  Thu: 'Thursday',
  Fri: 'Friday',
  Sat: 'Saturday',
  Sun: 'Sunday',
}

function DayColumn({ day, isToday, excluded }: { day: WeekDay; isToday: boolean; excluded: Excluded }) {
  return (
    <section
      aria-current={isToday ? 'date' : undefined}
      className={cn(
        'flex min-w-0 flex-col gap-2.5 rounded-2xl',
        // Today: a card with a light orange background (primary colour at 10%)
        isToday && '-m-2 bg-primary/10 p-2 shadow-xs ring-1 ring-border',
      )}
    >
      <div className="flex min-h-7 items-center justify-between gap-2 px-1">
        <h2 className={cn('text-sm font-medium', isToday && 'text-primary')}>
          {FULL_DAY[day.day] ?? day.day}
          {isToday && <span className="ml-2 text-xs font-normal text-primary/70">Today</span>}
        </h2>
      </div>
      {day.meals.length ? (
        day.meals.map((meal) => (
          <MealCard
            key={meal.entryId}
            meal={meal}
            onList={!excluded.has(meal.entryId)}
            onToggleList={() => excluded.toggle(meal.entryId)}
          />
        ))
      ) : (
        <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
          Nothing planned
        </p>
      )}
    </section>
  )
}

/** "This week", "Next week", "Last week" or just "Week", depending on where today falls. */
function weekTitle(start: string | undefined, now: string) {
  if (!start) return 'Week'
  const end = shiftWeek(start, 1)
  if (now >= start && now < end) return 'This week'
  if (now >= shiftWeek(start, -1) && now < start) return 'Next week'
  if (now >= end && now < shiftWeek(start, 2)) return 'Last week'
  return 'Week'
}

export default function App() {
  const now = today()
  // The week is chosen in the browser's time zone; the server snaps it to the Thursday start.
  const [start, setStart] = useState<string>(now)
  const [listOpen, setListOpen] = useState(false)
  const week = useWeek(start)
  const excluded = useExcludedMeals()
  const weekStart = week.data?.start ?? start
  const list = useShoppingList(week.data?.start, excluded.ids)
  const go = (n: number) => setStart(shiftWeek(weekStart, n))

  const days = week.data?.days ?? []
  const title = weekTitle(week.data?.start, now)
  const status = week.loading && !week.data ? (
    <p className="text-sm text-muted-foreground">Loading your week from Mealie…</p>
  ) : week.error ? (
    <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
      {week.error}
    </p>
  ) : null

  return (
    <div className="flex min-h-svh flex-col bg-background">
      {/* App bar. Desktop: one row (title, week selector, actions). Phone: title and actions, week selector below. */}
      <header className="sticky top-0 z-20 border-b bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/80">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5 px-4 py-2.5 md:h-16 md:flex-nowrap md:px-6 md:py-0">
          <h1 className="text-2xl font-bold tracking-tight">Meal planner</h1>
          <div className="ml-auto flex items-center gap-2 md:order-3">
            <Button
              variant="outline"
              size="icon-lg"
              className={cn(listOpen && 'bg-muted')}
              aria-expanded={listOpen}
              aria-controls="shopping-panel"
              aria-label={listOpen ? 'Hide shopping list' : 'Show shopping list'}
              onClick={() => setListOpen((o) => !o)}
            >
              <ShoppingCart />
            </Button>
            <Button className="h-9" disabled title="Coming soon">
              <RefreshCw />
              <span className="hidden sm:inline">Generate week</span>
            </Button>
          </div>
          {/* Week selector: arrows sit right next to the text, so it reads as one control */}
          <nav aria-label="Week" className="flex w-full items-center justify-center gap-0.5 md:order-2 md:w-auto">
            <Button variant="ghost" size="icon" className="translate-y-0!" aria-label="Previous week" onClick={() => go(-1)}>
              <ChevronLeft />
            </Button>
            <p className="truncate px-2 text-sm leading-8">
              <span className="font-semibold">{title}</span>
              <span className="ml-1.5 text-muted-foreground">{week.data?.label ?? '…'}</span>
            </p>
            <Button variant="ghost" size="icon" className="translate-y-0!" aria-label="Next week" onClick={() => go(1)}>
              <ChevronRight />
            </Button>
          </nav>
        </div>
      </header>

      <div className="flex flex-1">
        <main className="min-w-0 flex-1 px-4 py-5 md:px-6 md:py-6">
          {status}

          {/* Phone: the cart button switches between the week and the shopping list */}
          <div className="md:hidden">
            {listOpen ? (
              <div className="flex flex-col gap-4">
                <Button variant="ghost" className="-ml-2 self-start" onClick={() => setListOpen(false)}>
                  <ArrowLeft />
                  Back to week
                </Button>
                <ShoppingList list={list} />
              </div>
            ) : (
              <div className="flex flex-col gap-6">
                {days.map((day) => (
                  <DayColumn key={day.date} day={day} isToday={day.date === now} excluded={excluded} />
                ))}
              </div>
            )}
          </div>

          {/* Desktop: 4 days on the first row, 3 on the second (fewer columns when the list panel is open) */}
          <div
            className={cn(
              'hidden gap-x-4 gap-y-8 md:grid md:grid-cols-2',
              listOpen ? 'xl:grid-cols-3 2xl:grid-cols-4' : 'lg:grid-cols-4',
            )}
          >
            {days.map((day) => (
              <DayColumn key={day.date} day={day} isToday={day.date === now} excluded={excluded} />
            ))}
          </div>
        </main>

        {/* Desktop: shopping list as a side panel next to the week, not a pop-up */}
        {listOpen && (
          <aside
            id="shopping-panel"
            aria-label="Shopping list"
            className="sticky top-16 hidden h-[calc(100svh-4rem)] w-[380px] shrink-0 flex-col border-l bg-background md:flex"
          >
            <div className="flex items-start justify-between gap-3 border-b px-5 py-4">
              <div>
                <h2 className="text-base font-semibold">Shopping list</h2>
                <p className="text-sm text-muted-foreground">
                  From this week's recipes. Untick what you have; switch a meal off with its cart icon.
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
    </div>
  )
}

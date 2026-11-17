import { useState } from 'react'
import { ChevronLeft, ChevronRight, RefreshCw, ShoppingCart, UtensilsCrossed } from 'lucide-react'

import { shiftWeek, today, useWeek, type WeekDay } from '@/api'
import { MealCard } from '@/components/meal-card'
import { ShoppingList, useShoppingList } from '@/components/shopping-list'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

function DayColumn({ day }: { day: WeekDay }) {
  return (
    <section className="flex min-w-0 flex-col gap-2.5">
      <div className="flex min-h-7 items-center justify-between px-1">
        <h2 className="text-lg font-semibold tracking-tight">{day.day}</h2>
        {day.label && <Badge className="bg-accent text-accent-foreground">{day.label}</Badge>}
      </div>
      {day.meals.length ? (
        day.meals.map((meal, i) => <MealCard key={i} meal={meal} />)
      ) : (
        <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
          Nothing planned
        </p>
      )}
    </section>
  )
}

export default function App() {
  // The week is chosen in the browser's time zone; the server snaps it to the Thursday start.
  const [start, setStart] = useState<string>(today())
  const week = useWeek(start)
  const weekStart = week.data?.start ?? start
  const list = useShoppingList(week.data?.start)
  const go = (n: number) => setStart(shiftWeek(weekStart, n))

  const days = week.data?.days ?? []
  const status = week.loading ? (
    <p className="text-sm text-muted-foreground">Loading your week from Mealie…</p>
  ) : week.error ? (
    <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
      {week.error}
    </p>
  ) : null

  return (
    <div className="min-h-svh bg-muted/40">
      <header className="border-b bg-background">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-2.5 px-4 md:px-8">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <UtensilsCrossed className="size-4" />
          </span>
          <span className="font-semibold">Meal planner</span>
        </div>
      </header>

      <main className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-6 md:px-8 md:py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="text-3xl font-bold tracking-tight">This week</h1>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="icon" aria-label="Previous week" onClick={() => go(-1)}>
                <ChevronLeft />
              </Button>
              <span className="text-sm text-muted-foreground">{week.data?.label ?? '…'}</span>
              <Button variant="outline" size="icon" aria-label="Next week" onClick={() => go(1)}>
                <ChevronRight />
              </Button>
            </div>
          </div>
          <div className="flex w-full gap-2 md:w-auto">
            <Sheet>
              <SheetTrigger
                render={<Button variant="outline" size="lg" className="hidden h-10 md:inline-flex" />}
              >
                <ShoppingCart />
                Shopping list
                {!list.loading && !list.error && (
                  <Badge className="bg-accent text-accent-foreground">{list.lines.length}</Badge>
                )}
              </SheetTrigger>
              <SheetContent className="w-full overflow-y-auto p-6 sm:max-w-md">
                <SheetHeader className="p-0">
                  <SheetTitle className="text-lg">Shopping list</SheetTitle>
                  <SheetDescription>From this week's recipes in Mealie. Untick what you already have.</SheetDescription>
                </SheetHeader>
                <ShoppingList list={list} />
              </SheetContent>
            </Sheet>
            <Button size="lg" className="h-10 flex-1 md:flex-none" disabled title="Coming soon">
              <RefreshCw />
              Generate week
            </Button>
          </div>
        </div>

        {status}

        {/* Phone: tabs for the week and the shopping list */}
        <Tabs defaultValue="week" className="md:hidden">
          <TabsList className="h-10 w-full">
            <TabsTrigger value="week">Week</TabsTrigger>
            <TabsTrigger value="list">Shopping list</TabsTrigger>
          </TabsList>
          <TabsContent value="week" className="mt-4 flex flex-col gap-6">
            {days.map((day) => (
              <DayColumn key={day.date} day={day} />
            ))}
          </TabsContent>
          <TabsContent value="list" className="mt-4">
            <ShoppingList list={list} />
          </TabsContent>
        </Tabs>

        {/* Desktop: 4 days on the first row, 3 on the second */}
        <div className="hidden gap-x-4 gap-y-8 md:grid md:grid-cols-2 lg:grid-cols-4">
          {days.map((day) => (
            <DayColumn key={day.date} day={day} />
          ))}
        </div>
      </main>
    </div>
  )
}

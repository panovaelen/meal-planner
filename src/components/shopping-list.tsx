import { useState } from 'react'
import { Check, ChevronDown, Copy, Plus, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Photo } from '@/components/meal-card'
import { dayNum, shortDay, useShoppingDishes, useShoppingPicks, type DishIngredient, type ShoppingDish, type ShoppingGroup } from '@/api'
import { cn } from '@/lib/utils'

// Shopping list (Lena, 23 Dec 2026): empty after planning. She picks the dishes of the plan to shop for,
// can untick single ingredients of a dish first, and takes a dish off again from the cards at the top.
// The list below merges the chosen ingredients by food and unit, grouped by the food's Mealie label.

/** Every ingredient of a dish with its key: "m:<n>" for the dish, "s:<n>" for its side. */
const partsOf = (d: ShoppingDish) => [
  ...d.ingredients.map((ing, i) => ({ key: `m:${i}`, ing })),
  ...d.sideIngredients.map((ing, i) => ({ key: `s:${i}`, ing })),
]

const trimNum = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100))
const qtyText = (ing: DishIngredient) => (ing.quantity ? `${trimNum(ing.quantity)}${ing.unit ? ' ' + ing.unit : ''}` : ing.unit)

/** Merges the chosen ingredients of the chosen dishes, as the server's list did: same food and unit add up. */
function mergeList(dishes: ShoppingDish[], leftOut: (id: number) => Set<string>): ShoppingGroup[] {
  type Acc = { group: string; name: string; unit: string; qty: number; hasQty: boolean }
  const merged = new Map<string, Acc>()
  for (const d of dishes) {
    const off = leftOut(d.entryId)
    for (const { key, ing } of partsOf(d)) {
      if (off.has(key)) continue
      const acc = merged.get(ing.key) ?? { group: ing.group, name: ing.name, unit: ing.unit, qty: 0, hasQty: false }
      if (ing.quantity) {
        acc.qty += ing.quantity
        acc.hasQty = true
      }
      merged.set(ing.key, acc)
    }
  }
  const groups = new Map<string, { name: string; qty: string }[]>()
  for (const a of merged.values()) {
    const qty = a.hasQty ? `${trimNum(a.qty)}${a.unit ? ' ' + a.unit : ''}` : a.unit
    groups.set(a.group, [...(groups.get(a.group) ?? []), { name: a.name, qty }])
  }
  const order = (n: string) => (n === 'Not parsed in Mealie yet' ? 2 : n === 'Other' ? 1 : 0)
  return [...groups.entries()]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b))
    .map(([name, items]) => ({ name, items: items.sort((x, y) => x.name.localeCompare(y.name)) }))
}

export function useShoppingList(start: string, end: string) {
  const dishes = useShoppingDishes(start, end)
  const picks = useShoppingPicks()
  const all = dishes.data?.dishes ?? []
  const added = all.filter((d) => picks.has(d.entryId))
  const groups = mergeList(added, picks.leftOut)

  // Ticks while shopping ("I have this"): not saved, as before.
  const [off, setOff] = useState<Set<string>>(() => new Set())
  const toggle = (key: string) =>
    setOff((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const lines = groups.flatMap((g) =>
    g.items.filter((i) => !off.has(`${g.name}|${i.name}`)).map((i) => (i.qty ? `${i.name} ${i.qty}` : i.name)),
  )

  // For the cart icon and "⋯" menu on the meal cards: on = the dish is on the list with all its ingredients.
  const cart = {
    has: (id: number) => !picks.has(id), // "left out", the cards' original meaning
    toggle: (id: number) => (picks.has(id) ? picks.remove(id) : picks.add([{ id, leftOut: [] }])),
  }
  return { ...dishes, all, added, picks, groups, off, toggle, lines, cart }
}

type ListState = ReturnType<typeof useShoppingList>

export function ShoppingList({ list }: { list: ListState }) {
  const [picking, setPicking] = useState<boolean | null>(null) // null: open the picker while the list is empty
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(list.lines.join('\n'))
    } catch {
      // Clipboard can be blocked in some previews; the label still confirms the action.
    }
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  if (list.loading && !list.data) return <p className="text-sm text-muted-foreground">Loading the shopping list…</p>
  if (list.error) return <p className="text-sm text-destructive">{list.error}</p>
  if (!list.all.length) return <p className="text-sm text-muted-foreground">No recipes planned for these days yet.</p>

  const notAdded = list.all.filter((d) => !list.picks.has(d.entryId))
  const showPicker = notAdded.length > 0 && (picking ?? list.added.length === 0)

  return (
    <div className="flex flex-col gap-5">
      {list.added.length > 0 && <AddedDishes dishes={list.added} onRemove={list.picks.remove} />}

      {showPicker ? (
        <DishPicker
          dishes={notAdded}
          empty={list.added.length === 0}
          onAdd={(items) => {
            list.picks.add(items)
            setPicking(false)
          }}
          onCancel={list.added.length ? () => setPicking(false) : undefined}
        />
      ) : (
        notAdded.length > 0 && (
          <Button variant="outline" className="h-10 self-start" onClick={() => setPicking(true)}>
            <Plus />
            Add more dishes
          </Button>
        )
      )}

      {!showPicker && list.groups.length > 0 && (
        <>
          {list.groups.map((group) => (
            <section key={group.name} className="flex flex-col">
              <h3 className="mb-1 text-sm font-semibold">{group.name}</h3>
              {group.items.map((item) => {
                const key = `${group.name}|${item.name}`
                const on = !list.off.has(key)
                return (
                  <label key={key} className="flex min-h-10 cursor-pointer items-center gap-3">
                    <Checkbox checked={on} onCheckedChange={() => list.toggle(key)} />
                    <span className={cn('flex-1 text-sm', !on && 'text-muted-foreground line-through')}>{item.name}</span>
                    <span className="text-sm whitespace-nowrap text-muted-foreground">{item.qty}</span>
                  </label>
                )
              })}
            </section>
          ))}
          <Button size="lg" className="h-10" onClick={copy}>
            {copied ? <Check /> : <Copy />}
            {copied ? `Copied ${list.lines.length} items` : `Copy ${list.lines.length} items for Keep`}
          </Button>
          <p className="text-center text-xs text-muted-foreground">Paste into a Keep checklist: each line becomes an item.</p>
        </>
      )}
    </div>
  )
}

const whenText = (d: ShoppingDish) => `${shortDay(d.date)} ${dayNum(d.date)} · ${d.slot.toLowerCase()}`

/** Cards for the dishes on the list, each with a button that takes it (and its ingredients) off the list. */
function AddedDishes({ dishes, onRemove }: { dishes: ShoppingDish[]; onRemove: (id: number) => void }) {
  return (
    <section aria-label="Dishes on the list" className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">On the list · {dishes.length} {dishes.length === 1 ? 'dish' : 'dishes'}</h3>
      <div className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:flex-wrap md:overflow-visible md:px-0">
        {dishes.map((d) => (
          <div key={d.entryId} className="relative flex w-32 shrink-0 snap-start flex-col overflow-hidden rounded-xl border bg-card">
            <Photo src={d.photo} wide className="h-16 w-full" />
            <div className="flex min-h-12 flex-col justify-center px-2 py-1.5 pr-1">
              <span className="line-clamp-2 text-[13px] leading-tight font-medium">{d.name}</span>
              <span className="text-[11px] text-muted-foreground">{whenText(d)}</span>
            </div>
            <Button
              variant="secondary"
              size="icon"
              aria-label={`Take ${d.name} off the shopping list`}
              onClick={() => onRemove(d.entryId)}
              className="absolute top-1 right-1 size-8 rounded-full bg-background/90 shadow-sm"
            >
              <X className="size-4" />
            </Button>
          </div>
        ))}
      </div>
    </section>
  )
}

/** Choose dishes of the plan, and in each dish's drop-down the ingredients to buy. */
function DishPicker({
  dishes,
  empty,
  onAdd,
  onCancel,
}: {
  dishes: ShoppingDish[]
  empty: boolean
  onAdd: (items: { id: number; leftOut: string[] }[]) => void
  onCancel?: () => void
}) {
  const [chosen, setChosen] = useState<Set<number>>(() => new Set())
  const [leftOut, setLeftOut] = useState<Record<number, Set<string>>>({})
  const [open, setOpen] = useState<Set<number>>(() => new Set())

  const flip = <T,>(set: Set<T>, v: T, on = !set.has(v)) => {
    const next = new Set(set)
    if (on) next.add(v)
    else next.delete(v)
    return next
  }
  const offOf = (id: number) => leftOut[id] ?? new Set<string>()
  const toggleIngredient = (d: ShoppingDish, key: string) => {
    const off = flip(offOf(d.entryId), key)
    setLeftOut((prev) => ({ ...prev, [d.entryId]: off }))
    // Ticking an ingredient chooses its dish; unticking every ingredient leaves the dish out.
    setChosen((prev) => flip(prev, d.entryId, off.size < partsOf(d).length))
  }
  const allChosen = chosen.size === dishes.length
  const add = () => onAdd(dishes.filter((d) => chosen.has(d.entryId)).map((d) => ({ id: d.entryId, leftOut: [...offOf(d.entryId)] })))

  return (
    <section aria-label="Choose dishes to shop for" className="flex flex-col gap-3">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold">{empty ? 'Choose dishes to shop for' : 'Add more dishes'}</h3>
          <p className="text-xs text-muted-foreground">Open a dish to untick what you already have.</p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="shrink-0 text-primary"
          onClick={() => setChosen(allChosen ? new Set() : new Set(dishes.map((d) => d.entryId)))}
        >
          {allChosen ? 'Clear' : 'Select all'}
        </Button>
      </div>

      <ul className="flex flex-col gap-2">
        {dishes.map((d) => {
          const isOpen = open.has(d.entryId)
          const off = offOf(d.entryId)
          const parts = partsOf(d)
          const count = parts.length - off.size
          return (
            <li key={d.entryId} className={cn('rounded-xl border', chosen.has(d.entryId) && 'border-primary/50 bg-primary/5')}>
              <div className="flex items-center gap-1 pl-3">
                <label className="flex min-h-14 min-w-0 flex-1 cursor-pointer items-center gap-3 py-2">
                  <Checkbox
                    checked={chosen.has(d.entryId)}
                    onCheckedChange={(on) => {
                      setChosen((prev) => flip(prev, d.entryId, on))
                      if (on && off.size === parts.length) setLeftOut((prev) => ({ ...prev, [d.entryId]: new Set() }))
                    }}
                    aria-label={`Shop for ${d.name}`}
                  />
                  <Photo src={d.photo} className="size-10 rounded-lg" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{d.name}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {whenText(d)}
                      {d.side ? ` · with ${d.side}` : ''}
                    </span>
                  </span>
                </label>
                <Button
                  variant="ghost"
                  className="h-14 shrink-0 gap-1 px-3 text-xs font-normal text-muted-foreground"
                  aria-expanded={isOpen}
                  aria-label={`${isOpen ? 'Hide' : 'Show'} the ingredients of ${d.name}`}
                  onClick={() => setOpen((prev) => flip(prev, d.entryId))}
                >
                  {off.size ? `${count} of ${parts.length}` : parts.length}
                  <ChevronDown className={cn('size-4 transition-transform', isOpen && 'rotate-180')} />
                </Button>
              </div>
              {isOpen && (
                <div className="border-t px-3 py-1.5">
                  {parts.length === 0 && <p className="py-2 text-sm text-muted-foreground">No ingredients in Mealie for this dish.</p>}
                  {parts.map(({ key, ing }, i) => (
                    <div key={key}>
                      {key === 's:0' && (
                        <p className={cn('pt-2 pb-0.5 text-xs font-semibold text-muted-foreground', i > 0 && 'mt-1 border-t')}>
                          Side: {d.side}
                        </p>
                      )}
                      <label className="flex min-h-10 cursor-pointer items-center gap-3">
                        <Checkbox checked={!off.has(key)} onCheckedChange={() => toggleIngredient(d, key)} />
                        <span className={cn('flex-1 text-sm', off.has(key) && 'text-muted-foreground line-through')}>{ing.name}</span>
                        <span className="text-sm whitespace-nowrap text-muted-foreground">{qtyText(ing)}</span>
                      </label>
                    </div>
                  ))}
                </div>
              )}
            </li>
          )
        })}
      </ul>

      {/* Stays in reach above the phone's bottom bar while the list scrolls */}
      <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-10 -mx-1 flex gap-2 bg-background/95 px-1 py-2 backdrop-blur md:bottom-0">
        <Button size="lg" className="h-11 flex-1" disabled={chosen.size === 0} onClick={add}>
          <Plus />
          {chosen.size ? `Add ${chosen.size} ${chosen.size === 1 ? 'dish' : 'dishes'} to shop` : 'Choose dishes to add'}
        </Button>
        {onCancel && (
          <Button size="lg" variant="outline" className="h-11" onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </section>
  )
}

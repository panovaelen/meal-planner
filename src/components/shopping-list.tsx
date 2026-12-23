import { useRef, useState } from 'react'
import { ArrowUpDown, Check, ChevronDown, ChevronUp, Copy, Ellipsis, Plus, Share, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Photo } from '@/components/meal-card'
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@/components/ui/menu'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { dayNum, shortDay, useShoppingDishes, useShoppingPicks, type DishIngredient, type ShoppingDish, type ShoppingGroup } from '@/api'
import { foodIcon, hasFoodPhotos } from '@/lib/food-icons'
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

// Phone layout after Lena's reference picture (23 Dec 2026): title with share and "⋯", a panel of dish cards,
// "N items" with a sort switch, then the list on a sheet with rounded top corners.
// Fonts, sizes and colours are the app's own (theme tokens in index.css), not the reference's (Lena, 23 Dec 2026).
type Sort = 'aisle' | 'az'

/** The shopping list. page: the phone's shopping list screen (own title, full width, + button to add dishes). */
export function ShoppingList({ list, page = false }: { list: ListState; page?: boolean }) {
  const [adding, setAdding] = useState(false)
  const [sort, setSort] = useState<Sort>('aisle')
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

  const notAdded = list.all.filter((d) => !list.picks.has(d.entryId))
  const empty = list.added.length === 0
  // Ticking an item (Lena, 23 Dec 2026): it is crossed out, then slides away; tapping it again before then keeps it.
  // Ticked items wait at the bottom under "Ticked", where unticking puts them back.
  const [crossing, setCrossing] = useState<Set<string>>(() => new Set())
  const [leaving, setLeaving] = useState<Set<string>>(() => new Set())
  const timers = useRef(new Map<string, number[]>())
  const without = (set: Set<string>, key: string) => new Set([...set].filter((k) => k !== key))
  const tick = (key: string) => {
    if (list.off.has(key)) return list.toggle(key) // from "Ticked": back on the list
    const pending = timers.current.get(key)
    if (pending) {
      // Tapped again while it was going: keep it
      pending.forEach(clearTimeout)
      timers.current.delete(key)
      setCrossing((prev) => without(prev, key))
      setLeaving((prev) => without(prev, key))
      return
    }
    setCrossing((prev) => new Set(prev).add(key))
    timers.current.set(key, [
      window.setTimeout(() => setLeaving((prev) => new Set(prev).add(key)), 650),
      window.setTimeout(() => {
        timers.current.delete(key)
        list.toggle(key)
        setCrossing((prev) => without(prev, key))
        setLeaving((prev) => without(prev, key))
      }, 1000),
    ])
  }
  const [showTicked, setShowTicked] = useState(false)

  type Row = { key: string; name: string; qty: string }
  const rowsOf = (g: ShoppingGroup): Row[] => g.items.map((i) => ({ key: `${g.name}|${i.name}`, name: i.name, qty: i.qty }))
  const open = (r: Row) => !list.off.has(r.key)
  const sections: { name: string; rows: Row[] }[] =
    sort === 'aisle'
      ? list.groups.map((g) => ({ name: g.name, rows: rowsOf(g).filter(open) })).filter((g) => g.rows.length)
      : [{ name: '', rows: list.groups.flatMap(rowsOf).filter(open).sort((a, b) => a.name.localeCompare(b.name)) }]
  const ticked = list.groups.flatMap(rowsOf).filter((r) => !open(r))
  const left = sections.reduce((n, g) => n + g.rows.length, 0) - crossing.size

  const title = page && (
    <div className="flex items-center gap-2 pt-1">
      <h2 className="flex-1 text-[22px] font-bold tracking-tight">Shopping list</h2>
      {!empty && (
        <>
          <Button variant="outline" className="size-10 rounded-full p-0" aria-label="Copy the list for Keep" onClick={copy}>
            {copied ? <Check /> : <Share />}
          </Button>
          <Menu>
            <MenuTrigger render={<Button variant="outline" className="size-10 rounded-full p-0" />} aria-label="More">
              <Ellipsis />
            </MenuTrigger>
            <MenuContent>
              {notAdded.length > 0 && (
                <MenuItem onClick={() => setAdding(true)}>
                  <Plus />
                  Add dishes
                </MenuItem>
              )}
              <MenuItem onClick={copy}>
                <Copy />
                Copy for Keep
              </MenuItem>
              <MenuItem onClick={() => list.picks.remove(...list.added.map((d) => d.entryId))}>
                <X />
                Clear the list
              </MenuItem>
            </MenuContent>
          </Menu>
        </>
      )}
    </div>
  )

  let body
  if (list.loading && !list.data) body = <p className="text-sm text-muted-foreground">Loading the shopping list…</p>
  else if (list.error) body = <p className="text-sm text-destructive">{list.error}</p>
  else if (!list.all.length) body = <p className="text-sm text-muted-foreground">No recipes planned for these days yet.</p>
  else if (empty)
    // Nothing on the list yet (e.g. right after planning): choose the dishes first.
    body = (
      <div className={cn(page && '-mx-4 rounded-t-[20px] bg-card px-4 pt-5')}>
        <DishPicker dishes={notAdded} empty onAdd={list.picks.add} />
      </div>
    )
  else
    body = (
      <>
        <AddedDishes dishes={list.added} onRemove={list.picks.remove} />

        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-muted-foreground">
            {left} {left === 1 ? 'item' : 'items'}
          </span>
          <Button
            variant="outline"
            className="h-9 gap-1.5 rounded-full px-3.5"
            onClick={() => setSort(sort === 'aisle' ? 'az' : 'aisle')}
            aria-label={sort === 'aisle' ? 'Sorted by aisle. Sort A to Z' : 'Sorted A to Z. Sort by aisle'}
          >
            <ArrowUpDown />
            {sort === 'aisle' ? 'Aisle' : 'A–Z'}
          </Button>
        </div>

        <div className={cn('flex flex-col bg-card', page ? '-mx-4 min-h-[40svh] rounded-t-[20px] pt-3 pb-4' : 'rounded-xl border')}>
          {sections.map((section) => (
            <section key={section.name || 'all'} className="flex flex-col">
              {section.name && <h3 className="border-b px-4 pt-4 pb-2 text-sm font-semibold">{section.name}</h3>}
              {section.rows.map((r) => (
                <ItemRow key={r.key} row={r} done={crossing.has(r.key)} leaving={leaving.has(r.key)} onTick={() => tick(r.key)} />
              ))}
            </section>
          ))}
          {left <= 0 && !crossing.size && <p className="px-4 py-6 text-center text-sm text-muted-foreground">Everything is ticked.</p>}
          {ticked.length > 0 && (
            <section className="flex flex-col">
              <button
                type="button"
                onClick={() => setShowTicked(!showTicked)}
                aria-expanded={showTicked}
                className="flex min-h-12 items-center gap-2 border-b px-4 pt-3 text-left text-sm text-muted-foreground"
              >
                Ticked · {ticked.length}
                <ChevronDown className={cn('size-4 transition-transform', showTicked && 'rotate-180')} />
              </button>
              {showTicked && ticked.map((r) => <ItemRow key={r.key} row={r} done onTick={() => tick(r.key)} />)}
            </section>
          )}
        </div>

        {!page && (
          <div className="flex flex-col gap-2">
            {notAdded.length > 0 && (
              <Button variant="outline" className="h-10" onClick={() => setAdding(true)}>
                <Plus />
                Add more dishes
              </Button>
            )}
            <Button className="h-10" onClick={copy}>
              {copied ? <Check /> : <Copy />}
              {copied ? `Copied ${list.lines.length} items` : `Copy ${list.lines.length} items for Keep`}
            </Button>
          </div>
        )}
        {page && copied && (
          <p role="status" className="fixed inset-x-0 bottom-[calc(9rem+env(safe-area-inset-bottom))] z-30 mx-auto w-fit rounded-full bg-foreground px-4 py-2 text-sm text-background">
            Copied {list.lines.length} items for Keep
          </p>
        )}
      </>
    )

  return (
    <div className={cn('flex flex-col gap-5', page && '-mx-4 -mt-5 min-h-svh bg-muted px-4 pt-5')}>
      {title}
      {body}

      {/* Phone: + adds more dishes, like Plan week on the plan screen */}
      {page && !empty && notAdded.length > 0 && (
        <Button
          aria-label="Add dishes"
          title="Add dishes"
          onClick={() => setAdding(true)}
          className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 size-14 rounded-full p-0 shadow-lg [&_svg]:size-7!"
        >
          <Plus />
        </Button>
      )}

      <Sheet open={adding} onOpenChange={setAdding}>
        <SheetContent side="bottom" className="max-h-[88svh] gap-3 overflow-y-auto rounded-t-[20px] px-4 pt-2 pb-0">
          <div aria-hidden="true" className="mx-auto h-1 w-9 shrink-0 rounded-full bg-border" />
          <SheetTitle className="sr-only">Add dishes</SheetTitle>
          <DishPicker
            dishes={notAdded}
            empty={false}
            inSheet
            onAdd={(items) => {
              list.picks.add(items)
              setAdding(false)
            }}
            onCancel={() => setAdding(false)}
          />
        </SheetContent>
      </Sheet>
    </div>
  )
}

/** One line of the list. leaving: collapses away (after it was ticked and crossed out). */
function ItemRow({ row, done, leaving = false, onTick }: { row: { name: string; qty: string }; done: boolean; leaving?: boolean; onTick: () => void }) {
  return (
    <div
      className={cn(
        'grid transition-[grid-template-rows,opacity] duration-300 ease-out motion-reduce:transition-none',
        leaving ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100',
      )}
    >
      <div className="overflow-hidden">
        <label className="flex min-h-14 cursor-pointer items-center gap-3 border-b px-4 py-2">
          {foodIcon(row.name) ? (
            <img src={foodIcon(row.name)} alt="" loading="lazy" className={cn('size-9 shrink-0 object-contain transition-opacity', done && 'opacity-50')} />
          ) : (
            hasFoodPhotos() && <span aria-hidden="true" className="size-9 shrink-0" />
          )}
          <span className="flex min-w-0 flex-1 flex-col">
            <span className={cn('text-sm font-medium transition-colors', done && 'text-muted-foreground line-through')}>{row.name}</span>
            {row.qty && <span className={cn('text-xs text-muted-foreground', done && 'line-through')}>{row.qty}</span>}
          </span>
          <Checkbox
            checked={done}
            onCheckedChange={onTick}
            aria-label={done ? `Put ${row.name} back on the list` : `Got ${row.name}`}
            className="size-5 [&_svg]:size-4!"
          />
        </label>
      </div>
    </div>
  )
}

const whenText = (d: ShoppingDish) => `${shortDay(d.date)} ${dayNum(d.date)} · ${d.slot.toLowerCase()}`

/** The dishes on the list as cards in a panel that folds away; × takes a dish (and its ingredients) off. */
function AddedDishes({ dishes, onRemove }: { dishes: ShoppingDish[]; onRemove: (id: number) => void }) {
  const [open, setOpen] = useState(true)
  return (
    <section aria-label="Dishes on the list" className="flex flex-col rounded-xl border bg-card py-2">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex min-h-11 items-center gap-2.5 px-4 text-left"
      >
        <span className="text-[15px] font-medium">Dishes</span>
        <Badge variant="secondary">{dishes.length}</Badge>
        <ChevronUp className={cn('ml-auto size-4 text-muted-foreground transition-transform', !open && 'rotate-180')} />
      </button>
      {open && (
        <div className="flex snap-x gap-3 overflow-x-auto px-4 pt-2 pb-1">
          {dishes.map((d) => (
            <div key={d.entryId} className="flex w-[74%] max-w-[300px] shrink-0 snap-start items-center gap-3 rounded-xl border bg-background p-2 pr-2.5">
              <Photo src={d.photo} className="size-13 rounded-[10px]" />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="line-clamp-2 text-sm leading-snug font-medium">{d.name}</span>
                <span className="truncate text-xs text-muted-foreground">{whenText(d)}</span>
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Take ${d.name} off the shopping list`}
                onClick={() => onRemove(d.entryId)}
                className="size-9 shrink-0 rounded-full bg-muted text-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-4 text-foreground" strokeWidth={2.5} />
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

/** Choose dishes of the plan, and in each dish's drop-down the ingredients to buy. */
function DishPicker({
  dishes,
  empty,
  onAdd,
  onCancel,
  inSheet = false,
}: {
  dishes: ShoppingDish[]
  empty: boolean
  inSheet?: boolean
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
      <div
        className={cn(
          'sticky z-10 -mx-1 flex gap-2 bg-card/95 px-1 py-2 backdrop-blur',
          inSheet ? 'bottom-0 pb-[max(0.75rem,env(safe-area-inset-bottom))]' : 'bottom-[calc(4.25rem+env(safe-area-inset-bottom))] md:bottom-0',
        )}
      >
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

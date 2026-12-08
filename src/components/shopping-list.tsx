import { useState } from 'react'
import { Check, Copy } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { useShopping } from '@/api'
import { cn } from '@/lib/utils'

export function useShoppingList(start?: string, exclude: number[] = [], end?: string) {
  const shopping = useShopping(start, exclude, end)
  const [off, setOff] = useState<Set<string>>(() => new Set())
  const toggle = (key: string) =>
    setOff((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  const groups = shopping.data?.groups ?? []
  const lines = groups.flatMap((g) =>
    g.items
      .filter((i) => !off.has(`${g.name}|${i.name}`))
      .map((i) => (i.qty ? `${i.name} ${i.qty}` : i.name)),
  )
  return { ...shopping, groups, off, toggle, lines }
}

type ListState = ReturnType<typeof useShoppingList>

export function ShoppingList({ list }: { list: ListState }) {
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

  // Keep showing the previous list while an update loads, so it doesn't flicker on each toggle.
  if (list.loading && !list.data) return <p className="text-sm text-muted-foreground">Loading the shopping list…</p>
  if (list.error) return <p className="text-sm text-destructive">{list.error}</p>
  if (!list.groups.length) return <p className="text-sm text-muted-foreground">No recipes planned this week yet.</p>

  return (
    <div className="flex flex-col gap-4">
      {list.groups.map((group) => (
        <section key={group.name} className="flex flex-col">
          <h3 className="mb-1 text-sm font-semibold">{group.name}</h3>
          {group.items.map((item) => {
            const key = `${group.name}|${item.name}`
            const on = !list.off.has(key)
            return (
              <label key={key} className="flex min-h-10 cursor-pointer items-center gap-3">
                <Checkbox checked={on} onCheckedChange={() => list.toggle(key)} />
                <span className={cn('flex-1 text-sm', !on && 'text-muted-foreground line-through')}>
                  {item.name}
                </span>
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
      <p className="text-center text-xs text-muted-foreground">
        Paste into a Keep checklist: each line becomes an item.
      </p>
    </div>
  )
}

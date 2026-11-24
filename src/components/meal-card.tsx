import { useState } from 'react'
import { ArrowRightLeft, ChevronDown, ShoppingCart, UtensilsCrossed, Wheat } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { WeekMeal } from '@/api'
import { cn } from '@/lib/utils'

function Photo({ src }: { src?: string }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return (
      <div className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <UtensilsCrossed className="size-5" />
      </div>
    )
  }
  return <img src={src} alt="" onError={() => setFailed(true)} className="size-14 shrink-0 rounded-lg object-cover" />
}

/** Cart toggle: grey = ingredients go on the shopping list (default); faded and crossed out = left out. */
function ShoppingToggle({ name, onList, onToggle }: { name: string; onList: boolean; onToggle: () => void }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-pressed={onList}
      aria-label={onList ? `Remove ${name} from the shopping list` : `Add ${name} to the shopping list`}
      title={onList ? 'On the shopping list. Click to leave it out' : 'Not on the shopping list. Click to add it'}
      onClick={onToggle}
      className={cn('relative', onList ? 'text-muted-foreground' : 'text-muted-foreground/45')}
    >
      <ShoppingCart />
      {!onList && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-1/2 h-0.5 w-5 -translate-x-1/2 -translate-y-1/2 -rotate-45 rounded-full bg-current"
        />
      )}
    </Button>
  )
}

export function MealCard({
  meal,
  onList,
  onToggleList,
}: {
  meal: WeekMeal
  onList: boolean
  onToggleList: () => void
}) {
  return (
    <Card size="sm" className="h-[84px] flex-row items-center gap-3 bg-card py-0 pr-1.5 pl-3 shadow-xs">
      <Photo src={meal.photo} />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
        <span
          className={cn(
            'text-sm leading-snug font-medium [overflow-wrap:anywhere]',
            meal.side ? 'line-clamp-1' : 'line-clamp-2',
          )}
        >
          {meal.name}
        </span>
        {meal.side && (
          <Button
            variant="outline"
            size="xs"
            className="-ml-0.5 max-w-full min-w-0 shrink rounded-full bg-transparent font-normal text-muted-foreground"
            aria-label={`Change side, now ${meal.side}`}
          >
            <Wheat className="text-amber-700/70" data-icon="inline-start" />
            <span className="truncate">{meal.side}</span>
            <ChevronDown data-icon="inline-end" />
          </Button>
        )}
        <span className="text-xs text-muted-foreground">{meal.slot}</span>
      </div>
      <div className="flex shrink-0 items-center">
        <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={`Swap ${meal.name}`}>
          <ArrowRightLeft />
        </Button>
        {meal.isRecipe && <ShoppingToggle name={meal.name} onList={onList} onToggle={onToggleList} />}
      </div>
    </Card>
  )
}

import { useState } from 'react'
import { ArrowRightLeft, ChevronDown, Clock, ShoppingCart, Snowflake, UtensilsCrossed } from 'lucide-react'

import { useMealActions } from '@/components/actions'
import { Button } from '@/components/ui/button'
import type { WeekMeal } from '@/api'
import { cn } from '@/lib/utils'

type Role = 'batch' | 'freezer'
const BADGE = {
  sm: 'size-4 -right-1 -bottom-1 [&_svg]:size-[9px]',
  md: 'size-5 -right-[5px] -bottom-[5px] [&_svg]:size-[11px]',
  lg: 'size-[22px] -right-[5px] -bottom-[5px] [&_svg]:size-3',
}

/**
 * How a dish gets onto the table, as a round badge on the photo's bottom-right corner (canvas v12, option 1):
 * Batch cook = orange clock, on the day a batch is first eaten; Freezer = blue snowflake, a batch dish from the freezer.
 */
function RoleBadge({ role, size }: { role: Role; size: keyof typeof BADGE }) {
  const batch = role === 'batch'
  return (
    <span
      role="img"
      aria-label={batch ? 'Batch cook' : 'Freezer'}
      title={batch ? 'Batch cook' : 'Freezer'}
      className={cn(
        'absolute flex items-center justify-center rounded-full text-white ring-2 ring-background',
        batch ? 'bg-orange-600' : 'bg-sky-600',
        BADGE[size],
      )}
    >
      {batch ? <Clock strokeWidth={2.4} /> : <Snowflake strokeWidth={2.4} />}
    </span>
  )
}

export function Photo({
  src,
  className,
  role,
  badge = 'md',
  wide,
}: {
  src?: string
  className: string
  role?: Role
  badge?: keyof typeof BADGE
  wide?: boolean // the photo spans the full width of its card (week map v5)
}) {
  const [failed, setFailed] = useState(false)
  const image =
    !src || failed ? (
      <div className={cn('flex shrink-0 items-center justify-center bg-muted text-muted-foreground', className)}>
        <UtensilsCrossed className="size-5" />
      </div>
    ) : (
      <img src={src} alt="" onError={() => setFailed(true)} className={cn('shrink-0 object-cover', className)} />
    )
  if (!role) return image
  return (
    <span className={cn('relative shrink-0', wide ? 'flex w-full' : 'inline-flex')}>
      {image}
      <RoleBadge role={role} size={badge} />
    </span>
  )
}

/** Cart toggle: grey = the dish is on the shopping list; faded and crossed out = not on it (the default since 23 Dec 2026). */
function ShoppingToggle({
  name,
  onList,
  onToggle,
  className,
}: {
  name: string
  onList: boolean
  onToggle: () => void
  className: string
}) {
  return (
    <Button
      variant="ghost"
      aria-pressed={onList}
      aria-label={onList ? `Remove ${name} from the shopping list` : `Add ${name} to the shopping list`}
      title={onList ? 'On the shopping list. Click to leave it out' : 'Not on the shopping list. Click to add it'}
      onClick={onToggle}
      className={cn('relative p-0', className, onList ? 'text-muted-foreground' : 'text-muted-foreground/45')}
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

/**
 * One planned meal. Leftovers look like any other dish (dish name and photo), they just have no cart,
 * because nothing needs buying. The swap arrows always sit at the far right, so they line up.
 * size "grid": desktop day-by-meal grid. size "list": phone cards, a bit roomier.
 */
export function MealCard({
  meal,
  date,
  onList,
  onToggleList,
  size,
}: {
  meal: WeekMeal
  date: string
  onList: boolean
  onToggleList: () => void
  size: 'grid' | 'list'
}) {
  const actions = useMealActions()
  const grid = size === 'grid'
  const action = grid ? 'size-9' : 'h-11 w-10'
  return (
    <div
      className={cn(
        'flex items-center rounded-xl border bg-card shadow-xs',
        grid ? 'h-[68px] gap-3 pr-1.5 pl-2.5' : 'h-20 gap-3.5 pr-1 pl-3.5',
      )}
    >
      <Photo src={meal.photo} role={meal.role} className={grid ? 'size-12 rounded-[10px]' : 'size-13 rounded-[10px]'} />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
        <span className="max-w-full truncate text-sm leading-snug font-medium">{meal.name}</span>
        {meal.side && (
          <div className="flex w-full min-w-0 items-center gap-2">
            {meal.side && (
              <Button
                variant="outline"
                size="xs"
                className="-ml-0.5 w-fit max-w-full min-w-0 shrink rounded-full bg-transparent font-normal text-muted-foreground"
                aria-label={`Change side, now ${meal.side}`}
                onClick={() => actions.side(date, meal.slot, meal.name, meal.side)}
              >
                <span className="truncate">{meal.side}</span>
                <ChevronDown data-icon="inline-end" />
              </Button>
            )}
          </div>
        )}
      </div>
      <div className="flex shrink-0 items-center">
        {meal.isRecipe ? (
          <ShoppingToggle name={meal.name} onList={onList} onToggle={onToggleList} className={action} />
        ) : (
          <span aria-hidden="true" className={action} />
        )}
        <Button
          variant="ghost"
          className={cn('p-0 text-muted-foreground', action)}
          aria-label={`Swap ${meal.name}`}
          onClick={() => actions.swap(date, meal.slot, meal.name)}
        >
          <ArrowRightLeft />
        </Button>
      </div>
    </div>
  )
}

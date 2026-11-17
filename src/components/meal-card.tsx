import { useState } from 'react'
import { ArrowRightLeft, ChevronDown, UtensilsCrossed, Wheat } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import type { WeekMeal } from '@/api'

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

export function MealCard({ meal }: { meal: WeekMeal }) {
  return (
    <Card size="sm" className="h-[84px] flex-row items-center gap-3 bg-card px-3 py-0 shadow-sm">
      <Photo src={meal.photo} />
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
        <span className="line-clamp-2 text-[15px] leading-tight font-medium [overflow-wrap:anywhere]">{meal.name}</span>
        {meal.side && (
          <Button
            variant="outline"
            size="xs"
            className="max-w-full min-w-0 shrink rounded-full"
            aria-label={`Change side, now ${meal.side}`}
          >
            <Wheat className="text-amber-700" data-icon="inline-start" />
            <span className="truncate">{meal.side}</span>
            <ChevronDown data-icon="inline-end" />
          </Button>
        )}
      </div>
      <Button variant="ghost" size="icon" className="text-muted-foreground" aria-label={`Swap ${meal.name}`}>
        <ArrowRightLeft />
      </Button>
    </Card>
  )
}

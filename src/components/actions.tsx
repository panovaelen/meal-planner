import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'

import {
  apiFetch,
  apiPost,
  dayMonth,
  FULL_DAYS,
  refreshData,
  slotKey,
  weekday,
  type MealSlot,
  type RecipeOption,
  type SwapOptions,
} from '@/api'
import { Photo } from '@/components/meal-card'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

// Swap a dish, change a side, clear a day. Each opens a pop-up (desktop) or a drawer (phone),
// and saves straight to Mealie when you pick something.

type Target = { date: string; slot: MealSlot; name: string }
type Open =
  | ({ kind: 'swap'; dayOnly?: boolean } & Target)
  | ({ kind: 'side'; side?: string } & Target)
  | ({ kind: 'clear' } & Target)

type Actions = {
  swap: (date: string, slot: string, name: string, dayOnly?: boolean) => void
  side: (date: string, slot: string, name: string, side?: string) => void
  clear: (date: string, slot: string, name: string) => void
}
const ActionsContext = createContext<Actions>({ swap: () => {}, side: () => {}, clear: () => {} })
export const useMealActions = () => useContext(ActionsContext)

const when = (t: Target) => `${FULL_DAYS[weekday(t.date)]} ${dayMonth(t.date)} · ${t.slot.charAt(0).toUpperCase() + t.slot.slice(1)}`

function OptionList({ options, current, onPick, busy }: { options: RecipeOption[]; current?: string; onPick: (o: RecipeOption) => void; busy: boolean }) {
  // The whole list scrolls inside the pop-up or drawer. When the server says which dishes fit this meal,
  // they come first under "Fits this meal", the rest under "Also possible".
  return (
    <div className="flex flex-col gap-1.5">
      {options.map((o, i) => {
        const isCurrent = !!current && o.name.toLowerCase() === current.toLowerCase()
        const heading =
          o.fits === true && i === 0
            ? 'Fits this meal'
            : o.fits === false && (i === 0 || options[i - 1].fits !== false)
              ? 'Also possible'
              : null
        return (
          <div key={o.recipeId} className="flex flex-col gap-1.5">
          {heading && <p className={cn('px-1 text-xs font-medium text-muted-foreground', i > 0 && 'pt-2')}>{heading}</p>}
          <button
            type="button"
            disabled={busy || isCurrent}
            onClick={() => onPick(o)}
            className={cn(
              'flex min-h-14 items-center gap-3 rounded-xl border px-2.5 py-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default',
              isCurrent && 'border-primary/50 bg-primary/5',
            )}
          >
            <Photo src={o.photo} className="size-10 rounded-lg" />
            <span className="flex-1 text-sm font-medium">{o.name}</span>
            {o.kind && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{o.kind}</span>}
            {isCurrent && <Check className="size-4 text-primary" />}
          </button>
          </div>
        )
      })}
    </div>
  )
}

function SwapPanel({ t, onDone }: { t: Extract<Open, { kind: 'swap' }>; onDone: () => void }) {
  const [data, setData] = useState<SwapOptions | null>(null)
  const [scope, setScope] = useState<'run' | 'day'>(t.dayOnly ? 'day' : 'run')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    apiFetch<SwapOptions>(`/api/swap/options?date=${t.date}&slot=${t.slot}`).then(setData, (e: Error) => setError(e.message))
  }, [t.date, t.slot])
  const pick = async (o: RecipeOption) => {
    setBusy(true)
    setError(null)
    try {
      await apiPost('/api/swap', { date: t.date, slot: t.slot, recipeId: o.recipeId, scope })
      refreshData()
      onDone()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <>
      <div>
        <p className="text-xs text-muted-foreground">{when(t)}</p>
        <p className="mt-0.5 text-sm">
          {t.name ? (
            <>
              Instead of <span className="font-medium">{t.name}</span>
            </>
          ) : (
            'Choose a dish for this meal'
          )}
        </p>
      </div>
      {/* The cook day of a multi-day dish: swap it everywhere, or only here (the next day then becomes the cook day) */}
      {data && data.cookDayOf > 1 && !t.dayOnly && (
        <div role="radiogroup" aria-label="Which days" className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
          {(
            [
              ['run', `All ${data.cookDayOf} days`],
              ['day', 'This day only'],
            ] as const
          ).map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={scope === v}
              onClick={() => setScope(v)}
              className={cn('h-9 rounded-[9px] text-sm', scope === v ? 'bg-background font-semibold shadow-xs' : 'text-muted-foreground')}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {!data && !error && <p className="text-sm text-muted-foreground">Finding dishes…</p>}
      {data && !data.options.length && <p className="text-sm text-muted-foreground">No other dishes fit this meal.</p>}
      {data && <OptionList options={data.options} onPick={pick} busy={busy} />}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </>
  )
}

function SidePanel({ t, onDone }: { t: Extract<Open, { kind: 'side' }>; onDone: () => void }) {
  const [options, setOptions] = useState<RecipeOption[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    apiFetch<{ options: RecipeOption[] }>(`/api/side/options?slot=${t.slot}`).then((d) => setOptions(d.options), (e: Error) => setError(e.message))
  }, [t.slot])
  const pick = async (o: RecipeOption) => {
    setBusy(true)
    setError(null)
    try {
      await apiPost('/api/side', { date: t.date, slot: t.slot, recipeId: o.recipeId })
      refreshData()
      onDone()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <>
      <div>
        <p className="text-xs text-muted-foreground">{when(t)}</p>
        <p className="mt-0.5 text-sm">
          Side for <span className="font-medium">{t.name}</span>, on every day it is eaten
        </p>
      </div>
      {!options && !error && <p className="text-sm text-muted-foreground">Loading sides…</p>}
      {options && <OptionList options={options} current={t.side} onPick={pick} busy={busy} />}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </>
  )
}

function ClearPanel({ t, onDone, onCancel }: { t: Extract<Open, { kind: 'clear' }>; onDone: () => void; onCancel: () => void }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const go = async () => {
    setBusy(true)
    try {
      await apiPost('/api/clear', { date: t.date, slot: t.slot })
      refreshData()
      onDone()
    } catch (e) {
      setError((e as Error).message)
      setBusy(false)
    }
  }
  return (
    <>
      <p className="text-sm">
        Remove <span className="font-medium">{t.name}</span> from {when(t).toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}? If it is the cook day, the dish
        moves to the next day.
      </p>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" className="h-10" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button variant="destructive" className="h-10" onClick={go} disabled={busy}>
          {busy ? 'Clearing…' : 'Clear'}
        </Button>
      </div>
    </>
  )
}

export function MealActionsProvider({ isDesktop, children }: { isDesktop: boolean; children: ReactNode }) {
  const [open, setOpen] = useState<Open | null>(null)
  const actions: Actions = {
    swap: (date, slot, name, dayOnly) => setOpen({ kind: 'swap', date, slot: slotKey(slot), name, dayOnly }),
    side: (date, slot, name, side) => setOpen({ kind: 'side', date, slot: slotKey(slot), name, side }),
    clear: (date, slot, name) => setOpen({ kind: 'clear', date, slot: slotKey(slot), name }),
  }
  const close = () => setOpen(null)
  const title =
    open?.kind === 'swap' ? (open.name ? 'Swap dish' : 'Plan this meal') : open?.kind === 'side' ? 'Change side' : 'Clear this day'
  const body =
    open?.kind === 'swap' ? (
      <SwapPanel key={`${open.date}${open.slot}`} t={open} onDone={close} />
    ) : open?.kind === 'side' ? (
      <SidePanel t={open} onDone={close} />
    ) : open?.kind === 'clear' ? (
      <ClearPanel t={open} onDone={close} onCancel={close} />
    ) : null

  return (
    <ActionsContext.Provider value={actions}>
      {children}
      {isDesktop ? (
        <Dialog open={!!open} onOpenChange={(o) => !o && close()}>
          <DialogContent className="max-w-[440px] gap-4 p-7">
            <DialogTitle>{title}</DialogTitle>
            {body}
          </DialogContent>
        </Dialog>
      ) : (
        <Sheet open={!!open} onOpenChange={(o) => !o && close()}>
          <SheetContent side="bottom" className="max-h-[88svh] gap-4 overflow-y-auto rounded-t-[20px] px-4 pt-2 pb-6">
            <div aria-hidden="true" className="mx-auto h-1 w-9 shrink-0 rounded-full bg-border" />
            <SheetTitle className="text-lg font-semibold">{title}</SheetTitle>
            {body}
          </SheetContent>
        </Sheet>
      )}
    </ActionsContext.Provider>
  )
}

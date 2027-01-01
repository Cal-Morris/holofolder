'use client';

// The asking-price field and verdict panel shared by the card check (Quick and Show mode) and the bundle check.
import { useEffect, useRef } from 'react';
import { parseAskingPrice, type DealCheck, type DealVerdict } from '@/lib/deal-check';

import type { DisplayCurrency } from '@/lib/pricing-region';

const DEAL_VERDICT_TONE: Record<DealVerdict, string> = {
  great: 'bg-emerald-600 text-white',
  good: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300',
  fair: 'bg-sky-500/15 text-sky-800 dark:text-sky-300',
  overpriced: 'bg-amber-500/20 text-amber-900 dark:text-amber-300',
  'walk-away': 'bg-red-600 text-white',
};

// While the phone's keyboard is up (html[data-keyboard-open], lib/keyboard-inset.ts) the full verdict in
// the scrolling area is usually pushed off screen, so it steps aside and a one-line copy pinned right
// above the asking field takes over. With the keyboard down the layout is the usual one.
const HIDE_WHILE_TYPING = '[html[data-keyboard-open]_&]:hidden';
const SHOW_WHILE_TYPING = 'hidden [html[data-keyboard-open]_&]:flex';

/** Footer controls (action buttons) that step aside while the phone's keyboard is up. */
export const DEAL_HIDE_WHILE_TYPING = HIDE_WHILE_TYPING;

function dealDiffText(deal: DealCheck, money: (amount: number) => string) {
  return `${deal.diffPct === 0 ? 'At market' : `${Math.abs(deal.diffPct)}% ${deal.diffPct < 0 ? 'under' : 'over'}`} · ${deal.diffAmount < 0 ? '−' : '+'}${money(Math.abs(deal.diffAmount))}`;
}

/** One-line verdict pinned above the asking field, shown only while the phone's keyboard is up. */
export function PinnedDealVerdict({
  deal,
  money,
  emptyText,
  testId = 'deal-verdict-pinned',
}: {
  deal: DealCheck | null;
  money: (amount: number) => string;
  emptyText: string;
  testId?: string;
}) {
  return (
    <div
      className={`mb-2 ${SHOW_WHILE_TYPING} min-h-10 items-center justify-between gap-2 rounded-xl px-3 py-1.5 ${deal ? DEAL_VERDICT_TONE[deal.verdict] : 'border-border/70 border border-dashed'}`}
      role="status"
      aria-live="polite"
      data-testid={testId}
      data-verdict={deal?.verdict ?? ''}
    >
      {deal ? (
        <>
          <span className="truncate text-base font-black">{deal.label}</span>
          <span className="shrink-0 text-sm font-bold tabular-nums">{dealDiffText(deal, money)}</span>
        </>
      ) : (
        <span className="text-muted-foreground truncate text-xs">{emptyText}</span>
      )}
    </div>
  );
}

// oxlint-disable-next-line react-doctor/no-multi-comp -- the keypad's verdict, pinned verdict and price field are one UI, imported together by quick-card-check and quick-bundle
export function DealVerdictPanel({
  deal,
  money,
  emptyText,
  testId = 'deal-verdict',
}: {
  deal: DealCheck | null;
  money: (amount: number) => string;
  emptyText: string;
  testId?: string;
}) {
  return (
    <div
      className={`${HIDE_WHILE_TYPING} rounded-2xl px-3 py-3 ${deal ? DEAL_VERDICT_TONE[deal.verdict] : 'border-border/70 border border-dashed'}`}
      role="status"
      aria-live="polite"
      data-testid={testId}
      data-verdict={deal?.verdict ?? ''}
    >
      {deal ? (
        <>
          <div className="flex flex-wrap items-baseline justify-between gap-x-2">
            <span className="text-xl font-black">{deal.label}</span>
            <span className="text-sm font-bold tabular-nums" data-testid="deal-diff">
              {dealDiffText(deal, money)}
            </span>
          </div>
          <p className="text-sm font-semibold" data-testid="deal-pay-up-to">
            Pay up to {money(deal.payUpTo)}
          </p>
          {deal.notes.map((note) => (
            <p key={note} className="text-xs font-medium opacity-90">
              {note}
            </p>
          ))}
        </>
      ) : (
        <p className="text-muted-foreground text-sm">{emptyText}</p>
      )}
    </div>
  );
}

// oxlint-disable-next-line react-doctor/no-multi-comp -- the keypad's verdict, pinned verdict and price field are one UI, imported together by quick-card-check and quick-bundle
export function DealPriceInput({
  currency,
  value,
  onChange,
  label = 'Asking price',
  focusOnOpen = true,
}: {
  currency: DisplayCurrency;
  value: string;
  onChange: (next: string) => void;
  label?: string;
  focusOnOpen?: boolean;
}) {
  const invalid = Boolean(value && !parseAskingPrice(value, currency));
  const inputRef = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    if (!focusOnOpen) return;
    const frame = window.requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
    return () => window.cancelAnimationFrame(frame);
  }, [focusOnOpen]);
  return (
    <>
      <label className="border-border/70 bg-background focus-within:border-primary focus-within:ring-primary/30 mb-2 flex h-14 items-center gap-2 rounded-2xl border px-4 focus-within:ring-2">
        <span className="text-muted-foreground text-sm font-semibold">{label.replace(' price', '')}</span>
        <input
          ref={inputRef}
          aria-label={label}
          inputMode={currency === 'JPY' ? 'numeric' : 'decimal'}
          aria-invalid={invalid}
          enterKeyHint="done"
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            // "Done" closes the keyboard so the card actions come back into view.
            if (event.key === 'Enter') event.currentTarget.blur();
          }}
          placeholder={currency === 'JPY' ? '0' : '0.00'}
          className="min-w-0 flex-1 bg-transparent text-right text-2xl font-black tabular-nums outline-none"
        />
        <button
          type="button"
          aria-label="Done editing price"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => inputRef.current?.blur()}
          className={`bg-muted min-h-12 min-w-12 items-center justify-center rounded-xl px-2 text-sm font-semibold ${SHOW_WHILE_TYPING}`}
        >
          Done
        </button>
      </label>
      {invalid && (
        <p role="status" className="text-destructive text-sm">
          {currency === 'JPY'
            ? 'Enter a positive whole yen amount.'
            : 'Enter a positive amount with up to two decimal places.'}
        </p>
      )}
    </>
  );
}

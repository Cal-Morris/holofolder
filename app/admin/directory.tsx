'use client';
import { useState, type ReactNode } from 'react';
import { ChevronDown, Search, Users, Activity, BookOpen, Mail } from 'lucide-react';
import { atLimit, directory, matches, ukDate, type Account } from './growth';

const groups = [
  ['all', 'All collectors', Users],
  ['week', 'Edited in 7 days', Activity],
  ['limit', 'At free limit', BookOpen],
  ['ready', 'Offer eligible', Mail],
] as const;

export default function Directory({ rows, details }: { rows: Account[]; details: Record<string, ReactNode> }) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('recent');
  const [segment, setSegment] = useState('all');
  const [limit, setLimit] = useState(10);
  const visible = directory(rows, query, segment, sort);
  return (
    <section aria-label="Collectors" className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-4">
        {groups.map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            aria-pressed={segment === key}
            onClick={() => setSegment(key === segment ? 'all' : key)}
            className="border-border/70 bg-card aria-pressed:bg-highlight aria-pressed:text-background rounded-2xl border p-3 text-left transition-colors sm:p-5"
          >
            <span className="flex items-center justify-between gap-1 text-xs font-medium sm:text-sm">
              {label}
              <Icon className="size-4 opacity-75" />
            </span>
            <span className="mt-2 block text-3xl font-semibold tabular-nums">
              {rows.filter((r) => matches(r, key)).length}
            </span>
          </button>
        ))}
      </div>
      <div className="holo-tile border-border/60 overflow-hidden rounded-2xl border">
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <h2 className="text-lg font-semibold">
            Collectors{' '}
            <span className="text-muted-foreground text-sm font-normal" aria-live="polite">
              {visible.length} of {rows.length}
            </span>
          </h2>
          <div className="flex w-full flex-wrap gap-2 text-sm md:w-auto">
            <label className="border-border bg-background flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border px-3 md:min-w-64">
              <Search className="text-muted-foreground size-4" />
              <input
                type="search"
                className="min-w-0 flex-1 text-base"
                aria-label="Find collector or binder"
                placeholder="Email or binder"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
            <select
              className="border-border bg-background min-h-11 rounded-xl border px-2"
              aria-label="Sort collectors"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
            >
              <option value="recent">Last edit</option>
              <option value="busy">Most edits</option>
              <option value="new">Newest</option>
            </select>
          </div>
        </div>
        <div className="text-muted-foreground bg-muted/60 hidden grid-cols-[minmax(0,1fr)_12rem_6rem_6rem_1rem] gap-4 px-5 py-3 text-xs font-medium md:grid">
          <span>Collector</span>
          <span>Last edit · UK</span>
          <span>Binders</span>
          <span>Edits · 30d</span>
        </div>
        {visible.slice(0, limit).map((r) => (
          <details key={r.user_id} className="group border-border/60 border-t text-sm">
            <summary className="hover:bg-muted/40 grid min-h-16 cursor-pointer list-none grid-cols-[minmax(0,1fr)_auto_1rem] items-center gap-x-2 gap-y-1 p-4 md:grid-cols-[minmax(0,1fr)_12rem_6rem_6rem_1rem] md:gap-4 md:px-5 [&::-webkit-details-marker]:hidden">
              <span className="flex min-w-0 items-center gap-3">
                <span className="bg-highlight-surface text-highlight hidden size-10 shrink-0 place-items-center rounded-full font-semibold uppercase sm:grid">
                  {r.email.slice(0, 2)}
                </span>
                <span className="min-w-0">
                  <strong className="block truncate font-semibold" title={r.email}>
                    {r.email}
                  </strong>
                  <span className="text-muted-foreground text-xs">
                    {r.plan}
                    {atLimit(r) ? ' · At limit' : ''}
                    {r.eligible ? ' · Offer eligible' : ''}
                  </span>
                </span>
              </span>
              <span className="text-muted-foreground col-span-3 row-start-2 text-xs tabular-nums md:col-span-1 md:row-auto md:text-sm">
                <span className="md:hidden">{r.last_edit ? 'Last edit · ' : ''}</span>
                {ukDate(r.last_edit)}
                {r.last_edit && <span className="md:hidden"> UK</span>}
              </span>
              <span className="hidden tabular-nums md:block">{r.binders}</span>
              <span className="text-right font-semibold tabular-nums md:text-left">
                {r.edits}
                <span className="text-muted-foreground block text-xs font-normal md:hidden">edits · 30d</span>
              </span>
              <ChevronDown className="size-4 group-open:rotate-180" />
            </summary>
            {details[r.user_id]}
          </details>
        ))}
        {visible.length > limit && (
          <button
            type="button"
            className="border-border text-highlight w-full border-t p-4 text-sm font-semibold"
            onClick={() => setLimit((n) => n + 10)}
          >
            Show more collectors ({visible.length - limit} remaining)
          </button>
        )}
        {!visible.length && (
          <p className="text-muted-foreground p-6 text-center text-sm">No collectors match this selection.</p>
        )}
      </div>
    </section>
  );
}

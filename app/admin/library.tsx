'use client';
import { useState, useTransition } from 'react';
import { BookOpen, ChevronDown } from 'lucide-react';
import Image from 'next/image';
import { Button } from '@/components/ui/button';
import { readBinder } from './read-binder';
import type { BinderSummary, Pocket } from './growth';

function Binder({ book, owner }: { book: BinderSummary; owner: string }) {
  const [page, setPage] = useState(0);
  const [slots, setSlots] = useState<Pocket[] | null>(null);
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  function load(n: number) {
    start(async () => {
      const result = await readBinder(owner, book.id, n).catch(() => null);
      setSlots(result);
      setPage(n);
    });
  }
  const pages = Math.ceil(book.slots / 24);
  return (
    <div className="bg-background border-border/70 rounded-xl border">
      <button
        type="button"
        className="flex min-h-14 w-full items-center gap-3 p-3 text-left"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open);
          if (!open && !slots && !pending) load(0);
        }}
      >
        <BookOpen className="text-highlight size-5 shrink-0" />
        <span className="min-w-0 flex-1">
          <strong className="block wrap-anywhere">{book.name}</strong>
          <span className="text-muted-foreground text-xs">
            {book.kind !== 'binder' ? 'Custom storage · ' : ''}
            {book.placed} placed · {book.slots} slots · {book.wanted} wanted
          </span>
          <span className="bg-muted mt-1.5 block h-1 overflow-hidden rounded-full">
            <span
              className="bg-highlight block h-full"
              style={{ width: (book.slots ? (100 * book.placed) / book.slots : 0) + '%' }}
            />
          </span>
        </span>
        <ChevronDown className={open ? 'size-4 rotate-180' : 'size-4'} />
      </button>
      {open && (
        <div className="p-3 pt-0" aria-live="polite">
          {pending ? (
            <p>Loading slots…</p>
          ) : !slots ? (
            <Button variant="outline" onClick={() => load(page)}>
              Retry loading slots
            </Button>
          ) : (
            <>
              {pages > 1 && (
                <div className="mb-3 flex items-center justify-between text-xs">
                  <Button variant="outline" disabled={!page} onClick={() => load(page - 1)}>
                    Previous
                  </Button>
                  {page + 1} / {pages}
                  <Button variant="outline" disabled={page + 1 >= pages} onClick={() => load(page + 1)}>
                    Next
                  </Button>
                </div>
              )}
              {!slots.length && <p>No slots on this page.</p>}
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {slots.map((s) => (
                  <div key={s.position} className="min-w-0 text-xs">
                    <div className="bg-muted relative grid aspect-[5/7] place-items-center overflow-hidden rounded-lg">
                      {s.image ? (
                        <Image
                          unoptimized
                          fill
                          sizes="(max-width: 640px) 30vw, 160px"
                          src={s.image}
                          alt={s.name}
                          className="object-contain"
                        />
                      ) : (
                        <span className="p-1 text-center wrap-anywhere">{s.name}</span>
                      )}
                    </div>
                    <p className="mt-1 truncate font-medium" title={s.name}>
                      {s.name}
                    </p>
                    <p className="text-muted-foreground">
                      #{s.position + 1} · {s.state}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
export default function Library({ books, owner }: { books: BinderSummary[]; owner: string }) {
  return (
    <section className="space-y-2">
      <h3 className="font-semibold">Owned collections · Read only</h3>
      {books.length ? (
        books.map((book) => <Binder key={book.id} book={book} owner={owner} />)
      ) : (
        <p>No collections owned.</p>
      )}
    </section>
  );
}

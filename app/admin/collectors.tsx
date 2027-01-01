import { Mail } from 'lucide-react';
import Library from './library';
import Directory from './directory';
import { ukDate, type Account } from './growth';
import { Button } from '@/components/ui/button';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllRows } from '@/lib/supabase/fetch-all-rows';
import { footer, offerFor } from './offer';
import { sendOffer } from './send';

const labels: Record<string, string> = {
  'inventory.assign': 'Card assignments',
  'inventory.setFinish': 'Finish changes',
  'inventory.removeOwned': 'Marked unowned',
  'inventory.bulk': 'Bulk inventory edits',
  'slots.bulk': 'Bulk slot edits',
  'slots.move': 'Slot moves',
  'slots.layout': 'Layout edits',
  'collection.create': 'Collection creations',
};
function Person({ row: r }: { row: Account }) {
  const offer = offerFor(r);
  const enabled = process.env.VERCEL_ENV === 'production' && !!process.env.FEEDBACK_RESEND_API_KEY;
  return (
    <div className="bg-muted/40 grid gap-5 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold wrap-anywhere">{r.email}</p>
          <p className="text-muted-foreground text-xs">
            Joined {ukDate(r.joined, false)} · {r.week} edits in 7 days · {r.days} active days (30d)
          </p>
        </div>
        {r.email && (
          <Button asChild variant="outline" className="min-h-11">
            <a href={`mailto:${r.email.split('@').map(encodeURIComponent).join('@')}`} aria-label={`Email ${r.email}`}>
              <Mail aria-hidden="true" /> Email
            </a>
          </Button>
        )}
      </div>
      <Library books={r.library} owner={r.user_id} />
      <div className="grid gap-4 md:grid-cols-2">
        <div>
          <h3 className="mb-2 font-semibold">Edits in the last 30 days</h3>
          {!r.edits && <p className="text-muted-foreground">No edits during this period.</p>}
          <dl>
            {Object.entries(r.actions)
              .sort((a, b) => b[1] - a[1])
              .map(([key, n]) => (
                <div key={key} className="flex justify-between">
                  <dt>{labels[key] ?? key}</dt>
                  <dd>{n}</dd>
                </div>
              ))}
          </dl>
        </div>
        <div>
          <h3 className="mb-2 font-semibold">Personalised offer</h3>
          {r.contacted && (
            <p>
              Last offer · {ukDate(r.contacted)} UK · {r.accepted ? 'Accepted by Resend' : 'Unconfirmed, check Resend'}
            </p>
          )}
          {r.eligible ? (
            <form
              className="space-y-3"
              action={sendOffer.bind(null, r.user_id, r.email, r.binders, r.allowance, r.plan, r.contacted)}
              key={r.contacted ?? 'first'}
            >
              <label className="block">
                Subject
                <input
                  name="subject"
                  required
                  maxLength={150}
                  defaultValue={offer.subject}
                  className="border-input bg-background mt-1 w-full rounded-xl border p-3 text-base"
                />
              </label>
              <p>Hi,</p>
              <label className="block">
                Offer
                <textarea
                  name="body"
                  required
                  maxLength={3000}
                  rows={7}
                  defaultValue={offer.text}
                  placeholder="Write your offer and its terms"
                  className="border-input bg-background mt-1 w-full rounded-xl border p-3 text-base"
                />
              </label>
              <p className="text-muted-foreground wrap-anywhere whitespace-pre-line">{footer}[personal link]</p>
              <Button disabled={!enabled}>{r.contacted ? 'Send another offer' : 'Send offer'}</Button>
              {!enabled && <p>Sending requires production email credentials.</p>}
            </form>
          ) : (
            <p className="text-muted-foreground">Unavailable for personalised offers</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default async function Collectors() {
  const db = createAdminClient();
  const { data, error } = await fetchAllRows<Account>((from, to) =>
    db.rpc('admin_growth').order('user_id').range(from, to),
  );
  if (error) return <p role="alert">Collector activity unavailable.</p>;
  return (
    <Directory
      rows={data}
      details={Object.fromEntries(data.map((r) => [r.user_id, <Person key={r.user_id} row={r} />]))}
    />
  );
}

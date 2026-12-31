import { Mail, Users } from 'lucide-react';
import AnalyticsPanel from '@/components/analytics/panel';
import { Button } from '@/components/ui/button';
import { createAdminClient } from '@/lib/supabase/admin';
import { fetchAllRows } from '@/lib/supabase/fetch-all-rows';
import { offerFor, type Collector } from './offer';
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
function Person({ row: r }: { row: Collector }) {
  const offer = offerFor(r);
  const free = r.plan === 'Free';
  const enabled = process.env.VERCEL_ENV === 'production' && !!process.env.FEEDBACK_RESEND_API_KEY;
  return (
    <details className="border-border/60 border-t py-3 text-sm">
      <summary className="cursor-pointer wrap-anywhere">
        <strong>{r.email}</strong> · {r.edits} edits
        <span className="text-muted-foreground block">
          {r.plan} · {r.days} active days · {r.week} edits in 7 days
        </span>
        {free && r.binders >= r.allowance && (
          <span className="font-medium">At binder limit{r.eligible ? ' · ' : null}</span>
        )}
        {r.eligible && <span className="text-highlight">Ready to review</span>}
      </summary>
      <div className="mt-3 space-y-2">
        {r.email && (
          <Button asChild variant="outline" className="min-h-11">
            <a href={`mailto:${r.email.split('@').map(encodeURIComponent).join('@')}`} aria-label={`Email ${r.email}`}>
              <Mail aria-hidden="true" /> Email
            </a>
          </Button>
        )}
        <p>
          Last edit {new Date(r.last_edit).toLocaleString('en-GB', { timeZone: 'Europe/London' })} UK · {r.binders}{' '}
          binders owned
        </p>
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
        {r.contacted ? (
          <p>
            {r.template} · {new Date(r.contacted).toLocaleDateString('en-GB')} ·{' '}
            {r.accepted ? 'Accepted by Resend' : 'Unconfirmed, check Resend'}
          </p>
        ) : r.eligible ? (
          <form className="space-y-3" action={sendOffer.bind(null, r.user_id, r.email, r.binders, r.allowance)}>
            <h3 className="font-semibold">{offer.subject}</h3>
            <p className="wrap-anywhere whitespace-pre-line">{offer.text}[personal link]</p>
            <Button disabled={!enabled}>Send to this collector</Button>
            {!enabled && <p>Sending requires production email credentials.</p>}
          </form>
        ) : (
          <p className="text-muted-foreground">Unavailable for personalised offers</p>
        )}
      </div>
    </details>
  );
}

export default async function Collectors() {
  const db = createAdminClient();
  const { data, error } = await fetchAllRows<Collector>((from, to) =>
    db.rpc('admin_collectors').order('edits', { ascending: false }).order('user_id').range(from, to),
  );
  if (error) return <p role="alert">Collector activity unavailable.</p>;
  const free = data.filter((r) => r.plan === 'Free');
  return (
    <AnalyticsPanel
      icon={Users}
      title="Most active collectors"
      note="Last 30 days by edits. Bulk changes count once. Expand an account for details."
    >
      <p className="mb-3 text-sm">
        {free.length} free · {free.filter((r) => r.binders >= r.allowance).length} at binder limit ·{' '}
        {data.filter((r) => r.eligible).length} eligible for email
      </p>
      {data.length ? data.map((r) => <Person key={r.user_id} row={r} />) : <p>No edits recorded.</p>}
    </AnalyticsPanel>
  );
}

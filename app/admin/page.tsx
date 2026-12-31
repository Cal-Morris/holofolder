import FounderInbox from './founder';
import Collectors from './collectors';
import { Suspense } from 'react';
import { Activity, Users, BookOpen, ChartColumn, Mail } from 'lucide-react';
import AnalyticsPanel from '@/components/analytics/panel';
import { Button } from '@/components/ui/button';
import { requireAdmin } from '@/lib/server/feedback';
import { createAdminClient } from '@/lib/supabase/admin';
import { invitation, sendInvitations, sendingIssue } from './send';

export const metadata = { title: 'Holo Folder admin', robots: { index: false, follow: false } };

function Counts({ values }: { values: Record<string, number> }) {
  return (
    <dl className="grid grid-cols-3 gap-2">
      {Object.entries(values).map(([label, value]) => (
        <div key={label}>
          <dt className="text-muted-foreground text-xs">{label}</dt>
          <dd className="text-2xl font-semibold tabular-nums">{value.toLocaleString('en-GB')}</dd>
        </div>
      ))}
    </dl>
  );
}

async function Overview() {
  const adminId = await requireAdmin();
  const db = createAdminClient();
  const [{ data: s, error }, candidates, contacts] = await Promise.all([
    db.rpc('admin_overview', { admin_id: adminId }),
    db.rpc('feedback_candidates').limit(10),
    db
      .from('feedback_contacts')
      .select('message_id,feedback,claimed_at,replied_at')
      .not('claimed_at', 'is', null)
      .order('replied_at', { ascending: false, nullsFirst: false }),
  ]);
  if (error || !s) return <p role="alert">Stats are unavailable. Try again later.</p>;
  const list = contacts.data ?? [];
  const issue = sendingIssue();
  return (
    <>
      <header>
        <h1 className="text-2xl font-semibold">Holo Folder</h1>
        <p className="text-muted-foreground text-sm">
          Updated {new Date(s.asOf).toLocaleString('en-GB', { timeZone: 'Europe/London' })} UK · Database{' '}
          {(s.bytes / 1e6).toFixed(1)} MB
        </p>
      </header>
      <AnalyticsPanel
        icon={Activity}
        title="Active users"
        note="Estimated from sign-ins, session refreshes and collection edits. Background refreshes can count."
      >
        <Counts values={{ '24 hours': s.daily, '7 days': s.weekly, '30 days': s.monthly }} />
      </AnalyticsPanel>
      <Suspense fallback={<p>Loading collectors…</p>}>
        <Collectors />
        <FounderInbox />
      </Suspense>
      <AnalyticsPanel icon={Users} title="Signups">
        <Counts values={{ '7 days': s.signups, '30 days': s.monthlySignups, 'All accounts': s.accounts }} />
      </AnalyticsPanel>
      <AnalyticsPanel icon={BookOpen} title="Binders" note={s.shared + ' shared binders · Excludes custom storage.'}>
        <Counts values={{ Binders: s.binders, 'Cards placed': s.cards, 'Wanted slots': s.wanted }} />
      </AnalyticsPanel>
      <AnalyticsPanel icon={ChartColumn} title="Feature use" note="Last 30 days. Each bulk edit counts once.">
        <table className="w-full text-right text-sm tabular-nums">
          <thead className="text-muted-foreground">
            <tr>
              <th className="text-left">Feature</th>
              <th>Users</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {s.features.map((f: { label: string; users: number; actions: number }) => (
              <tr className="border-border/60 border-t" key={f.label}>
                <td className="py-2 text-left">{f.label}</td>
                <td>{f.users}</td>
                <td>{f.actions}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!s.features.length && <p>No recorded edits.</p>}
      </AnalyticsPanel>
      <AnalyticsPanel
        icon={Mail}
        title="Feedback"
        note="Confirmed free accounts that opted in, signed up at least 7 days ago and have been inactive for 7 days. One invite per account."
      >
        {candidates.error || contacts.error ? (
          <p>Feedback unavailable.</p>
        ) : (
          <div className="space-y-4">
            <Counts
              values={{
                'Next batch': candidates.data.length,
                Sent: list.filter((r) => r.message_id).length,
                Replies: list.filter((r) => r.feedback).length,
              }}
            />
            {list.some((r) => !r.message_id) && (
              <p role="alert">Some deliveries are unconfirmed. Check Resend before retrying.</p>
            )}
            {issue && <p className="text-muted-foreground text-sm wrap-anywhere">{issue}</p>}
            <details>
              <summary className="min-h-10 cursor-pointer font-medium">Review invitation</summary>
              <p className="mb-3 text-sm whitespace-pre-line">{invitation}</p>
              <form
                action={sendInvitations.bind(
                  null,
                  candidates.data.map((r: { user_id: string }) => r.user_id),
                )}
              >
                <Button variant="outline" disabled={!!issue || !candidates.data.length}>
                  Send {candidates.data.length} {candidates.data.length === 1 ? 'invitation' : 'invitations'}
                </Button>
              </form>
            </details>
            {list.map(
              (r) =>
                r.feedback && (
                  <blockquote
                    className="border-border border-l-2 pl-3 text-sm wrap-anywhere whitespace-pre-wrap"
                    key={r.claimed_at}
                  >
                    {r.feedback}
                  </blockquote>
                ),
            )}
          </div>
        )}
      </AnalyticsPanel>
    </>
  );
}
export default function AdminPage() {
  return (
    <main className="safe-area-top safe-area-bottom mx-auto max-w-xl px-4">
      <div className="space-y-4 py-6">
        <Suspense fallback={<p>Loading…</p>}>
          <Overview />
        </Suspense>
      </div>
    </main>
  );
}

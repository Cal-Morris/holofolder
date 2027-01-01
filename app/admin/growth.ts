import type { Collector } from './offer';
export type BinderSummary = { id: string; name: string; kind: string; slots: number; placed: number; wanted: number };
export type Account = Omit<Collector, 'last_edit'> & {
  manual_status?: 'Opted in' | 'No personalised opt-in' | 'Unavailable' | 'Unsubscribed';
  joined: string;
  last_edit: string | null;
  library: BinderSummary[];
};
export type Pocket = { position: number; name: string; state: string; image?: string };
export const atLimit = (r: Account) => r.plan === 'Free' && r.binders >= r.allowance;
export function matches(r: Account, segment: string) {
  switch (segment) {
    case 'week':
      return r.week > 0;
    case 'limit':
      return atLimit(r);
    case 'ready':
      return r.eligible;
    default:
      return true;
  }
}
export function directory(rows: Account[], query: string, segment: string, sort: string) {
  const term = query.trim().toLowerCase();
  return rows
    .filter(
      (r) =>
        matches(r, segment) &&
        (!term || r.email.toLowerCase().includes(term) || r.library.some((b) => b.name.toLowerCase().includes(term))),
    )
    .sort((a, b) => {
      const recent = (b.last_edit ? Date.parse(b.last_edit) : 0) - (a.last_edit ? Date.parse(a.last_edit) : 0);
      if (sort === 'busy') return b.edits - a.edits || recent;
      if (sort === 'new') return Date.parse(b.joined) - Date.parse(a.joined);
      return recent;
    });
}
export function ukDate(value: string | null, time = true) {
  return value
    ? new Date(value).toLocaleString('en-GB', {
        timeZone: 'Europe/London',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        ...(time ? { hour: '2-digit', minute: '2-digit' } : {}),
      })
    : 'No recorded edits';
}

'use client';

import { useEffect } from 'react';
import { createClient } from '@/lib/supabase/client';
import { SHOW_SESSION_EVENT } from '@/lib/show-session';
import {
  SHOW_PURCHASE_COLUMNS,
  syncShowPurchases,
  type ShowPurchaseRemote,
  type ShowPurchaseRow,
  type ShowPurchaseStore,
} from '@/lib/show-purchase-sync';
import { notifyShowChange } from '@/hooks/use-show-session';

const SHOW_MODE_POLL_MS = 60_000;
const LOCAL_CHANGE_DELAY_MS = 400;

function supabaseRemote(ownerUserId: string, signal: AbortSignal): ShowPurchaseRemote {
  const table = () => createClient().from('show_purchases');
  return {
    async insert(rows) {
      for (let start = 0; start < rows.length; start += 100) {
        // oxlint-disable-next-line react-doctor/async-await-in-loop -- bound the request size and keep only one batch in flight
        const { error } = await table()
          .upsert(rows.slice(start, start + 100), { onConflict: 'owner_user_id,client_id', ignoreDuplicates: true })
          .abortSignal(signal);
        if (error) throw error;
      }
    },
    async remove(clientIds) {
      for (let start = 0; start < clientIds.length; start += 50) {
        // oxlint-disable-next-line react-doctor/async-await-in-loop -- bound the query string for a long offline queue
        const { error } = await table()
          .delete()
          .eq('owner_user_id', ownerUserId)
          .in('client_id', clientIds.slice(start, start + 50))
          .abortSignal(signal);
        if (error) throw error;
      }
    },
    async listSince(sinceIso) {
      const rows: ShowPurchaseRow[] = [];
      for (;;) {
        // oxlint-disable-next-line react-doctor/async-await-in-loop -- page from the previous response's unique client id
        const { data, error } = await table()
          .select(SHOW_PURCHASE_COLUMNS)
          .eq('owner_user_id', ownerUserId)
          .gte('bought_at', sinceIso)
          .gt('client_id', rows.at(-1)?.client_id ?? '')
          .order('client_id')
          .limit(500)
          .abortSignal(signal);
        if (error || !data) throw error ?? new Error('missing-show-page');
        rows.push(...data);
        if (data.length < 500) return rows;
      }
    },
  };
}

export function useShowPurchaseSync({
  store,
  isOnline,
  isShowModeOn,
}: {
  store: ShowPurchaseStore | null;
  isOnline: boolean;
  isShowModeOn: boolean;
}) {
  useEffect(() => {
    if (!store || !isOnline) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const schedule = (delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(run, delay);
    };
    const run = () => {
      if (signal.aborted) return;
      // Only one sender across tabs. A delayed add must finish before another tab can send its undo.
      const sync = async () => {
        if (signal.aborted) return;
        const timeout = AbortSignal.any([signal, AbortSignal.timeout(30_000)]);
        const result = await syncShowPurchases({
          remote: supabaseRemote(store.ownerUserId, timeout),
          store,
          active: () => !signal.aborted,
        });
        if (result.changed) notifyShowChange(true);
      };
      if (!navigator.locks) return;
      void navigator.locks.request(store.key, { signal }, sync).catch(() => {
        if (!signal.aborted) schedule(SHOW_MODE_POLL_MS);
      });
    };
    const soon = () => schedule(LOCAL_CHANGE_DELAY_MS);
    const onVisible = () => {
      if (document.visibilityState === 'visible') run();
    };
    run();
    window.addEventListener(SHOW_SESSION_EVENT, soon);
    window.addEventListener('online', run);
    document.addEventListener('visibilitychange', onVisible);
    const poll = isShowModeOn ? setInterval(onVisible, SHOW_MODE_POLL_MS) : undefined;
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener(SHOW_SESSION_EVENT, soon);
      window.removeEventListener('online', run);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [isOnline, isShowModeOn, store]);
}

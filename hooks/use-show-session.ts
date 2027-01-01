'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { toast } from '@/components/ui/toast';
import { getOfflineStore } from '@/lib/offline-store/kv';
import { SHOW_SESSION_EVENT, clearedShowSession, emptyShowSession, type ShowSession } from '@/lib/show-session';
import { showPurchaseStore, type ShowPurchaseStore } from '@/lib/show-purchase-sync';
import type { CollectionNavigationScope } from '@/lib/collection-navigation';

const empty = emptyShowSession(0);
const refreshEvent = 'binderdex:show-refresh';
export const ShowSessionContext = createContext({ session: empty, clear: () => {} });
export const useShowSession = () => useContext(ShowSessionContext);

// Notifications carry no purchase data. Only local edits trigger an upload, never a remote refresh.
export function notifyShowChange(remote = false) {
  window.dispatchEvent(new Event(remote ? refreshEvent : SHOW_SESSION_EVENT));
  try {
    const channel = new BroadcastChannel(SHOW_SESSION_EVENT);
    channel.postMessage('refresh');
    channel.close();
  } catch {
    // A background tab also refreshes on focus.
  }
}

export function useScopedShowSession(scope?: CollectionNavigationScope) {
  const account = scope?.accountUserId;
  const owner = scope?.ownerUserId;
  const store = useMemo(() => {
    const db = getOfflineStore();
    return db && account && owner ? showPurchaseStore(db, account, owner) : null;
  }, [account, owner]);
  const [loaded, setLoaded] = useState<{ store: ShowPurchaseStore; session: ShowSession } | null>(null);
  useEffect(() => {
    if (!store) return;
    let sequence = 0;
    let warnedAboutSync = false;
    const refresh = () => {
      const request = ++sequence;
      void store.read(Date.now()).then(
        ({ session, queue }) => {
          if (sequence !== request) return;
          setLoaded({ store, session });
          if (queue.length && !navigator.locks && !warnedAboutSync) {
            warnedAboutSync = true;
            toast('Show purchases are saved here. Update this browser to sync them to your account.', 'error');
          }
        },
        () => {
          if (sequence === request) toast('Couldn’t read this show’s tally on this device.', 'error');
        },
      );
    };
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(SHOW_SESSION_EVENT);
    if (channel) channel.onmessage = refresh;
    window.addEventListener(SHOW_SESSION_EVENT, refresh);
    window.addEventListener(refreshEvent, refresh);
    window.addEventListener('focus', refresh);
    refresh();
    return () => {
      sequence++;
      channel?.close();
      window.removeEventListener(SHOW_SESSION_EVENT, refresh);
      window.removeEventListener(refreshEvent, refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [store]);
  const clear = useCallback(() => {
    if (!store) return;
    const now = Date.now();
    void store
      .update(now, ({ queue }) => ({ session: clearedShowSession(now), queue }))
      .then(
        () => notifyShowChange(),
        () => toast('Couldn’t clear the tally. Your purchases are unchanged.', 'error'),
      );
  }, [store]);
  const session = loaded && loaded.store === store ? loaded.session : empty;
  const value = useMemo(() => ({ session, clear }), [session, clear]);
  return { value, store };
}

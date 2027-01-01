'use client';

import { useCallback, useEffect, useRef } from 'react';
// oxlint-disable-next-line react-doctor/no-flush-sync -- view changes must commit before the animation or snapshot starts.
import { flushSync } from 'react-dom';

export function useNavigationTransition(reducedMotion: boolean) {
  const active = useRef<{ cancel: () => void } | null>(null);
  useEffect(() => () => active.current?.cancel(), []);

  return useCallback(
    (element: HTMLElement | null, update: () => void, direction?: 'left' | 'right') => {
      active.current?.cancel();
      active.current = null;
      // React's preference update may still be pending on the first click.
      if (direction || !element || reducedMotion || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        update();
        return;
      }

      // Keep the binder at full opacity. Only dock view changes crossfade.
      if (!document.startViewTransition) {
        flushSync(update);
        const animation = element.animate([{ opacity: 0.85 }, { opacity: 1 }], {
          duration: 180,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        });
        active.current = { cancel: () => animation.cancel() };
        return;
      }

      const root = document.documentElement;
      root.dataset.binderMotion = 'tab';
      element.style.viewTransitionName = 'binder-content';
      let cancelled = false;
      const clear = () => {
        element.style.viewTransitionName = '';
        delete root.dataset.binderMotion;
      };
      // oxlint-disable-next-line react-doctor/no-document-start-view-transition -- imperative transition with cancel and skip; <ViewTransition> can't supersede a navigation mid-capture.
      const transition = document.startViewTransition(async () => {
        // A skipped transition still runs its callback; never apply a superseded navigation.
        if (!cancelled) {
          flushSync(update);
          // Rendering is paused during snapshot capture; yield a task for lazy content, not a frame.
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
        }
      });
      void transition.ready.catch(() => {});
      const current = {
        cancel: () => {
          cancelled = true;
          transition.skipTransition();
          clear();
        },
      };
      active.current = current;
      void transition.finished
        .finally(() => {
          if (active.current === current) {
            clear();
            active.current = null;
          }
        })
        .catch(() => {});
    },
    [reducedMotion],
  );
}

'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

const BOTTOM_VAR = '--top-banner-bottom';

/**
 * Reserve a row above the binder controls, including their safe-area padding.
 * Card sheets use the measured bottom edge. Other overlays can cover the banner.
 */
export function TopBannerSlot({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const element = ref.current;
    if (!element || typeof document === 'undefined') return;
    const root = document.documentElement;
    const publish = () => {
      root.style.setProperty(BOTTOM_VAR, `${Math.ceil(element.getBoundingClientRect().bottom + 6)}px`);
    };
    publish();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(publish) : null;
    observer?.observe(element);
    return () => {
      observer?.disconnect();
      root.style.removeProperty(BOTTOM_VAR);
    };
  }, []);

  return (
    <div
      ref={ref}
      data-top-banner-slot
      className="pointer-events-none relative z-30 flex shrink-0 justify-center px-3 pt-[calc(var(--top-inset)+0.25rem)] [&+nav]:pt-0"
    >
      {children}
    </div>
  );
}

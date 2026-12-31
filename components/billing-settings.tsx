'use client';
import { useBillingContext } from '@/hooks/use-billing';
import { Button } from '@/components/ui/button';
import { OptionRow } from '@/components/ui/option-row';
import { launchOfferActive, launchOfferCoupon, planChoice, type BillingPlan } from '@/lib/billing';
import { useEffect, useState } from 'react';
import { useTrackCollectorEvent } from '@/components/collector-funnel';
import { cn } from '@/lib/utils';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' });

export function BillingSettings({
  signedIn,
  onSignIn,
  now,
  className,
}: {
  signedIn: boolean;
  onSignIn: () => void;
  now?: number;
  className?: string;
}) {
  const billing = useBillingContext();
  const [withCode, setWithCode] = useState(false);
  const [plan, setPlan] = useState<BillingPlan>('month');
  // Read once per mount; the server decides the real discount at checkout anyway.
  const [mountedAt] = useState(() => Date.now());
  const track = useTrackCollectorEvent();
  const accountId =
    // oxlint-disable-next-line react-doctor/no-event-handler -- records that a free account viewed the plan, once it is known
    signedIn && billing?.canManage && billing.access?.tier === 'free' ? billing.access.ownerUserId : null;
  useEffect(() => {
    if (accountId) void track('upgrade_viewed', accountId);
  }, [accountId, track]);
  if (!billing) return null;
  const { access, busy } = billing;
  const at = now ?? mountedAt;
  const offer = launchOfferActive(at);
  const blocked = busy || billing.loading;
  const choice = (option: BillingPlan) => planChoice(option, Boolean(launchOfferCoupon(option, withCode, at)));
  const plans: BillingPlan[] =
    access?.source === 'subscription'
      ? ['lifetime']
      : ['month', 'year', ...(billing.lifetimeAvailable ? (['lifetime'] as const) : [])];
  const selected = plans.includes(plan) ? plan : plans[0];
  const showPicker =
    signedIn &&
    billing.canManage &&
    access?.source !== 'perpetual' &&
    (access?.source !== 'subscription' || billing.lifetimeAvailable);
  const picker = (
    <div className="space-y-2">
      {withCode ? (
        <p className="text-muted-foreground text-xs">
          Enter your code at checkout. A code replaces the launch offer on monthly and lifetime; annual keeps it.
        </p>
      ) : null}
      {plans.map((option) => (
        <OptionRow
          key={option}
          {...choice(option)}
          selected={selected === option}
          disabled={blocked}
          onClick={() => setPlan(option)}
        />
      ))}
      <Button className="min-h-11 w-full" disabled={blocked} onClick={() => void billing.checkout(selected, withCode)}>
        {selected === 'lifetime' && access?.source === 'subscription' ? 'Buy lifetime' : 'Upgrade to Premium'}
      </Button>
      <p className="text-muted-foreground text-center text-xs">
        {selected === 'lifetime'
          ? 'Upgrading charges you once at checkout.'
          : `Your subscription starts at checkout and renews automatically every ${selected === 'month' ? 'month' : 'year'} until cancelled. Cancel online in Settings → Plan → Manage billing before your next renewal.`}
      </p>
      <div className="flex flex-wrap justify-center gap-x-1">
        {offer ? (
          <Button variant="ghost" className="min-h-9 text-xs" disabled={blocked} onClick={() => setWithCode(!withCode)}>
            {withCode ? 'Use the launch offer instead' : 'Have a creator code?'}
          </Button>
        ) : null}
        {access?.source !== 'subscription' && billing.hasBillingAccount ? (
          <Button variant="ghost" className="min-h-9 text-xs" disabled={blocked} onClick={() => void billing.portal()}>
            Manage existing billing
          </Button>
        ) : null}
      </div>
    </div>
  );
  return (
    <section
      aria-label="Holo Folder plan"
      className={cn('border-border bg-card space-y-3 rounded-2xl border p-4', className)}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <h3 className="font-bold">
          {access?.source === 'perpetual'
            ? 'Lifetime access'
            : access?.source === 'trial'
              ? 'Free 7-day Premium trial'
              : access?.tier === 'paid'
                ? 'Holo Folder Premium'
                : 'Unlock Holo Folder'}
        </h3>
        {offer && showPicker ? (
          <span className="border-border/50 bg-background/70 text-muted-foreground shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-[0.12em] uppercase">
            50% off
          </span>
        ) : null}
      </div>
      {access?.source === 'perpetual' ? (
        <>
          <p className="text-muted-foreground text-sm">
            All features, forever. Your existing account is fully unlocked, with no subscription needed.
          </p>
          {billing.subscriptionActive && billing.canManage ? (
            <p className="text-sm">
              Your subscription is still active. Cancel it in Manage billing so you aren&apos;t charged again.
            </p>
          ) : null}
        </>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">
            Unlimited cards, binders, custom layouts, partner mode and sold prices.
          </p>
          {access?.source === 'trial' ? (
            <p className="text-sm">
              Your trial ends {day(access.trialEndsAt!)}
              {access.grantedUntil ? `, then invite rewards keep Premium until ${day(access.grantedUntil)}` : ''}. The
              trial is free and never charges you.
            </p>
          ) : access?.source === 'grant' ? (
            <p className="text-sm">
              Free Premium from invites until {day(access.grantedUntil!)}. This is free and never charges you.
            </p>
          ) : access?.tier === 'paid' ? (
            <p className="text-sm">
              Paid access until {access.paidThrough ? day(access.paidThrough) : 'your next renewal'}.
            </p>
          ) : access ? (
            <p className="text-sm">
              {access.cardLimit === null
                ? 'Unlimited cards and wanted cards.'
                : `${access.savedCardCount} of ${access.cardLimit} free entries saved across your binders, including wanted cards.`}{' '}
              {Number.isFinite(access.freeBinderLimit) &&
                `${access.freeBinderLimit} free ${access.freeBinderLimit === 1 ? 'binder' : 'binders'}.`}
            </p>
          ) : (
            <p className="text-sm">Sign in to check your free allowance.</p>
          )}
          {!signedIn ? (
            <Button className="min-h-11 w-full" onClick={onSignIn}>
              Sign in to upgrade
            </Button>
          ) : !billing.canManage ? (
            <p className="text-sm">Your collection owner manages this plan.</p>
          ) : access?.source === 'subscription' ? (
            <div className="space-y-2">
              <Button className="min-h-11 w-full" disabled={busy} onClick={() => void billing.portal()}>
                Manage billing or cancel subscription
              </Button>
              {billing.lifetimeAvailable ? (
                <>
                  {picker}
                  <p className="text-muted-foreground text-xs">
                    Buying lifetime doesn&apos;t cancel your subscription. Cancel it in Manage billing afterwards.
                  </p>
                </>
              ) : null}
            </div>
          ) : (
            picker
          )}
        </>
      )}
      {billing.hasBillingAccount && (access?.source === 'perpetual' || !billing.canManage) ? (
        <Button className="min-h-11 w-full" disabled={busy} onClick={() => void billing.portal()}>
          Manage my existing billing
        </Button>
      ) : null}
      {billing.loading && signedIn ? (
        <p role="status" className="text-sm">
          Checking your plan…
        </p>
      ) : null}
      {billing.error ? (
        <p role="status" className="text-muted-foreground text-sm">
          {billing.error}
        </p>
      ) : null}
    </section>
  );
}

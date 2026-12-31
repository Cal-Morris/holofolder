# Collector activity and offers

Open /app/admin online with the confirmed admin account. The growth centre lists non-anonymous accounts with email addresses. Last edit is the latest recorded collection change by that person, including edits to shared collections. Sign-ins and background refreshes appear only in the separate activity estimate. Search by email or collection name, sort by last edit, 30-day edit count or signup date, or select a summary count to filter the list.

Expand a collector to see their owned binders and custom storage. Select a binder to read 24 slots at a time. The numbers are slot positions, not physical pages. The view shows placed cards and slot targets with catalog artwork where available. It does not enable sharing, impersonate the owner or allow changes. Migration 156 restricts both reads to the service role and each page request verifies the signed-in admin and matches both owner and binder. A bulk edit counts once. Active days use UK dates. Binder counts belong to the actor. Premium includes trials and grants. Edits measure engagement, not purchase intent. There is no public API or offline copy.

Expand an account to review its activity and any eligible offer. A confirmed free owner needs an edit in the last seven days and either three active days in 30 or at least the configured binder limit. The latter gets the binder template. Other eligible owners get the price history template. A prior feedback invitation or reply excludes the account. Marketing consent recorded before the personalisation disclosure does not qualify. The account can unsubscribe in email preferences or via the link in each message.

Review the recipient and text before sending. Production uses FEEDBACK_RESEND_API_KEY and TRIAL_EMAIL_FROM. Migration 154 rechecks eligibility, address, template and binder counts when reserving one offer per account. An unconfirmed reservation stays blocked. Check Resend before investigating a failure. Provider acceptance does not prove delivery or an upgrade. The activity breakdown covers the last 30 days. Delivery references remain in feedback_contacts until account deletion.

## UK subscription readiness

The free trial ends without payment. Keep its automated notice free of promotions. The [2026 regulations](https://www.legislation.gov.uk/uksi/2026/1275/made) take effect on 1 January 2027. The [government guidance](https://assets.publishing.service.gov.uk/media/6b198c6032c9f5eec411ecb6/subscription-contracts-rules-guidance.pdf) covers new in-scope subscriptions from that date. Verify the live checkout, durable contract confirmation, renewal reminders, online cancellation and acknowledgement, and initial and qualifying renewal cooling-off notices and refunds. Test monthly and annual subscriptions and discounted first periods separately. Confirm the published privacy notice describes activity use and objections. Do not treat a Stripe portal link alone as evidence that these steps work.

## Founder replies

Collectors request one reply in Feedback and marketing emails. These requests are separate from discount feedback and marketing consent. Under Founder replies in admin, expand the request and write a plain-text response. Answer only the question unless the collector also requested an offer. The composer relies on you to check the wording. It does not generate a discount or change billing.

Migration 155 limits each verified account to one current request. The service-only claim checks the original address, request type, expiry and reservation before sending. Unsubscribing withdraws pending offers. A claim without a provider ID requires a Resend check. Requests stop appearing after 14 days. The question and delivery reference remain until the collector clears the request or deletes their account. No public API or offline storage.

## Direct email

Expand a collector and choose **Email** to open a blank draft in your default mail app for account or support correspondence. This works independently of marketing preferences. Check the sending account before sending. Drafts and delivery stay in your mail app. Use the offer controls for promotions.

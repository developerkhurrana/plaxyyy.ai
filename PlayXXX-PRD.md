# Product requirements • AI character studio

Draft 1.1 · 13 December 2026 · Responsive web · Product and engineering

## 1. Product decision

Give an adult creator a quick way to discover a fictional character template, customize it, generate a private image and turn that image into a short clip. Pilot SpicyAPI with Qwen Image 2.1 Turbo and P-Video 2 Pro. Launch 480p and 768p only after testing. Defer HotAPI and 1080p until demand justifies a second prepaid balance. The main product test is whether a first-time visitor can save a result they like before needing help.

**First release** includes Explore, a template editor, image and video generation, private Collection, prepaid credits and moderation tools. Use original branding, licensed assets and independently written templates. Defer community publishing, external photo uploads, recurring billing and multi-scene stories until the core workflow is reliable.

## 2. Reference evidence and limits

| Public evidence | What it establishes |
|---|---|
| [Explore](https://playxxx.ai/) | Adult entry notice, fictional image and video creation, Explore, Drama, Collection, likes and filters including Trending, New, Talk, Blend, Premium and Picture |
| [Privacy](https://playxxx.ai/privacy) | Guest generation persistence across reloads, uploads, media delivery, accounts and hosted checkout |
| [Terms](https://playxxx.ai/terms) | Purchased and promotional credits, memberships and possible charges for provider-billed failures |

The following requirements are proposed product decisions. The competitor’s underlying models, signed-in offers, conversion rates and template-specific prices remain unknown. This design returns credits for unsuccessful jobs and restricts references to approved synthetic assets.

### Competitor benchmark • 13 December 2026

The [PlayXXX Custom editor](https://playxxx.ai/create) displayed these guest quotes. The founder reported paying ₹400 for 400 credits. At that rate each quoted credit costs ₹1. Membership discounts change the comparison.

| Custom output | Credits for 5 seconds | Credits for 10 seconds |
|---|---:|---:|
| 480p | 100 | 200 |
| 720p | 200 | 400 |
| 1080p | 400 | 800 |

Image-to-image showed 25 credits. The guest membership panel displayed the following one-time offers without automatic renewal.

| Plan | Displayed monthly equivalent | Diamonds per month |
|---|---:|---:|
| Basic, one month | $9.99 | 600 |
| Pro, one month | $29.99 | 2,500 |
| Basic, 12 months paid upfront | $5.00 | 1,200 |
| Pro, 12 months paid upfront | $16.67 | 5,000 |

If one diamond buys one credit and the full allowance is used, annual Pro works out to about ₹30 per five-second 480p clip at ₹90/USD. Our proposed ₹25 price saves about 17% against that scenario and 75% against the reported pack. Avoid blanket savings claims.

## 3. First session

1. A visitor passes the adult access check and opens Explore. Show no sensitive previews before clearance.
2. They select a portrait card, inspect its sample and choose **Use template**. The studio opens with editable defaults.
3. They change the setting, select 9:16 and see the exact credit cost. Eligible guests receive one image trial.
4. They submit once. A progress card survives a refresh. They can browse while waiting.
5. The completed image opens privately. They can download, edit a copy or choose **Animate**. For paid video, ask them to sign in and preserve the image and draft.
6. If their balance is short, show the deficit and smallest sufficient pack. Return from checkout to the draft. Require a fresh click to spend credits.
7. The completed clip appears beside its source in Collection. It is never automatically published.

## 4. MVP screens and acceptance criteria

| Screen | Required behavior | Acceptance test |
|---|---|---|
| Entry | Show 18+ restriction, AI disclosure, terms, privacy and exit. Enforce eligibility server-side. | An uncleared direct link cannot fetch protected media or submit jobs. |
| Explore | Discover and Liked views, Trending, New, Picture and Video filters, paginated cards with sample, title, format and starting cost. | Returning from a card preserves position and filters. Liking twice toggles the saved state. Empty results offer Reset. |
| Template detail | Show a labeled sample, allowed edits, output formats, estimated wait and cost. | A disabled template cannot start a new job. Existing results remain accessible. |
| Studio | Offer blank prompt or template, fictional adult character, style, setting, ratio and mode. Support 1:1, 4:5 and 9:16 where available. Default to 5 seconds at 480p. Offer 10 seconds and 768p as explicit upgrades. | Invalid combinations are disabled. Changing an option refreshes the quote. A stale price prompts reconfirmation. |
| Activity | Show queued, processing, checking, ready, rejected or failed with plain-language recovery. | Refresh restores the same job. A timeout shows pending reconciliation until resolved. |
| Collection | Private grid with image/video filters, preview, download, reuse settings, animate and confirmed deletion. | A second account cannot list or retrieve the first account’s assets. Deleting a pending job discards any late output. |
| Account | Email sign-in, guest claim, balance, transaction history, export and account deletion. | Claiming a guest session twice transfers each asset once and never duplicates trial credit. |
| Checkout | Display currency, total, credits, expiry and refund terms before hosted payment. | A browser redirect alone grants nothing. Repeated verified payment events grant credits once. |
| Admin | Role-restricted template publishing, pricing versions, job lookup, abuse reports, model pause and audited credit adjustments. | Support sees job metadata by default. Each adjustment records actor, reason and amount. |

### Interaction design

On mobile, use a two-column discovery grid, bottom navigation and a sticky Generate button showing cost. Open controls in a bottom sheet and preserve the draft on dismissal. On desktop, place controls beside the preview with recent jobs below. Use muted previews on intent, visible keyboard focus, reduced-motion support and text labels for status. Never show invented progress percentages.

## 5. Generation and billing rules

- Compute quotes on the server from model, mode, resolution, duration and pricing version. Expire quotes after five minutes. Allow one active guest job and two per member initially.
- Validate access, input safety, template availability and quote. In one database transaction, reserve credits, create the job and enqueue an outbox record. Reject insufficient funds before dispatch.
- A worker submits the job using the job ID as the provider request key where supported. Record the provider reference. If submission is uncertain, reconcile before retrying.
- Check the output before delivery. On success, store it privately and settle the reservation once. Release the reservation on rejection or terminal failure. A retry after failure requires a new user action.
- Accept only authenticated payment events matching the stored order, amount and currency. Deduplicate by event ID and enforce a single grant per order. Reconcile unresolved orders and jobs periodically.
- With 30 credits, a 25-credit video leaves five available. A simultaneous second request must fail. Terminal failure restores the original 30.

### Proposed retail prices and provider costs

Start with ₹100, ₹400 and ₹1,000 packs at one credit per rupee, without bonus credits. Keep paid credits separate from the single promotional image. Show the exact resolution and duration. A video quote assumes an existing image. Creating a new source image costs another 10 credits and requires separate confirmation.

| Output | Provider and model | API estimate | Retail credits | Margin after API cost only |
|---|---|---:|---:|---:|
| Image | SpicyAPI Qwen Image 2.1 Turbo | $0.014 / ₹1.26 | 10 | 87.4% |
| 480p · 5s | SpicyAPI P-Video 2 Pro | $0.05 / ₹4.50 | 25 | 82% |
| 480p · 10s | Same | $0.10 / ₹9.00 | 50 | 82% |
| 768p · 5s | Same | $0.125 / ₹11.25 | 50 | 77.5% |
| 768p · 10s | Same | $0.25 / ₹22.50 | 100 | 77.5% |
| 1080p · 5s, deferred | HotAPI MiniMax H3 | $0.20 / ₹18 | 100 | 82% |
| 1080p · 10s, deferred | Same | $0.40 / ₹36 | 200 | 82% |

Planning assumptions as of 13 December 2026 use ₹90/USD, [SpicyAPI image catalog rates](https://spicyapi.ai/models), [P-Video cost mode](https://spicyapi.ai/models/p-video-2-pro) and [HotAPI promotional pricing](https://hotapi.ai/en/pricing). Explicitly set resolution and cost mode on every request. Recheck the exact operation and current quote before enabling it. Quality parity is untested. Never silently substitute 768p for 720p or charge for an upgrade.

### Pilot funding and acceptance

The [SpicyAPI card minimum](https://docs.spicyapi.ai/docs/account-setup) is $25, approximately ₹2,250 before exchange fees and taxes. This funds a prepaid provider balance. Customers pay separately. Leave auto top-up off. Defer HotAPI’s $10 minimum. No purchase is authorized by this document.

1. Set a $5 pilot spending cap. Use 20 approved fictional character prompts to create 20 images. Animate each accepted image once at 480p and once at 768p for five seconds. At listed rates the full batch costs $3.78, leaving $1.22 within the cap for retests.
2. Record the actual debit, elapsed time, resolution, character consistency and motion defects. Require at least 16 usable results per 20 attempts in each mode and zero unsafe deliveries. Count failures in the denominator. Run separate ten-second checks before enabling longer clips.
3. Enforce the cap against settled spend plus active holds. Block new submissions when the provider balance cannot cover the estimate. Never charge the customer for a blocked dispatch. Keep an uncertain submission pending until reconciliation.
4. Recheck rates before release and daily thereafter. Pause a mode when its price is unknown or exceeds the approved ceiling. Require admin approval for a new price version.

### Margin test

A ₹400 pack buys 16 five-second 480p clips from existing images. At ₹4.50 each, API spend is ₹72 and ₹328 remains before other expenses. Four extra billed attempts raise spend to ₹90 and reduce that remainder to ₹310. [SpicyAPI billing](https://spicyapi.ai/pricing) generally releases failed jobs, but some refusals and successfully rendered unusable outputs can still cost money.

Target at least 60% contribution margin per mode. Deduct tax from collected revenue, then subtract provider spend including billed retries, payment fees, moderation, storage, delivery and allocated trial cost. Divide the remainder by net revenue. Count each expense once. At ₹25 net revenue, total variable cost must stay at or below ₹10. With 1.25 billed attempts per delivery, generation consumes ₹5.625 on average, leaving about ₹4.38 for other variable costs. Review actual costs before offering discounts.

## 6. Trust, privacy and operations

- Limit generation to clearly adult, fictional subjects. Block minors, ambiguous-age sexual content, coercion, real-person impersonation, intimate deepfakes and photorealistic human nudity. Apply input and output checks. Hold results if screening is unavailable.
- Allow animation only from eligible studio-generated images. Verify ownership and provenance on the server. Label delivered media as AI-generated.
- Use private object storage, short-lived download links and owner checks. Exclude prompts, signed links and media from analytics. Log privileged access.
- Proposed retention is 24 hours for unclaimed guest media and until deletion for members. Display the guest deadline. Revoke access on deletion, purge active copies within 24 hours and document backup expiry before launch.
- Provide a report action with case ID, restricted reviewer queue, quarantine, appeal and resolution history. Prioritize suspected underage or nonconsensual material immediately.
- Before accepting payments, confirm launch markets, age assurance, reporting obligations, provider permissions, payment acceptance and retention terms with qualified reviewers. Keep unsupported markets disabled.

## 7. Engineering handoff

**Suggested stack** — Next.js App Router and TypeScript, Tailwind, PostgreSQL with Supabase Auth, private object storage, a durable queue and a separate Node.js worker. Keep provider credentials and billing writes server-side. Use one provider adapter per model family with submit, status and cancellation where supported.

| Data group | Essential fields and constraints |
|---|---|
| principals, sessions | Guest or member ID, eligibility status, terms version, expiry, claimed-by ID |
| templates, template_versions, likes | Published version, sample asset, allowed controls, defaults, unique principal/template pair |
| quotes, jobs | Owner, version, cost, expiry, input snapshot, state, provider reference, unique owner/request key |
| provider_attempts | Job ID, attempt number, model, mode, quoted and settled USD microdollars, FX rate, status, timestamps and unique provider request ID |
| assets | Owner, source job, parent asset, private object key, moderation state, deletion time |
| orders, payment_events, ledger | Currency, amount in minor units, unique event ID, grant/hold/capture/release, unique business operation key |
| outbox, reports, audit_log | Retry count, next attempt, case status, actor, timestamp, reason |

### API contract

| Endpoint | Result |
|---|---|
| GET /api/templates?filter=new&cursor=… | Published cards and next cursor |
| POST /api/quotes | Quote ID, credits, expiry and supported settings |
| POST /api/jobs | Quote ID, prompt, optional source asset and Idempotency-Key return 202 with job ID. Duplicate requests return the original job. |
| GET /api/jobs/{id} | Owner-only status, recovery action and result ID when ready |
| GET /api/assets and DELETE /api/assets/{id} | Paginated collection and idempotent removal |
| POST /api/guest/claim | Bind current guest session to authenticated account once |
| POST /api/checkout and POST /api/webhooks/payment | Hosted checkout URL and independently verified payment processing |

Use 409 for expired quotes or insufficient balance with distinct error codes, 422 for invalid inputs and 429 for rate limits. Return 404 for unknown or inaccessible private resources. Poll active jobs with backoff and stop on terminal status.

## 8. Follow-on releases

These are proposed interpretations of reference labels.

| Feature | Scope | Done when |
|---|---|---|
| Talk | Add a typed line and licensed synthetic voice to a fictional character clip. | Preview voice and cost before rendering. Provide captions. |
| Blend | Combine an approved fictional character and an approved visual style. | The user can swap either input independently and reproduce the settings. |
| Drama | Arrange scenes using a saved character profile, edit dialogue and export an ordered sequence. | Re-rendering one scene preserves the others and charges only for that scene. |
| Premium | Offer monthly credits and exclusive templates. | Renewal, cancellation, failed payment and entitlement expiry pass sandbox tests. |

## 9. Delivery and launch gates

1. **Prototype** — Seed 12 original templates. Implement mobile discovery, editor, mocked jobs and Collection. Test the first session with five adults. Aim for four unaided completions.
2. **Image beta** — Connect one provider, screening, guest claims, storage and ledger. Verify retries, simultaneous requests, private access and deletion.
3. **Paid video beta** — Pass the capped pilot and margin tests in section 5. Enable animation, checkout, reconciliation and support tools. Simulate duplicate events, provider outages, delayed callbacks and interrupted checkout.
4. **Release** — Enable approved markets gradually. Pause paid generation on any confirmed duplicate charge, private media exposure or moderation bypass.

### Measurement

Track template_opened, quote_shown, job_submitted, job_delivered, asset_downloaded, checkout_started and payment_confirmed with pseudonymous IDs and format. Record no raw creative inputs.

| Metric | Definition | Initial target |
|---|---|---|
| Activation | Eligible new visitors receiving a first result in the same session | ≥30% |
| Delivery reliability | Delivered jobs divided by accepted jobs after input screening | ≥95% per mode |
| Time to result | Submission to usable asset, including queue and screening | p95 ≤90 seconds image, ≤5 minutes video |
| Paid conversion | First-time activated users purchasing within seven days | ≥3% |
| Billing integrity | Duplicate grants or captures and unreleased terminal holds | Zero |

Targets are hypotheses. Review after the first 100 eligible visitors and 100 jobs per mode. Report sample sizes, provider cost and rejection rate alongside conversion before expanding the catalog.

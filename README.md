This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Content screening

Every prompt is checked by built-in rules (`src/lib/moderation.ts`) before a quote is issued. Every real-provider output (and any opening frame generated for a video) is sent to an external classifier before it is released to the user. Screening **fails closed**: with no classifier, or a classifier error, results are held, then discarded and refunded after 30 minutes.

| Variable | Purpose |
| --- | --- |
| `MODERATION_ENDPOINT` | Classifier URL. Receives `POST {kind, url}`, must return `{scores: {minor, non_consent, real_person, photoreal_nudity, prohibited_act}}` (0–1). |
| `MODERATION_API_KEY` | Optional bearer token sent to the classifier. |
| `MODERATION_ALLOW_UNSCREENED` | `1` lets outputs through unscreened in local dev only. Ignored in production. |

Blocked prompts and outputs are listed, suspected-minor cases first, at `GET /api/admin/moderation`.

## Database, storage and payments

Data lives in Postgres. The schema is in `supabase/migrations/`.

- **Local dev:** leave `DATABASE_URL` unset. The app runs the migrations on an embedded Postgres (PGlite) automatically. Set `PGLITE_DIR=.pglite` to keep data between restarts.
- **Production (Supabase):** set the variables below. The server is the only thing that talks to the database; RLS is on with no policies, so the public Supabase API can read nothing.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | Supabase pooler connection string (transaction mode, port 6543). Don't add `sslmode`. |
| `DATABASE_CA_CERT` | Supabase's CA certificate (PEM) so the connection is verified, not just encrypted. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Private Storage. Results are copied into the `media` bucket and served via 10-minute signed links; blocked outputs go to `quarantine`. Server-only — never expose the service-role key. |
| `ADMIN_OWNER_EMAIL/PASSWORD`, `ADMIN_SUPPORT_EMAIL/PASSWORD` | Seed admin accounts on first start. Required in production. |
| `PAYMENT_PROVIDER` | Payment processor adapter (`src/lib/payments.ts`). Only `simulator` exists today; it is disabled in production unless `PAYMENT_SIMULATOR=1`. |

Credits move only inside database transactions: holds can't overdraw, each job settles exactly once, and each payment event and order grants credits at most once.

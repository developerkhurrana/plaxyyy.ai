-- PlayXXX core schema.
-- Portable Postgres: also run by the local PGlite dev database (src/lib/db.ts).
--
-- Access model: the Next.js server connects with a privileged database role and
-- does every read/write itself. RLS is enabled with NO policies on every table,
-- so Supabase's public API roles (anon, authenticated) can read nothing — the
-- publishable key must never reach these rows. Credit balances are only changed
-- inside transactions in src/lib/store.ts, and the constraints below back that up.

create table principals (
  id                    text primary key,
  kind                  text not null check (kind in ('guest', 'member')),
  email                 text,
  claimed_from_guest_id text,
  balance               integer not null default 0 check (balance >= 0),
  trial_available       boolean not null default true,
  created_at            timestamptz not null default now()
);

create table admin_accounts (
  id            text primary key,
  email         text not null unique,
  role          text not null check (role in ('support', 'admin')),
  password_hash text not null,
  created_at    timestamptz not null default now()
);

-- Only a SHA-256 of the session token is stored, so a database leak does not
-- hand out live admin sessions.
create table admin_sessions (
  token_hash  text primary key,
  account_id  text not null references admin_accounts (id) on delete cascade,
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null
);

-- The full Template object lives in `data`; the columns are what we filter
-- and sort on. Keep them in sync (store.ts writes both).
create table templates (
  id          text primary key,
  data        jsonb not null,
  disabled    boolean not null default false,
  sort_order  integer not null,
  tags        text[] not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table likes (
  principal_id text not null references principals (id) on delete cascade,
  template_id  text not null references templates (id) on delete cascade,
  created_at   timestamptz not null default now(),
  primary key (principal_id, template_id)
);

create table assets (
  id              text primary key,
  principal_id    text not null references principals (id) on delete cascade,
  source_job_id   text not null,
  parent_asset_id text,
  template_id     text,
  kind            text not null check (kind in ('image', 'video')),
  title           text not null,
  swatch          text not null,
  -- Object key in the private `media` bucket. Null only in local dev without
  -- storage, where provider_url is served instead.
  storage_path    text,
  provider_url    text,
  ratio           text not null,
  resolution      text not null,
  duration        integer,
  used_trial      boolean not null default false,
  quarantined     boolean not null default false,
  created_at      timestamptz not null default now(),
  deletion_at     timestamptz
);
create index assets_principal_idx on assets (principal_id, created_at desc);

create table quotes (
  id              text primary key,
  principal_id    text not null references principals (id) on delete cascade,
  template_id     text,
  mode            text not null check (mode in ('image', 'video')),
  resolution      text not null,
  duration        integer not null,
  ratio           text not null,
  cost            integer not null check (cost >= 0),
  uses_trial      boolean not null,
  prompt          text not null,
  source_asset_id text,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null
);

create table jobs (
  id                     text primary key,
  principal_id           text not null references principals (id) on delete cascade,
  quote_id               text not null unique,
  idempotency_key        text,
  template_id            text,
  mode                   text not null check (mode in ('image', 'video')),
  resolution             text not null,
  duration               integer not null,
  ratio                  text not null,
  cost                   integer not null check (cost >= 0),
  used_trial             boolean not null,
  prompt                 text not null,
  source_asset_id        text,
  status                 text not null
    check (status in ('queued', 'processing', 'checking', 'ready', 'rejected', 'failed')),
  failure_reason         text,
  result_asset_id        text references assets (id) on delete set null,
  provider_task_id       text,
  provider_model         text,
  dispatch_started_at    timestamptz,
  -- Unscreened provider output. Never returned to the job's owner.
  pending_result_url     text,
  checking_since         timestamptz,
  last_screen_attempt_at timestamptz,
  screened_ok_at         timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  unique (principal_id, idempotency_key)
);
create index jobs_principal_idx on jobs (principal_id, created_at desc);
create index jobs_active_idx on jobs (status) where status in ('queued', 'processing', 'checking');

create table orders (
  id                text primary key,
  principal_id      text not null references principals (id) on delete cascade,
  pack_credits      integer not null check (pack_credits > 0),
  amount_minor      integer not null check (amount_minor > 0), -- paise
  currency          text not null default 'INR',
  provider          text not null,
  provider_order_id text,
  status            text not null check (status in ('pending', 'paid', 'failed')),
  return_job_id     text,
  created_at        timestamptz not null default now(),
  paid_at           timestamptz,
  unique (provider, provider_order_id)
);

-- One row per processor event ID: a replayed webhook is a no-op.
create table payment_events (
  provider    text not null,
  event_id    text not null,
  order_id    text not null references orders (id),
  received_at timestamptz not null default now(),
  primary key (provider, event_id)
);

create table ledger (
  id           text primary key,
  principal_id text not null references principals (id) on delete cascade,
  type         text not null
    check (type in ('trial_grant', 'purchase_grant', 'hold', 'capture', 'release', 'admin_adjustment')),
  amount       integer not null,
  reason       text not null,
  job_id       text,
  order_id     text,
  actor        text,
  created_at   timestamptz not null default now()
);
create index ledger_principal_idx on ledger (principal_id, created_at desc);
-- A job reserves once and settles once; an order grants once.
create unique index ledger_job_reserve_once on ledger (job_id)
  where type in ('hold', 'trial_grant');
create unique index ledger_job_settle_once on ledger (job_id)
  where type in ('capture', 'release');
create unique index ledger_order_grant_once on ledger (order_id)
  where type = 'purchase_grant';

create table reports (
  id           text primary key,
  principal_id text not null references principals (id) on delete cascade,
  asset_id     text,
  reason       text not null,
  status       text not null default 'open' check (status in ('open', 'reviewing', 'resolved')),
  created_at   timestamptz not null default now()
);

-- Blocked prompts and outputs. Deliberately no cascade from principals:
-- suspected-CSAM evidence must survive account deletion for mandatory reporting.
create table moderation_events (
  id           text primary key,
  principal_id text not null,
  job_id       text,
  stage        text not null check (stage in ('prompt', 'output', 'source_frame')),
  category     text not null
    check (category in ('minor', 'non_consent', 'real_person', 'photoreal_nudity', 'prohibited_act')),
  source       text not null check (source in ('rules', 'classifier')),
  urgent       boolean not null,
  media_path   text, -- object key in the private `quarantine` bucket
  media_url    text, -- provider URL, kept in case the quarantine copy failed
  prompt       text not null,
  status       text not null default 'open' check (status in ('open', 'reviewing', 'resolved')),
  created_at   timestamptz not null default now()
);
create index moderation_events_queue_idx on moderation_events (urgent desc, created_at desc);

alter table principals        enable row level security;
alter table admin_accounts    enable row level security;
alter table admin_sessions    enable row level security;
alter table templates         enable row level security;
alter table likes             enable row level security;
alter table assets            enable row level security;
alter table quotes            enable row level security;
alter table jobs              enable row level security;
alter table orders            enable row level security;
alter table payment_events    enable row level security;
alter table ledger            enable row level security;
alter table reports           enable row level security;
alter table moderation_events enable row level security;

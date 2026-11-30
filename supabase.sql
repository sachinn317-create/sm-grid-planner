-- Grid Planner: run this once in Supabase (SQL Editor > New query > paste > Run).
-- Safe to run again.

create table if not exists gp_posts (
  id           text primary key,              -- the Drive file (or carousel folder) id
  caption      text not null default '',
  publish_date date,
  seq          double precision not null default 0,
  kind         text,                           -- reel | photo | carousel, when changed in the planner
  live         boolean not null default false, -- marked as posted
  pinned       boolean not null default false,
  hidden       boolean not null default false,
  cover_url    text,                           -- custom cover: uploaded thumbnail or picked frame
  approved_by  text,
  approved_at  timestamptz,
  updated_by   text,
  updated_at   timestamptz not null default now()
);

-- Added for placeholders. Safe to run on a database set up earlier.
alter table gp_posts add column if not exists note text not null default '';
alter table gp_posts add column if not exists placeholder boolean not null default false;

-- Row-level security on, with no policies: the public keys can read and write nothing.
-- Only the planner's server, which holds the secret key, can reach this table.
alter table gp_posts enable row level security;

-- Storage for custom covers. Public so the pictures can load in the grid;
-- the file names are long and unguessable.
insert into storage.buckets (id, name, public)
values ('gp-covers', 'gp-covers', true)
on conflict (id) do nothing;

select 'Grid Planner database is ready' as result;

-- =====================================================================
-- EngBoo: per-attempt game history for personalised recommendations
-- Run once in: Supabase Dashboard -> SQL Editor.   Safe to re-run.
--
-- Why a new table?  The existing `leaderboard` table keeps ONE row per
-- (username, game) holding only the best score, so it cannot answer
-- "how accurate has this player been over their recent attempts?".
-- `leaderboard` is left completely untouched.
--
-- PREREQUISITE: Dashboard -> Authentication -> Sign In / Providers
--               -> enable "Allow anonymous sign-ins".
-- =====================================================================

create table if not exists public.game_attempts (
  id               uuid        primary key default gen_random_uuid(),

  -- Client-generated id for ONE play-through. Together with user_id it
  -- makes saving idempotent (retries / double-fired endGame can't duplicate).
  attempt_id       uuid        not null,

  -- Owner. Filled by the database from the caller's JWT, never by the client.
  user_id          uuid        not null default auth.uid()
                               references auth.users (id) on delete cascade,

  -- Display name of the local EngBoo account that played (a label, not an
  -- identity: several local accounts can share one browser).
  username         text        not null check (char_length(username) between 1 and 64),

  game             text        not null check (game in ('spellbee', 'spot')),
  skill            text        generated always as
                               (case game when 'spellbee' then 'spelling' else 'grammar' end) stored,

  score            integer     not null check (score between 0 and 1000000),  -- in-game points
  correct_answers  integer     not null check (correct_answers >= 0),
  total_questions  integer     not null check (total_questions between 1 and 10000),
  accuracy         numeric(5,2) generated always as
                               (round(correct_answers * 100.0 / total_questions, 2)) stored,

  played_at        timestamptz not null default now(),

  constraint game_attempts_correct_lte_total check (correct_answers <= total_questions),
  constraint game_attempts_one_row_per_attempt unique (user_id, attempt_id)
);

create index if not exists game_attempts_lookup_idx
  on public.game_attempts (user_id, username, game, played_at desc);

-- ---------------------------------------------------------------------
-- Row Level Security: a user can only ever see / add their own rows.
-- ---------------------------------------------------------------------
alter table public.game_attempts enable row level security;

drop policy if exists "game_attempts_select_own" on public.game_attempts;
create policy "game_attempts_select_own"
  on public.game_attempts for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "game_attempts_insert_own" on public.game_attempts;
create policy "game_attempts_insert_own"
  on public.game_attempts for insert to authenticated
  with check (user_id = (select auth.uid()));

-- No UPDATE / DELETE policies: history is append-only from the client.

-- ---------------------------------------------------------------------
-- Least privilege. Supabase grants broad table rights by default, so
-- reset them. The client may insert ONLY the six columns it owns; it can
-- not set id, user_id, played_at, skill or accuracy.
-- ---------------------------------------------------------------------
revoke all on public.game_attempts from public, anon, authenticated;

grant select on public.game_attempts to authenticated;
grant insert (attempt_id, username, game, score, correct_answers, total_questions)
  on public.game_attempts to authenticated;

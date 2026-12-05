-- ============================================================================
-- Vimo (비모) Migration: kind separation + ingest_key SHA-256 hash + persistent queue RPC
-- Run once in Supabase SQL Editor. Idempotent & safe for existing data.
-- ============================================================================

create extension if not exists pgcrypto;

-- 1. reels.kind 컬럼 분리 (memo vs todo)
alter table public.reels
  add column if not exists kind text not null default 'memo'
  check (kind in ('memo', 'todo'));

update public.reels
set kind = 'todo', canonical_url = null
where canonical_url = 'system://todo';

create unique index if not exists idx_reels_user_todo
  on public.reels (user_id)
  where kind = 'todo';

create index if not exists idx_reels_user_kind_created
  on public.reels (user_id, kind, created_at desc);

-- 2. profiles.ingest_key_hash SHA-256 해시화 (기존 키 백필 후 평문 컬럼 제거)
alter table public.profiles
  add column if not exists ingest_key_hash text unique;

do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'profiles'
      and column_name = 'ingest_key'
  ) then
    update public.profiles
    set ingest_key_hash = encode(digest(ingest_key::text, 'sha256'), 'hex')
    where ingest_key is not null
      and ingest_key_hash is null;

    alter table public.profiles drop column ingest_key;
  end if;
end $$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  initial_key uuid := gen_random_uuid();
begin
  insert into public.profiles (id, display_name, ingest_key_hash)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)),
    encode(digest(initial_key::text, 'sha256'), 'hex')
  );
  return new;
end;
$$;

create or replace function public.rotate_ingest_key()
returns uuid
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  new_key uuid := gen_random_uuid();
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  update public.profiles
  set ingest_key_hash = encode(digest(new_key::text, 'sha256'), 'hex')
  where id = auth.uid();

  return new_key;
end;
$$;

-- 3. 하이브리드 검색 & 관련 메모: kind = 'memo' 필터 + trgm_ranks 정렬 보정
create or replace function public.search_reels_hybrid(
  query_text text,
  query_embedding vector(768),
  match_count int default 20,
  rrf_k int default 60
)
returns table (
  id uuid,
  title text,
  category text,
  one_liner text,
  tags text[],
  score float
)
language sql
stable
set search_path = public
as $$
with trgm_ranks as (
  select
    r.id,
    row_number() over (order by similarity(r.search_text, query_text) desc) as rk
  from public.reels r
  where r.user_id = auth.uid()
    and r.kind = 'memo'
    and (r.search_text ilike '%' || query_text || '%' or r.search_text % query_text)
  order by similarity(r.search_text, query_text) desc
  limit 40
),
vec_ranks as (
  select
    r.id,
    row_number() over (order by r.embedding <=> query_embedding asc) as rk
  from public.reels r
  where r.user_id = auth.uid()
    and r.kind = 'memo'
    and r.embedding is not null
    and (1 - (r.embedding <=> query_embedding)) >= 0.52
  order by r.embedding <=> query_embedding asc
  limit 40
),
combined as (
  select
    coalesce(t.id, v.id) as id,
    coalesce(1.0 / (rrf_k + t.rk), 0.0) + coalesce(1.0 / (rrf_k + v.rk), 0.0) as score
  from trgm_ranks t
  full outer join vec_ranks v on t.id = v.id
)
select r.id, r.title, r.category, r.one_liner, r.tags, c.score
from combined c
join public.reels r on r.id = c.id
order by c.score desc
limit match_count;
$$;

create or replace function public.get_related_reels(
  target_reel_id uuid,
  min_similarity float default 0.72,
  match_count int default 3
)
returns table (
  id uuid,
  title text,
  category text,
  similarity float
)
language sql
stable
set search_path = public
as $$
with target as (
  select embedding from public.reels
  where id = target_reel_id and user_id = auth.uid() and kind = 'memo'
)
select
  r.id,
  r.title,
  r.category,
  1 - (r.embedding <=> t.embedding) as similarity
from public.reels r, target t
where r.user_id = auth.uid()
  and r.kind = 'memo'
  and r.id <> target_reel_id
  and r.embedding is not null
  and t.embedding is not null
  and (1 - (r.embedding <=> t.embedding)) >= min_similarity
order by r.embedding <=> t.embedding asc
limit match_count;
$$;

-- 4. 영속 큐: 워커 전용 작업 점유 RPC (FOR UPDATE SKIP LOCKED + poison-pill 상한)
drop function if exists public.claim_next_reel_job(int);

create or replace function public.claim_next_reel_job(
  stale_minutes int default 10,
  max_attempts int default 3
)
returns setof public.reels
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.reels
  set
    status = 'failed',
    error_code = 'WORKER_INTERRUPTED',
    error_message = '최대 재시도 횟수(3회)를 초과해 중단되었습니다.'
  where kind = 'memo'
    and source_url is not null
    and status = 'processing'
    and processing_started_at < now() - make_interval(mins => stale_minutes)
    and attempt_count >= max_attempts;

  return query
  with next_job as (
    select id
    from public.reels
    where kind = 'memo'
      and source_url is not null
      and attempt_count < max_attempts
      and (
        status = 'pending'
        or (
          status = 'processing'
          and processing_started_at < now() - make_interval(mins => stale_minutes)
        )
      )
    order by created_at asc
    limit 1
    for update skip locked
  )
  update public.reels r
  set
    status = 'processing',
    attempt_count = r.attempt_count + 1,
    error_code = null,
    error_message = null,
    processing_started_at = now()
  from next_job
  where r.id = next_job.id
  returning r.*;
end;
$$;

revoke all on function public.claim_next_reel_job(int, int) from public, anon, authenticated;
grant execute on function public.claim_next_reel_job(int, int) to service_role;

-- 5. RLS 우회 방지: authenticated의 INSERT 및 보호 컬럼 UPDATE 회수 (API service_role 경유 강제)
revoke insert, update on public.reels from authenticated;
grant update (
  title,
  category,
  one_liner,
  content_md,
  tags,
  is_favorite,
  is_pinned,
  is_user_edited,
  version
) on public.reels to authenticated;

revoke insert, update, delete on public.profiles from authenticated;

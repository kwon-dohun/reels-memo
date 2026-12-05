-- ============================================================================
-- ReelsMemo (릴스메모) Production Schema
-- Extensions: pg_trgm (Korean substring search), vector (pgvector semantic search)
-- ============================================================================

create extension if not exists pg_trgm;
create extension if not exists vector;
create extension if not exists pgcrypto;

-- 1. 사용자 프로필 & iOS 단축어 개인 수집 키 (SHA-256 해시만 저장)
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  ingest_key_hash text unique,
  categories text[] not null default array['개발', '진로', '취미', '여행', '레시피', '가볼만한곳', '기타'],
  created_at timestamptz not null default now()
);

-- 2. 릴스 메모 메인 테이블 (편집 가능한 마크다운 메모장 모델)
create table public.reels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null default 'memo'
    check (kind in ('memo', 'todo')),

  -- 원본 URL (NULL 허용: 릴스 없이 일반 빈 메모 직접 작성 가능)
  source_url text,
  canonical_url text,
  platform text not null default 'instagram'
    check (platform in ('instagram', 'youtube', 'manual', 'other')),

  -- 처리 상태 머신 & 장애 추적
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'completed', 'failed')),
  attempt_count smallint not null default 0,
  error_code text
    check (error_code is null or error_code in (
      'INVALID_URL',
      'DOWNLOAD_FAILED',
      'LOGIN_REQUIRED',
      'MEDIA_TOO_LARGE',
      'LLM_ERROR',
      'WORKER_INTERRUPTED',
      'UNKNOWN'
    )),
  error_message text,
  processing_started_at timestamptz,
  completed_at timestamptz,

  -- yt-dlp 메타데이터 (참고용, 썸네일 미저장)
  author_name text,
  original_caption text,
  duration_sec integer,

  -- Gemini Chain-of-Extraction 추출 결과
  info_density text
    check (info_density is null or info_density in ('high', 'medium', 'low_or_meme')),
  entities jsonb not null default '{}'::jsonb,
  title text,
  category text not null default '기타',
  one_liner text,
  key_points jsonb not null default '[]'::jsonb,
  content_md text not null default '',          -- 사용자 편집 가능 본문 (AI 초안 → 자유 수정)
  tags text[] not null default '{}'::text[],
  transcript text,                              -- 읽기 전용 원본 음성·자막 참고자료

  -- 편집 상태, 낙관적 락, 검색/임베딩
  is_user_edited boolean not null default false,
  is_favorite boolean not null default false,
  is_pinned boolean not null default false,
  version integer not null default 1,
  search_text text not null default '',
  embedding vector(768),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. 인덱스
-- NULL이 아닌 canonical_url에 대해서만 사용자별 중복 방지
create unique index idx_reels_user_canonical_url
  on public.reels (user_id, canonical_url)
  where canonical_url is not null;

create unique index idx_reels_user_todo
  on public.reels (user_id)
  where kind = 'todo';

create index idx_reels_user_kind_created
  on public.reels (user_id, kind, created_at desc);

create index idx_reels_user_created
  on public.reels (user_id, created_at desc);

create index idx_reels_user_category_created
  on public.reels (user_id, category, created_at desc);

create index idx_reels_user_favorite
  on public.reels (user_id, created_at desc)
  where is_favorite = true;

create index idx_reels_tags_gin
  on public.reels using gin (tags);

create index idx_reels_search_trgm
  on public.reels using gin (search_text gin_trgm_ops);

create index idx_reels_embedding_hnsw
  on public.reels using hnsw (embedding vector_cosine_ops);

-- 4. 트리거 함수
-- 4-1. 회원가입 시 profiles 및 ingest_key_hash 자동 생성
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

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 4-2. updated_at 및 키워드 검색용 search_text 자동 갱신
create or replace function public.sync_reels_derived_fields()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  new.search_text := concat_ws(
    ' ',
    coalesce(new.title, ''),
    coalesce(new.one_liner, ''),
    coalesce(new.content_md, ''),
    coalesce(new.transcript, ''),
    coalesce(new.author_name, ''),
    array_to_string(coalesce(new.tags, '{}'::text[]), ' ')
  );
  return new;
end;
$$;

create trigger trg_reels_before_write
  before insert or update on public.reels
  for each row execute procedure public.sync_reels_derived_fields();

-- 5. RPC 함수
-- 5-1. 본인 전용 ingest_key 재발급 (평문 1회 반환, DB에는 SHA-256 해시만 저장)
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

-- 5-2. 하이브리드 검색 (pg_trgm + pgvector RRF)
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

-- 5-3. 상세 화면 하단 유사 메모 3개 추천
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

-- 5-4. 영속 큐: 워커 전용 작업 점유 RPC (FOR UPDATE SKIP LOCKED + poison-pill 상한)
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
  -- 재시도 상한을 넘긴 오래된 processing(poison pill)은 failed로 격리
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

-- 6. RLS (Row-Level Security) — 완전 개인 격리
alter table public.profiles enable row level security;
alter table public.reels enable row level security;

create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

create policy "reels_select_own"
  on public.reels for select
  using (auth.uid() = user_id);

create policy "reels_insert_own"
  on public.reels for insert
  with check (auth.uid() = user_id);

create policy "reels_update_own"
  on public.reels for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "reels_delete_own"
  on public.reels for delete
  using (auth.uid() = user_id);

-- 컬럼 단위 권한 제한: 클라이언트 JWT로 status/attempt_count/kind/embedding/profiles 임의 변조 차단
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

-- 하이브리드 검색 시 무관한 벡터 결과 차단 (최소 코사인 유사도 0.52 이상만 포함)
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
    and (r.search_text ilike '%' || query_text || '%' or r.search_text % query_text)
  limit 40
),
vec_ranks as (
  select
    r.id,
    row_number() over (order by r.embedding <=> query_embedding asc) as rk
  from public.reels r
  where r.user_id = auth.uid()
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

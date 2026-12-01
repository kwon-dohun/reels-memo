-- 1. 유저별 커스텀 카테고리 목록 추가 (기본 7개 세팅)
alter table public.profiles
  add column if not exists categories text[] not null
  default array['개발', '진로', '취미', '여행', '레시피', '가볼만한곳', '기타'];

-- 2. reels.category의 기존 7개 고정 CHECK 제약 제거
alter table public.reels
  drop constraint if exists reels_category_check;

# STATUS.md — 현재 진행 상태 및 체크리스트

## 완료된 항목
- [x] 제품 기획 및 방향 확정 (`비모 (Vimo)`: Video + Memo — 1탭 릴스 수집 → 편집 가능한 AI 마크다운 메모장)
- [x] 브랜드/디자인 레퍼런스 확정 (웜 에디토리얼 미니멀리즘, Stitch 시안 2종 확보)
- [x] Oracle Cloud Always Free ARM VM (`reels-worker`) 생성, 방화벽 `7860/TCP` 개방, Docker 설치 완료
- [x] DB 스키마(`supabase/schema.sql`) 및 4대 핵심 알고리즘 설계 확정
- [x] `worker/` 프로덕션 코드 작성 완료 (`main.py`, `Dockerfile`, `requirements.txt`, `.env.example`)
- [x] `web/` Next.js App Router + Supabase SSR + API Route(`/api/ingest`, `/api/search`, `/api/reels/[id]`, `/api/reels/[id]/retry`, `/api/profile/rotate-key`, `/api/profile/categories`, `/api/todo`) + 핵심 UI(홈/상세 Tiptap 편집기/내 할 일/설정) + PWA 매니페스트 구현 및 빌드 검증 완료
- [x] 유저별 커스텀 카테고리(최대 15개, 삭제 시 `'기타'` 일괄 이동) 및 `gemini-3.1-flash-lite` + `primary_sources` 소스 판별 적용 완료
- [x] 워커 분석 정확도 개선 (`scene_notes` 선행 관찰 필드, 화면-캡션 교차 검증, 60초 기준 동적 `fps=2/1` + `ffprobe` 길이 보완, `thinking_budget=512`)

## 다음 실행 단계 (우선순위 순)

### Phase 1: Supabase 프로젝트 구축
- [x] Supabase 프로젝트 생성 및 `supabase/schema.sql` 적용
- [x] Auth 설정 (이메일/비밀번호) 및 테스트 계정 생성 검증
- [x] RLS 권한 격리(IDOR) 및 `rotate_ingest_key()` 동작 확인

### Phase 2: Oracle Worker (`worker/`) 배포 및 검증
- [x] Oracle VM에 `worker/` 배포 (`.env` 작성 후 `docker build` & `docker run --restart unless-stopped`)
- [x] `curl` 검증: `/health` (200), 무인증 `/process` 401 차단 확인
- [ ] 실제 릴스 URL 1건 End-to-End 처리 확인

### Phase 3: Next.js 백엔드 API & 메모장 UI (`web/`) 구현
- [x] Next.js App Router 프로젝트 초기화 및 Supabase SSR Auth 연동
- [x] API Route 구현: `POST /api/ingest` (URL 정규화, 30건/24h 제한, 워커 202 await), `POST /api/reels/[id]/retry`, `POST /api/search` (임베딩 생성 + `search_reels_hybrid` RPC), `PATCH/DELETE /api/reels/[id]`, `POST /api/profile/rotate-key`
- [x] 핵심 3화면 구현: 홈(피드/하이브리드 검색/카테고리 칩/하단 URL 바), 상세(Tiptap 편집기 + 800ms 자동저장 + 낙관적 락 + 노션용 복사 + 관련 메모 3개), 설정(`ingest_key` 복사/재발급 + iOS 단축어 가이드)
- [x] PWA 매니페스트 적용 (`manifest.ts`)
- [x] Vercel 배포 및 환경변수 연동 (`https://vimo-memo.vercel.app`)
- [ ] iOS 단축어 템플릿 제작 및 친구 3명 온보딩 테스트

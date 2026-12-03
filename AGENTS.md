# AGENTS.md — 비모 (Vimo) 에이전트 작업 규칙

## 1. 작업 전 필수 확인
코드를 수정하거나 생성하기 전에 반드시 아래 문서를 순서대로 읽고 전체 맥락을 파악하라.
1. `PRODUCT.md` (기획 배경, 메모장 모델, UX 흐름, 디자인 레퍼런스)
2. `ARCHITECTURE.md` (확정된 인프라, 보안 경계, 4대 핵심 알고리즘)
3. `STATUS.md` (현재 완료된 항목과 다음 작업 대상)
4. `supabase/schema.sql` (단일 진실 공급원 — DB 테이블, RLS, RPC)

## 2. 기술 스택 (임의 변경 금지)
- **Monorepo:** `web/` (Next.js App Router, TypeScript, Tailwind CSS, Tiptap), `worker/` (Python 3.12, FastAPI, `yt-dlp`, `ffmpeg`, `google-genai`), `supabase/` (SQL)
- **Deployment:** `web/` → Vercel, `worker/` → Oracle Cloud ARM VM (Docker), DB/Auth → Supabase
- **AI Model:** 분석 `gemini-3.1-flash-lite` (`thinking_budget=512`), 임베딩 `gemini-embedding-001` (`output_dimensionality=768`)

## 3. 절대 규칙 (Hard Constraints)
1. **인프라 재구축 금지:** 오라클 클라우드 VM·네트워크·방화벽·Docker 세팅은 이미 100% 완료되어 있다. 서버 초기 세팅 가이드를 다시 제안하지 마라.
2. **스코프 엄수:** 썸네일 저장(Supabase Storage), 친구 간 공유 기능, 노션 API 직접 연동은 의도적으로 제외했다. 임의로 추가하지 마라.
3. **보안 경계 준수:**
   - `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `WORKER_SECRET`은 절대 클라이언트 번들(`NEXT_PUBLIC_*`)에 노출하지 마라.
   - 모든 사용자 테이블은 Supabase RLS로 `auth.uid()` 격리를 유지한다.
   - `POST /api/ingest`는 Vercel 서버리스 특성상 오라클 워커의 `202 Accepted` 응답을 반드시 `await`한 뒤 클라이언트에 응답한다.
4. **사용자 편집 보호:** `is_user_edited = true`인 메모는 재분석 시 기존 `content_md`를 덮어쓰지 않는다.
5. **문서 동기화:** 의미 있는 기능 구현이나 스키마 변경을 마칠 때마다 `STATUS.md`를 최신 상태로 갱신하라.

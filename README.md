# Vimo (비모)

> **Video + Memo — 숏폼 영상과 게시물을 1탭으로 수집해, 편집 가능한 AI 마크다운 메모장으로 변환하는 개인 지식 워크스페이스**

![Next.js](https://img.shields.io/badge/Next.js-16.4-000000?style=flat-square&logo=nextdotjs&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?style=flat-square&logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Python%203.12-009688?style=flat-square&logo=fastapi&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-Postgres%20%2B%20pgvector-3FCF8E?style=flat-square&logo=supabase&logoColor=white)
![Gemini](https://img.shields.io/badge/Google-Gemini%20AI-4285F4?style=flat-square&logo=google&logoColor=white)
![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-000000?style=flat-square&logo=vercel&logoColor=white)

**Live Demo:** [vimo-memo.vercel.app](https://vimo-memo.vercel.app)

---

## Why Vimo?

인스타그램 릴스나 유튜브 쇼츠에서 유용한 정보(개발 팁, 커리어, 레시피, 장소 등)를 발견해 기본 '저장' 기능만 눌러두면, 다시 찾기 어렵고 원하는 내용 하나를 확인하려고 30~60초 영상을 끝까지 다시 봐야 합니다.

**Vimo (비모)**는 단순 링크 보관함이 아니라 **"AI가 영상 내용을 받아적어 초안을 깔아주는 개인 메모장"**입니다.

- **1탭 백그라운드 수집:** iOS 단축어 공유 시트나 웹 하단 입력 바에서 URL을 넘기면 즉시 `202 Accepted`로 응답하고 백그라운드에서 텍스트 노트로 변환합니다.
- **읽고 끝나는 요약이 아닌 메모장:** AI가 정리한 마크다운을 Tiptap WYSIWYG 에디터에서 노션처럼 직접 수정·추가하고, 릴스 없이도 일반 빈 메모나 할 일 목록을 작성할 수 있습니다.
- **모바일과 PC를 잇는 워크플로우:** iPhone(PWA + 단축어)에서 1초 만에 던져두고, PC 웹에서 정리·검색하거나 1클릭 마크다운 복사로 외부 문서에 바로 붙여넣습니다.

---

## Key Features

### 1. 숏폼 자동 분석 및 구조화
- **멀티모달 추출:** `yt-dlp`와 `ffmpeg`로 영상을 경량화한 뒤 Gemini 멀티모달 모델이 음성, 화면 자막, 원본 캡션을 종합해 제목·한 줄 요약·본문 마크다운·태그·원본 스크립트(`transcript`)를 생성합니다.
- **자막·캡션 우선 판별:** 고유명사, 영문 툴명, 수치·계량 정보의 환각을 줄이기 위해 화면 자막과 캡션을 우선 신뢰하도록 설계했습니다.

### 2. 편집 가능한 Tiptap 마크다운 메모장
- **무손실 자동 저장:** 타이핑 300ms마다 `localStorage`에 로컬 초안을 백업하고, 입력 중단 800ms 후 자동 저장합니다. iOS Safari 백그라운드 전환 시 `visibilitychange` + `keepalive`로 유실을 방지합니다.
- **낙관적 락 (Optimistic Locking):** `version` 컬럼 기반 동시성 제어로 모바일과 PC에서 같은 메모를 열어도 덮어쓰기 충돌을 감지하고 선택 복구할 수 있습니다.
- **재분석 동작:** 재분석 요청 시 별도 확인 모달 없이 최신 AI 분석 결과로 제목·본문(`content_md`)을 갱신하며, 작업 중 동시 편집이 발생하면 `version` 낙관적 락으로 버전 충돌을 감지합니다.

### 3. 내 할 일 (`/todo`) 및 문맥 기반 액션 연결
- **체크리스트 전용 메모장:** 별도의 할 일 공간에서 마크다운 체크박스 리스트를 바로 작성·관리합니다.
- **문장 1탭 할 일 전송:** 릴스 메모를 읽다가 실행하고 싶은 문장을 선택하거나 커서를 둔 뒤 바로 `/todo` 리스트로 보낼 수 있습니다.

### 4. 하이브리드 검색 & 유사 메모 추천
- **RRF 하이브리드 검색:** PostgreSQL `pg_trgm`(키워드 유사도)과 `pgvector`(768차원 코사인 유사도) 순위를 RRF(`k=60`)로 결합해 정확한 단어와 의미 검색을 동시에 지원합니다.
- **관련 메모 자동 연결:** 메모 상세 하단에서 코사인 유사도 기반 연관 메모 최대 3건을 자동으로 추천합니다.

### 5. 개인화 카테고리 & 피드 정리
- **커스텀 카테고리:** 유저별 최대 15개의 카테고리를 생성·삭제할 수 있으며, `@dnd-kit` 기반 드래그 앤 드롭으로 순서를 자유롭게 정렬합니다.
- **고정 및 즐겨찾기:** 핀 고정, 즐겨찾기 필터, 빈 수동 메모 이탈 시 자동 정리 등 개인 메모장에 맞춘 사용성을 제공합니다.

---

## System Architecture

```mermaid
flowchart LR
    Client["iOS Shortcut / Web PWA"] -->|"X-Ingest-Key or JWT"| NextAPI["Next.js App Router (Vercel)"]
    NextAPI -->|"1. Insert pending / RLS"| DB[("Supabase Postgres + pgvector")]
    NextAPI -.->|"2. POST /process (wake signal)"| Worker["FastAPI Worker (Oracle Cloud ARM / Docker)"]
    DB <-->|"3. Poll claim_next_reel_job (FOR UPDATE SKIP LOCKED)"| Worker
    Worker -->|"4. yt-dlp + ffmpeg"| Media["Preprocessed Media"]
    Media -->|"5. Gemini Multimodal + Embedding"| Gemini["Google Gemini API"]
    Gemini -->|"6. Save Note & 768d Vector"| DB
```

---

## Engineering Highlights

| 영역 | 설계 및 최적화 내용 |
| --- | --- |
| **DB 기반 영속 큐** | `claim_next_reel_job`(`FOR UPDATE SKIP LOCKED`) 폴링 루프 + `/process` 즉시 깨우기 신호(`wake_event`)로 컨테이너 재시작 시에도 `pending` 작업 유실을 막고, 10분 초과 stale `processing` 재점유 및 재시도 상한 3회(poison-pill 격리)를 적용했습니다. |
| **영상 전처리 파이프라인** | `yt-dlp`로 `height<=720` 영상을 받아 `ffmpeg`로 동적 FPS(`480p / 모노 16kHz`)로 압축해 자막·음성 인식 손실 없이 파일 크기를 절감하고 Gemini File API 처리 속도를 단축했습니다. |
| **Chain-of-Extraction** | Pydantic 응답 스키마 순서(`info_density` → `primary_sources` → `scene_notes` → `entities` → `content_md`)를 강제해 LLM이 본문을 작성하기 전 핵심 엔티티와 장면 정보를 먼저 고정하도록 유도했습니다. |
| **보안 및 경계 방어** | 모든 사용자 데이터는 Supabase RLS(`auth.uid()`)로 격리하고, `ingest_key`는 SHA-256 해시로만 저장하며, 인스타·유튜브 호스트 화이트리스트로 SSRF를 차단하고 `hmac.compare_digest`로 워커 시크릿을 검증합니다. |
| **유지비 0원 인프라** | Vercel Hobby(프론트·API) + Supabase Free(DB·Auth·Vector) + Oracle Cloud Always Free ARM VM(Docker 워커) 조합으로 상시 서버 비용 없이 운영합니다. |

---

## Tech Stack

- **Frontend / BFF:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Tiptap, `@dnd-kit`
- **Worker:** Python 3.12, FastAPI, `yt-dlp`, `ffmpeg`, `google-genai`, Docker (`yt-dlp`는 인스타그램·유튜브 추출 스펙 변경에 맞춰 주기적 버전 갱신 권장)
- **Database / Auth:** Supabase (PostgreSQL, `pgvector`, `pg_trgm`, Row Level Security, Google OAuth)
- **AI Models:** Gemini Multimodal (`gemini-3.1-flash-lite`), Gemini Embedding (`gemini-embedding-001`, 768d L2-normalized)

---

## Repository Structure

```text
.
├── web/                  # Next.js App Router 웹 앱 (PWA, Tiptap 에디터, BFF API Routes)
├── worker/               # FastAPI 비동기 영상 분석 워커 (Docker, yt-dlp, ffmpeg, Gemini)
├── supabase/             # 단일 진실 공급원 DB 스키마, RLS 정책, 하이브리드 검색 RPC
├── PRODUCT.md            # 기획 배경, UX 흐름 및 디자인 방향
└── ARCHITECTURE.md       # 시스템 아키텍처, 보안 경계 및 핵심 알고리즘 명세
```

# ARCHITECTURE.md — 시스템 아키텍처 및 핵심 알고리즘

## 1. 시스템 데이터 흐름 & 보안 경계

```text
[iOS 단축어] ──(X-Ingest-Key SHA-256)──▶ [Next.js API /api/ingest] ──▶ [Supabase DB (pending 영속 저장)]
[웹/PWA]     ──(Supabase JWT / RLS)───▶          │                              ▲
                                                 │ (POST /process: 깨우기 신호)    │ (FOR UPDATE SKIP LOCKED)
                                                 ▼                              ▼
                                     [Oracle Worker :7860] ◀──── 15s 폴링 + wake_event
                                                 │ (yt-dlp → ffmpeg → Gemini 3.1 Flash-Lite + Embedding)
                                                 ▼ (Service Role: 해당 reel_id만 갱신)
                                           [Supabase DB]
```

### API 엔드포인트 계약
- `POST /api/ingest` (`web/`): `X-Ingest-Key`(소문자 정규화 + SHA-256 해시 검증) 또는 Supabase 세션 인증 → 플랫폼 호스트 화이트리스트 검증 및 `canonical_url` 정규화 → 일일 한도(30건/24h) 체크 → 중복 URL이면 기존 row `200 OK` 반환 → 신규면 `pending` insert 후 워커 `/process` 깨우기 신호(`notifyWorker`) → `202 Accepted` 반환.
- `POST /api/reels/[id]/retry` (`web/`): 세션 인증 + 소유권 확인 → 원자적 상태 전환(`pending`, `attempt_count = 0`) 후 `notifyWorker` 호출.
- `POST /api/profile/rotate-key` (`web/`): Supabase `rotate_ingest_key()` RPC 호출(평문 1회 반환, DB에는 SHA-256 해시 저장).
- `POST /process` (`worker/`): `hmac.compare_digest`로 `X-Worker-Secret` 검증 → `wake_event.set()`으로 DB 폴러를 즉시 깨우고 `202 Accepted` 반환.
- `GET /health` (`worker/`): 컨테이너 헬스체크 (`{"status": "ok"}`).

---

## 2. 인프라 현황 (완료됨)
- **Oracle Cloud:** Pay-As-You-Go 전환 완료, 리전 Osaka (`AD-1`).
- **VM:** `reels-worker` (`VM.Standard.A1.Flex`, 2 OCPU / 12 GB RAM, Canonical Ubuntu 26.04).
- **네트워크:** `reels-vcn` / `public subnet-reels-vcn` / 현재 공인 IPv4 `129.225.205.218` (코드에는 하드코딩하지 않고 환경변수 `WORKER_URL` 사용).
- **방화벽:** Oracle Security List + Ubuntu `iptables` 1번 규칙에 `7860/TCP` 개방 검증 완료.
- **Docker:** Snap `Docker 29.10.0` 설치 및 `ubuntu` 계정 권한 적용 완료.

---

## 3. 실전 장애 방어 설계
1. **URL 정규화 (`canonical_url`):** 인스타 공유 링크의 `?igsh=...` 추적 쿼리와 트레일링 슬래시를 제거해 `https://www.instagram.com/reel/{shortcode}` 형태로 통일. DB Partial Unique Index로 중복 과금 차단.
2. **동시성 제한:** 워커 내부에 `asyncio.Semaphore(2)`를 적용해 동시 다운로드·인코딩을 최대 2건으로 제한.
3. **DB 기반 영속 큐 & Poison-Pill 격리:** `claim_next_reel_job(stale_minutes=10, max_attempts=3)` RPC가 `FOR UPDATE SKIP LOCKED`로 `pending` 및 10분 초과 stale `processing` 작업을 원자적으로 점유하며, `attempt_count >= 3`인 작업은 `failed (WORKER_INTERRUPTED)`로 격리해 무한 재시도 루프를 차단.
4. **인스타 IP 차단 대비:** `/app/secrets/cookies.txt` 파일이 마운트되어 있으면 `yt-dlp`의 `cookiefile` 옵션을 자동 활성화 (이미지 빌드 시 포함 금지, 런타임 볼륨 마운트 `-v ~/reels-worker/secrets:/app/secrets:ro`).
5. **미디어 가드레일:** 다운로드 전 `yt-dlp` 메타데이터 선조회(`download=False`)로 **180초 초과** 또는 **50MB 초과** 시 즉시 `failed (MEDIA_TOO_LARGE)` 처리.

---

## 4. 핵심 알고리즘 4종 스펙

### 알고리즘 1: 영상 전처리 압축 파이프라인 (`ffmpeg` + Gemini 토큰 최적화)
- `yt-dlp` 포맷: `height<=720` 우선 다운로드.
- `ffmpeg` 경량화 명령:
  ```bash
  ffmpeg -y -i /tmp/{reel_id}_raw.mp4 \
    -vf "scale=-2:480,fps={1|2}" \
    -c:v libx264 -preset ultrafast -crf 28 \
    -ac 1 -ar 16000 -b:a 48k \
    /tmp/{reel_id}_opt.mp4
  ```
  - 세로 480px + 동적 fps(60초 이하 `2fps`, 60초 초과 `1fps`) + 모노 16kHz 오디오로 압축해 빠른 자막 전환 누락과 긴 영상 토큰 폭증을 동시에 방지하고 File API 업로드/인코딩 속도를 단축.
- Gemini 호출: `gemini-3.1-flash-lite` 기본 해상도 유지 + `VideoMetadata(fps=target_fps)` + `thinking_budget=512`로 최소 검산 여유를 확보하면서 추론 출력 토큰 낭비 차단. 분석 종료 후 `finally`에서 Gemini File API 파일 및 `/tmp` 임시 파일 반드시 삭제.

### 알고리즘 2: 하이브리드 검색 & 유사 메모 연결 (`pg_trgm` + `pgvector` + RRF)
- 임베딩 모델: `gemini-embedding-001` (`output_dimensionality=768`), 저장 전 L2 정규화 수행.
- 임베딩 입력 텍스트: `f"[{category}] {title}\n{one_liner}\n{content_md[:1500]}\n태그: {', '.join(tags)}"` (`transcript` 노이즈 제외).
- 재임베딩 조건: 사용자가 편집할 때 `title`/`tags`가 변경되었거나 `content_md` 길이가 이전 대비 20% 이상 변했을 때만 비동기 갱신.
- 검색 공식: `search_reels_hybrid` RPC에서 키워드 순위(`pg_trgm`)와 의미 유사도 순위(`pgvector` 코사인 거리)를 RRF(`k=60`)로 합산.
- 관련 메모: 상세 화면 하단에서 `get_related_reels` RPC로 코사인 유사도 `>= 0.72` 상위 3건 노출.

### 알고리즘 3: 정보 손실·할루시네이션 방지 추출 (Chain-of-Extraction)
- Pydantic 응답 스키마 필드 순서를 강제해 LLM이 본문 작성 전 정보 밀도와 핵심 엔티티를 먼저 고정하도록 설계:
  1. `info_density`: `"high" | "medium" | "low_or_meme"`
  2. `entities`: `{ tools_or_brands: list[str], places: list[str], numbers_and_ratios: list[str] }`
  3. `title`, `category`, `one_liner`, `key_points`, `content_md`, `tags`, `transcript`
- 프롬프트 가드레일:
  - 고유명사·영문 툴명·수치는 음성/TTS보다 **화면 자막과 원본 캡션을 최우선 신뢰**.
  - `low_or_meme` 영상은 억지 교훈을 지어내지 않고 1~2줄 상황 설명만 기록.
  - 영상·캡션에 없는 계량·가격·영업시간은 일반 상식으로 추론하지 않고 `영상 내 미언급` 처리.

### 알고리즘 4: 메모장 자동 저장(Debounce) & 낙관적 락 (Optimistic Locking)
- `reels.version` 정수 컬럼으로 아이폰↔윈도우 동시 편집 충돌 방지:
  - 업데이트 시 `WHERE id = $id AND user_id = auth.uid() AND version = $expectedVersion` 조건으로 `version = version + 1` 수행.
  - 0 rows 반환 시 덮어쓰지 않고 충돌 배너(`[최신본 불러오기]` / `[내 내용으로 덮어쓰기]`) 노출.
- 저장 주기 및 iOS Safari 유실 방지:
  - 타이핑 300ms마다 `localStorage`(`draft:{reelId}`) 로컬 백업.
  - 입력 중단 800ms 후 자동 저장(Debounce).
  - `document.visibilitychange === 'hidden'` 시 `dirty` 상태면 `fetch(..., { keepalive: true })`로 즉시 flush.
- 재분석 동작: `is_user_edited` 여부와 무관하게 별도 안내 없이 최신 AI 분석 결과로 `title`·`content_md`를 덮어쓴다.

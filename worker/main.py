import asyncio
import glob
import hmac
import http.cookiejar
import json
import logging
import math
import os
import re
import shutil
import subprocess
import time
import urllib.request
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Literal
from urllib.parse import urlparse

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from google import genai
from google.genai import types
from pydantic import BaseModel, Field
from supabase import Client, create_client
import yt_dlp

load_dotenv()

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("reels-worker")

SUPABASE_URL = os.environ["SUPABASE_URL"]
SUPABASE_SERVICE_ROLE_KEY = os.environ["SUPABASE_SERVICE_ROLE_KEY"]
GEMINI_API_KEY = os.environ["GEMINI_API_KEY"]
GEMINI_TEXT_MODEL = os.environ.get("GEMINI_TEXT_MODEL", "gemini-3.1-flash-lite").strip() or "gemini-3.1-flash-lite"
WORKER_SECRET = os.environ["WORKER_SECRET"]
ALLOWED_MEDIA_HOSTS = {"instagram.com", "instagr.am", "youtube.com", "youtu.be"}

COOKIES_PATH = "/app/secrets/cookies.txt"
MAX_DURATION_SEC = 180
MAX_FILESIZE_BYTES = 50 * 1024 * 1024  # 50MB
ZOMBIE_TIMEOUT_MINUTES = 5
DEFAULT_CATEGORIES = ["개발", "진로", "취미", "여행", "레시피", "가볼만한곳", "기타"]

supabase: Client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
gemini_client = genai.Client(api_key=GEMINI_API_KEY)
worker_semaphore = asyncio.Semaphore(2)


class WorkerError(Exception):
    def __init__(self, code: str, message: str):
        super().__init__(message)
        self.code = code
        self.message = message


class ProcessRequest(BaseModel):
    reel_id: str


class ExtractedEntities(BaseModel):
    tools_or_brands: list[str] = Field(
        default_factory=list,
        description="영상/캡션에 직접 등장한 앱, 툴, 브랜드, 단축키 원문",
    )
    places: list[str] = Field(
        default_factory=list,
        description="정확한 상호명, 지역명, 주소",
    )
    numbers_and_ratios: list[str] = Field(
        default_factory=list,
        description="계량, 시간, 가격, 비율, 명령어 등 구체적 수치 원문",
    )


class ReelAnalysis(BaseModel):
    # 0단계: 장면별 핵심 자막·소제목·라벨과 대응 내용 메모 (DB 미저장, 정확도 확보용)
    scene_notes: list[str] = Field(
        default_factory=list,
        description=(
            "영상의 시간 흐름 및 장면 전환에 따라 화면에 나타나는 핵심 자막·소제목·라벨과 "
            "그에 대응하는 내용(단계, 재료, 팁, 장소, 항목 등)을 빠짐없이 순서대로 기록한 내부 메모"
        ),
    )
    # 1단계: 정보 밀도 & 실제 정보 소스 먼저 판별
    info_density: Literal["high", "medium", "low_or_meme"] = Field(
        description="실용 정보 밀도. 단순 브이로그·밈·감성 영상이면 반드시 low_or_meme"
    )
    primary_sources: list[Literal["visual", "audio", "caption"]] = Field(
        description="실질적인 핵심 정보가 실제로 담긴 소스만 선택 (화면 자막·장면=visual, 사람 음성·나레이션=audio, 본문 캡션=caption)"
    )
    # 2단계: 본문 작성 전 핵심 고유명사·수치를 먼저 추출해 고정 (Chain-of-Extraction)
    entities: ExtractedEntities
    # 3단계: 위 엔티티를 누락 없이 반영해 노트 생성
    title: str = Field(
        description="어그로나 해시태그를 제거하고 핵심 주제가 드러나게 다시 쓴 명확한 한국어 제목"
    )
    category: str = Field(
        description="주어진 유저 카테고리 목록 중 영상 내용에 가장 적합한 정확한 단일 카테고리명"
    )
    one_liner: str = Field(
        description="목록 카드에서 바로 파악할 수 있는 1문장 핵심 요약 (50자 내외)"
    )
    key_points: list[str] = Field(
        description="영상을 다시 보지 않고도 핵심을 파악할 수 있는 3~5개의 간결한 요약 포인트"
    )
    content_md: str = Field(
        description=(
            "Tiptap/Notion에 바로 붙여넣어 편집할 수 있는 깔끔한 마크다운 본문. "
            "상단 title과 one_liner의 제목·서론 문장을 본문 맨 위에 다시 반복하지 말고, 바로 핵심 내용·단계부터 시작하라. "
            "entities의 수치·고유명사를 임의로 뭉뚱그리지 말 것. "
            "개발(핵심 개념/툴·명령어/적용법), 진로(핵심 인사이트/체크리스트), "
            "레시피(재료 및 계량/조리 순서), 가볼만한곳(상호명/지역·위치 특징/방문 팁), "
            "여행(추천 동선·스팟/예약·이동 팁), 취미(요약 가이드/추천 루틴·아이템) 형식 권장."
        )
    )
    tags: list[str] = Field(
        description="검색 및 필터링에 유용한 핵심 키워드 3~5개 (# 기호 제외)"
    )
    transcript: str = Field(
        description=(
            "영상 내 실제 정보성 음성 발화(대사·나레이션) 및 화면 주요 자막 정리. "
            "단, 배경음악(BGM)이나 노래 가사만 깔린 영상이면 반드시 빈 문자열('') 반환"
        )
    )


SYSTEM_PROMPT = """
너는 숏폼 영상(인스타그램 릴스, 유튜브 쇼츠)에서 실용적인 정보를 추출해 편집 가능한 개인 마크다운 메모로 정리하는 전문 에디터다.
사용자가 30초~1분짜리 영상을 다시 재생하지 않고도 텍스트만으로 모든 핵심 정보와 실행 방법을 바로 확인할 수 있도록 정리하라.

필수 가드레일:
1. 소스 판별(primary_sources) 및 장면 메모(scene_notes): 영상 화면(자막·장면), 음성(대사), 캡션 3가지 중 실질적인 정보가 담긴 소스만 primary_sources에 고르고, content_md를 작성하기 전에 scene_notes에 장면별 핵심 화면 자막·소제목·라벨과 대응 내용을 시간순으로 빠짐없이 기록하라. 반복 라운드나 표·분할 화면처럼 같은 소제목·라벨이 여러 번 나오거나 교차 배치된 경우에도 등장 순서대로 임의 구간을 나누지 말고, scene_notes의 라벨·문맥 기준으로 항목을 정확히 묶어 content_md를 구성하라.
2. 멀티모달 교차 검증 및 충돌 해소: 화면과 원본 캡션 정보를 서로 대조해 한쪽의 누락이나 오매칭을 보정하고, 고유명사, 영문 툴/브랜드명, 명령어, 수치 표기는 음성/TTS 발음보다 화면 자막과 원본 캡션을 최우선으로 신뢰한다.
3. BGM·노래 가사 제외: 배경음악(BGM)이나 노래만 깔리고 실질적인 음성 설명이 없는 영상은 transcript를 반드시 빈 문자열("")로 반환한다. 노래 가사는 절대 적지 마라.
4. 정보 없음(low_or_meme) 처리: 단순 밈, 감성 브이로그, 개그 등 실용 정보가 없는 영상은 억지로 교훈이나 체크리스트를 지어내지 말고, info_density를 "low_or_meme"으로 지정한 뒤 content_md에 1~2줄 상황 설명만 간결히 남긴다.
5. 비추론(No-Interpolation) 원칙: 영상과 캡션 모두에 없는 재료 계량, 영업시간, 가격, 링크는 절대 일반 상식으로 보충하지 말고 필요 시 "영상 내 미언급"으로 처리한다.
6. 광고성 멘트, 팔로우/좋아요 유도, 불필요한 감탄사는 제거하고 실질적인 정보만 남긴다. 단, 영상이나 캡션에서 '고정 댓글 확인', '프로필 링크', 'DM 키워드' 등 원본 릴스에서 추가 자료를 확인하라고 안내한 경우, content_md 마지막에 한 줄로 명시한다(예: "참고: 상세 내용은 원본 릴스의 고정 댓글을 확인하세요.").
7. 카테고리 분류: 반드시 아래 유저가 지정한 카테고리 목록 중 정확히 하나만 골라 category에 입력한다. 적합한 항목이 없으면 "기타"를 선택한다.
   - 허용 카테고리 목록: {user_categories}
8. 모든 결과는 자연스럽고 간결한 한국어로 작성하며, 이모지(이모티콘)는 사용하지 않는다.
"""


def recover_zombie_jobs() -> None:
    """컨테이너 재시작 시 5분 이상 processing 또는 pending 대기 상태에 머문 좀비 작업 복구."""
    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=ZOMBIE_TIMEOUT_MINUTES)).isoformat()
    err_payload = {
        "status": "failed",
        "error_code": "WORKER_INTERRUPTED",
        "error_message": "워커 재시작으로 인해 중단되었습니다. 재시도해 주세요.",
    }
    try:
        res_proc = (
            supabase.table("reels")
            .update(err_payload)
            .eq("status", "processing")
            .lt("processing_started_at", cutoff)
            .execute()
        )
        res_pend = (
            supabase.table("reels")
            .update(err_payload)
            .eq("status", "pending")
            .not_.is_("source_url", "null")
            .lt("created_at", cutoff)
            .execute()
        )
        recovered = len(res_proc.data or []) + len(res_pend.data or [])
        if recovered > 0:
            logger.warning("Recovered %d zombie jobs.", recovered)
    except Exception as e:
        logger.error("Failed to recover zombie jobs: %s", e)


wake_event: asyncio.Event | None = None


async def _run_claimed_job(reel: dict) -> None:
    try:
        await asyncio.to_thread(_process_claimed_reel_sync, reel)
    finally:
        worker_semaphore.release()


async def _queue_poller() -> None:
    """Supabase claim_next_reel_job(FOR UPDATE SKIP LOCKED) 기반 영속 큐 폴링 루프."""
    while True:
        try:
            await worker_semaphore.acquire()
            try:
                res = await asyncio.to_thread(
                    lambda: supabase.rpc(
                        "claim_next_reel_job", {"stale_minutes": ZOMBIE_TIMEOUT_MINUTES}
                    ).execute()
                )
                rows = res.data or []
            except Exception as e:
                worker_semaphore.release()
                logger.error("Queue poll failed: %s", e)
                await asyncio.sleep(3)
                continue

            if rows:
                asyncio.create_task(_run_claimed_job(rows[0]))
                continue

            worker_semaphore.release()
        except asyncio.CancelledError:
            raise
        except Exception as e:
            logger.error("Unexpected poller error: %s", e)

        if wake_event is not None:
            wake_event.clear()
            try:
                await asyncio.wait_for(wake_event.wait(), timeout=2.0)
            except asyncio.TimeoutError:
                pass
        else:
            await asyncio.sleep(2.0)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global wake_event
    wake_event = asyncio.Event()
    await asyncio.to_thread(recover_zombie_jobs)
    poller_task = asyncio.create_task(_queue_poller())
    try:
        yield
    finally:
        poller_task.cancel()
        try:
            await poller_task
        except asyncio.CancelledError:
            pass


app = FastAPI(title="Vimo Worker", lifespan=lifespan)


def _base_ydl_opts(reel_id: str, use_cookies: bool = True) -> dict:
    opts: dict = {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
    }
    if use_cookies and os.path.isfile(COOKIES_PATH):
        tmp_cookies = f"/tmp/{reel_id}_cookies.txt"
        if not os.path.isfile(tmp_cookies):
            shutil.copyfile(COOKIES_PATH, tmp_cookies)
        opts["cookiefile"] = tmp_cookies
    return opts


def _classify_download_error(err_msg: str) -> WorkerError:
    lower = err_msg.lower()
    if any(
        k in lower
        for k in (
            "login required",
            "cookies",
            "private",
            "sign in",
            "isn't available to everyone",
            "certain audiences",
            "401",
            "403",
        )
    ):
        return WorkerError("LOGIN_REQUIRED", f"비공개 계정이거나 로그인이 필요한 영상입니다: {err_msg[:300]}")
    if any(k in lower for k in ("unsupported url", "not a valid url")):
        return WorkerError("INVALID_URL", f"지원하지 않는 URL 형식입니다: {err_msg[:300]}")
    return WorkerError("DOWNLOAD_FAILED", f"영상 다운로드 실패: {err_msg[:300]}")


def _is_allowed_media_url(url: str) -> bool:
    try:
        parsed = urlparse(url)
    except Exception:
        return False
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return False
    host = parsed.hostname.lower().removeprefix("www.")
    return any(host == allowed or host.endswith(f".{allowed}") for allowed in ALLOWED_MEDIA_HOSTS)


def _resolve_share_url(url: str) -> str:
    """인스타그램 /share/... 단축 URL을 최종 /reel/... 또는 /p/... URL로 해석한다."""
    if "instagram.com/share/" not in url and "instagr.am/share/" not in url:
        return url
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            final_url = resp.geturl()
            if (
                final_url
                and _is_allowed_media_url(final_url)
                and ("/reel/" in final_url or "/reels/" in final_url or "/p/" in final_url)
            ):
                return final_url.split("?")[0]
    except Exception as e:
        logger.warning("Failed to resolve Instagram share URL %s: %s", url, e)
    return url


def _ig_shortcode_to_id(shortcode: str) -> int:
    alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_"
    media_id = 0
    for ch in shortcode:
        media_id = media_id * 64 + alpha.index(ch)
    return media_id


def _fetch_instagram_photo_post(url: str, reel_id: str) -> dict:
    """영상 없는 인스타그램 사진/캐러셀(/p/...) 게시물의 이미지와 캡션을 가져온다."""
    m = re.search(r"/p/([^/?#]+)", url)
    if not m:
        raise WorkerError("DOWNLOAD_FAILED", "인스타그램 게시물 코드를 찾을 수 없습니다.")

    mid = _ig_shortcode_to_id(m.group(1))
    handlers = []
    if os.path.isfile(COOKIES_PATH):
        cj = http.cookiejar.MozillaCookieJar(COOKIES_PATH)
        cj.load(ignore_discard=True, ignore_expires=True)
        handlers.append(urllib.request.HTTPCookieProcessor(cj))
    opener = urllib.request.build_opener(*handlers)
    req = urllib.request.Request(
        f"https://www.instagram.com/api/v1/media/{mid}/info/",
        headers={
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "X-IG-App-ID": "936619743392459",
            "X-Requested-With": "XMLHttpRequest",
        },
    )
    try:
        data = json.loads(opener.open(req, timeout=15).read().decode("utf-8"))
        item = (data.get("items") or [None])[0]
        if not item:
            raise WorkerError("DOWNLOAD_FAILED", "게시물 정보를 가져오지 못했습니다.")
    except WorkerError:
        raise
    except Exception as e:
        raise _classify_download_error(str(e)) from e

    carousel = item.get("carousel_media") or [item]
    image_paths: list[str] = []
    for idx, media in enumerate(carousel[:10]):
        cands = (media.get("image_versions2") or {}).get("candidates") or []
        if not cands:
            continue
        img_url = cands[0].get("url")
        if not img_url:
            continue
        img_path = f"/tmp/{reel_id}_img_{idx}.jpg"
        try:
            with opener.open(img_url, timeout=15) as resp, open(img_path, "wb") as f:
                f.write(resp.read())
            image_paths.append(img_path)
        except Exception as e:
            logger.warning("Failed to download carousel image %d for %s: %s", idx, reel_id, e)

    if not image_paths:
        raise WorkerError("DOWNLOAD_FAILED", "게시물에서 이미지를 추출하지 못했습니다.")

    return {
        "image_paths": image_paths,
        "author_name": (item.get("user") or {}).get("username") or "",
        "original_caption": (item.get("caption") or {}).get("text") or "",
        "duration_sec": 0,
    }


def download_and_compress_video(url: str, reel_id: str) -> dict:
    """1) 메타데이터 선조회(180s/50MB 가드) -> 2) <=720p 다운로드 -> 3) ffmpeg 480p 1fps 압축."""
    glued = re.search(r"https?://", url[8:], re.IGNORECASE)
    if glued:
        url = url[: 8 + glued.start()]
    if not _is_allowed_media_url(url):
        raise WorkerError("INVALID_URL", "인스타그램 또는 유튜브 URL만 지원합니다.")
    url = _resolve_share_url(url)
    # Step 1: 메타데이터 선조회 (만료된 쿠키로 401/403 발생 시 쿠키 없이 자동 폴백)
    use_cookies = os.path.isfile(COOKIES_PATH)
    probe_opts = _base_ydl_opts(reel_id, use_cookies=use_cookies)
    try:
        with yt_dlp.YoutubeDL(probe_opts) as ydl:
            info = ydl.extract_info(url, download=False)
    except Exception as e:
        err_lower = str(e).lower()
        if use_cookies and any(k in err_lower for k in ("401", "403", "login required", "cookies")):
            logger.warning("Cookie-authenticated probe failed for %s; retrying without cookies", reel_id)
            use_cookies = False
            try:
                with yt_dlp.YoutubeDL(_base_ydl_opts(reel_id, use_cookies=False)) as ydl:
                    info = ydl.extract_info(url, download=False)
            except Exception as e2:
                if "no video formats found" in str(e2).lower() and "/p/" in url:
                    return _fetch_instagram_photo_post(url, reel_id)
                raise _classify_download_error(str(e2)) from e2
        elif "no video formats found" in err_lower and "/p/" in url:
            return _fetch_instagram_photo_post(url, reel_id)
        else:
            raise _classify_download_error(str(e)) from e

    if not info:
        raise WorkerError("DOWNLOAD_FAILED", "영상 메타데이터를 가져오지 못했습니다.")

    duration = int(info.get("duration") or 0)
    filesize = info.get("filesize") or info.get("filesize_approx") or 0

    if duration > MAX_DURATION_SEC:
        raise WorkerError(
            "MEDIA_TOO_LARGE",
            f"영상 길이({duration}초)가 제한({MAX_DURATION_SEC}초)을 초과했습니다.",
        )
    if filesize and filesize > MAX_FILESIZE_BYTES:
        raise WorkerError(
            "MEDIA_TOO_LARGE",
            f"영상 용량({filesize // (1024 * 1024)}MB)이 제한(50MB)을 초과했습니다.",
        )

    # Step 2: <=720p 우선 다운로드
    raw_template = f"/tmp/{reel_id}_raw.%(ext)s"
    dl_opts = {
        **_base_ydl_opts(reel_id, use_cookies=use_cookies),
        "outtmpl": raw_template,
        "format": (
            "bestvideo[height<=720][ext=mp4]+bestaudio[ext=m4a]/"
            "best[height<=720][ext=mp4]/"
            "bestvideo[height<=720]+bestaudio/"
            "best[ext=mp4]/best"
        ),
        "merge_output_format": "mp4",
        "max_filesize": MAX_FILESIZE_BYTES,
    }

    try:
        with yt_dlp.YoutubeDL(dl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
    except Exception as e:
        raise _classify_download_error(str(e)) from e

    raw_files = glob.glob(f"/tmp/{reel_id}_raw.*")
    if not raw_files:
        raise WorkerError("DOWNLOAD_FAILED", "다운로드된 영상 파일을 찾을 수 없습니다.")
    raw_path = raw_files[0]

    if os.path.getsize(raw_path) > MAX_FILESIZE_BYTES:
        raise WorkerError("MEDIA_TOO_LARGE", "다운로드된 파일 크기가 50MB를 초과했습니다.")

    # Step 3: ffmpeg 경량 트랜스코딩 (세로 480px, 60초 이하 2fps / 초과 1fps, 모노 16kHz 48kbps)
    actual_duration = int(info.get("duration") or duration or 0)
    if actual_duration <= 0:
        try:
            probe = subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", raw_path],
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=10,
            )
            if probe.returncode == 0 and probe.stdout.strip():
                actual_duration = int(float(probe.stdout.strip()))
        except Exception:
            pass
    target_fps = 1 if actual_duration > 60 else 2
    opt_path = f"/tmp/{reel_id}_opt.mp4"
    cmd = [
        "ffmpeg",
        "-y",
        "-i",
        raw_path,
        "-vf",
        f"scale=-2:480,fps={target_fps}",
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "28",
        "-ac",
        "1",
        "-ar",
        "16000",
        "-b:a",
        "48k",
        opt_path,
    ]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0 or not os.path.isfile(opt_path):
        logger.warning("ffmpeg optimization failed, falling back to raw file: %s", proc.stderr[-300:])
        final_path = raw_path
    else:
        final_path = opt_path

    return {
        "file_path": final_path,
        "author_name": info.get("uploader") or info.get("channel") or "",
        "original_caption": info.get("description") or info.get("title") or "",
        "duration_sec": actual_duration,
        "video_fps": target_fps,
    }


def get_user_categories(user_id: str) -> list[str]:
    try:
        res = (
            supabase.table("profiles")
            .select("categories")
            .eq("id", user_id)
            .maybe_single()
            .execute()
        )
        cats = (res.data or {}).get("categories")
        if isinstance(cats, list) and len(cats) > 0:
            cleaned = [str(c).strip() for c in cats if str(c).strip()]
            if "기타" not in cleaned:
                cleaned.append("기타")
            return cleaned
    except Exception as e:
        logger.warning("Failed to fetch user categories for %s: %s", user_id, e)
    return list(DEFAULT_CATEGORIES)


def analyze_with_gemini(
    media: dict, caption: str, user_categories: list[str]
) -> ReelAnalysis:
    uploaded_file = None
    try:
        image_paths = media.get("image_paths")
        if image_paths:
            media_parts = []
            for p in image_paths:
                with open(p, "rb") as f:
                    media_parts.append(types.Part.from_bytes(data=f.read(), mime_type="image/jpeg"))
        else:
            uploaded_file = gemini_client.files.upload(file=media["file_path"])

            for _ in range(45):
                file_info = gemini_client.files.get(name=uploaded_file.name)
                state_name = getattr(file_info.state, "name", str(file_info.state))
                if state_name == "ACTIVE":
                    break
                if state_name == "FAILED":
                    raise WorkerError("LLM_ERROR", "Gemini File API 영상 인코딩에 실패했습니다.")
                time.sleep(1)
            else:
                raise WorkerError("LLM_ERROR", "Gemini File API 처리 대기 시간이 초과되었습니다.")
            video_fps = int(media.get("video_fps") or 2)
            media_parts = [
                types.Part(
                    file_data=types.FileData(
                        file_uri=uploaded_file.uri,
                        mime_type=uploaded_file.mime_type or "video/mp4",
                    ),
                    video_metadata=types.VideoMetadata(fps=video_fps),
                )
            ]

        prompt_with_cats = SYSTEM_PROMPT.format(
            user_categories=", ".join(user_categories)
        )
        user_prompt = f"{prompt_with_cats}\n\n[원본 캡션 참고]\n{caption[:1500]}"

        response = gemini_client.models.generate_content(
            model=GEMINI_TEXT_MODEL,
            contents=[*media_parts, user_prompt],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ReelAnalysis,
                temperature=0.2,
                thinking_config=types.ThinkingConfig(thinking_budget=512),
            ),
        )

        if not response.text:
            raise WorkerError("LLM_ERROR", "Gemini 응답 본문이 비어 있습니다.")

        parsed = json.loads(response.text)
        return ReelAnalysis(**parsed)
    except WorkerError:
        raise
    except Exception as e:
        raise WorkerError("LLM_ERROR", f"Gemini 분석 실패: {str(e)[:300]}") from e
    finally:
        if uploaded_file is not None:
            try:
                gemini_client.files.delete(name=uploaded_file.name)
            except Exception:
                pass


def generate_normalized_embedding(analysis: ReelAnalysis) -> list[float] | None:
    """gemini-embedding-001 (768d) 생성 후 L2 정규화 수행."""
    embed_input = (
        f"[{analysis.category}] {analysis.title}\n"
        f"{analysis.one_liner}\n"
        f"{analysis.content_md[:1500]}\n"
        f"태그: {', '.join(analysis.tags)}"
    )
    try:
        res = gemini_client.models.embed_content(
            model="gemini-embedding-001",
            contents=embed_input,
            config=types.EmbedContentConfig(output_dimensionality=768),
        )
        values = list(res.embeddings[0].values)
        norm = math.sqrt(sum(v * v for v in values))
        if norm == 0:
            return None
        return [v / norm for v in values]
    except Exception as e:
        logger.error("Embedding generation failed (non-fatal): %s", e)
        return None


def _process_claimed_reel_sync(reel: dict) -> None:
    reel_id = reel["id"]
    try:
        if not reel.get("source_url"):
            return

        start_version = int(reel.get("version") or 1)

        user_categories = get_user_categories(reel["user_id"])
        meta = download_and_compress_video(reel["source_url"], reel_id)
        analysis = analyze_with_gemini(
            meta, meta["original_caption"], user_categories
        )
        raw_cat = (analysis.category or "").strip()
        analysis.category = raw_cat if raw_cat in user_categories else "기타"
        embedding = generate_normalized_embedding(analysis)

        update_payload: dict = {
            "status": "completed",
            "completed_at": datetime.now(timezone.utc).isoformat(),
            "author_name": meta["author_name"],
            "original_caption": meta["original_caption"],
            "duration_sec": meta["duration_sec"],
            "info_density": analysis.info_density,
            "entities": analysis.entities.model_dump(),
            "title": analysis.title,
            "category": analysis.category,
            "one_liner": analysis.one_liner,
            "key_points": analysis.key_points,
            "content_md": analysis.content_md,
            "tags": analysis.tags,
            "transcript": analysis.transcript,
            "is_user_edited": False,
            "version": start_version + 1,
        }
        if embedding is not None:
            update_payload["embedding"] = embedding

        upd = (
            supabase.table("reels")
            .update(update_payload)
            .eq("id", reel_id)
            .eq("version", start_version)
            .execute()
        )
        if not upd.data:
            # 분석 중 사용자가 에디터에서 먼저 수정한 경우 사용자 본문·버전·임베딩은 건드리지 않고 메타데이터만 반영
            latest = supabase.table("reels").select("version").eq("id", reel_id).maybe_single().execute()
            latest_ver = int((latest.data or {}).get("version") or start_version)
            fallback_payload = {
                "status": "completed",
                "completed_at": update_payload["completed_at"],
                "author_name": meta["author_name"],
                "original_caption": meta["original_caption"],
                "duration_sec": meta["duration_sec"],
                "transcript": analysis.transcript,
            }
            supabase.table("reels").update(fallback_payload).eq("id", reel_id).eq("version", latest_ver).execute()
            logger.warning("Version conflict during analysis for reel_id=%s; preserved user edits", reel_id)
        logger.info("Completed reel_id=%s category=%s", reel_id, analysis.category)

    except WorkerError as we:
        logger.warning("WorkerError reel_id=%s code=%s msg=%s", reel_id, we.code, we.message)
        supabase.table("reels").update(
            {
                "status": "failed",
                "error_code": we.code,
                "error_message": we.message[:500],
            }
        ).eq("id", reel_id).execute()
    except Exception as e:
        logger.exception("Unexpected error reel_id=%s", reel_id)
        supabase.table("reels").update(
            {
                "status": "failed",
                "error_code": "UNKNOWN",
                "error_message": str(e)[:500],
            }
        ).eq("id", reel_id).execute()
    finally:
        for temp_file in glob.glob(f"/tmp/{reel_id}*"):
            try:
                os.remove(temp_file)
            except OSError:
                pass


@app.get("/health")
def health_check():
    return {"status": "ok"}


@app.post("/process", status_code=202)
async def enqueue_process(
    payload: ProcessRequest,
    x_worker_secret: str = Header(default=""),
):
    if not hmac.compare_digest(x_worker_secret, WORKER_SECRET):
        raise HTTPException(status_code=401, detail="Unauthorized worker request")

    if wake_event is not None:
        wake_event.set()
    return {"status": "accepted", "reel_id": payload.reel_id}

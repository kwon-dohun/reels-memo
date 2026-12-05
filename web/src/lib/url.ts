import type { ReelPlatform } from "./types";

export interface NormalizedUrl {
  canonicalUrl: string;
  platform: ReelPlatform;
}

/**
 * Normalizes Instagram Reels/Posts and YouTube Shorts URLs to a canonical form
 * so duplicate submissions are caught by the DB partial unique index.
 */
export function normalizeMediaUrl(rawUrl: string): NormalizedUrl {
  const trimmed = rawUrl.trim();
  const urlMatch = trimmed.match(/https?:\/\/(?:(?!https?:\/\/)[^\s<>"'])+/i);
  const candidate = urlMatch ? urlMatch[0].replace(/[),.;]+$/, "") : trimmed;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    throw new Error("유효한 URL 형식이 아닙니다.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("http 또는 https URL만 지원합니다.");
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  const pathParts = parsed.pathname.split("/").filter(Boolean);

  if (host === "instagram.com" || host === "instagr.am") {
    // /reel/{code}, /reels/{code}, /p/{code}, /share/{code}, or /{username}/reel/{code}
    const reelIdx = pathParts.findIndex((p) => p === "reel" || p === "reels");
    if (reelIdx !== -1 && pathParts[reelIdx + 1]) {
      return {
        canonicalUrl: `https://www.instagram.com/reel/${pathParts[reelIdx + 1]}`,
        platform: "instagram",
      };
    }
    const postIdx = pathParts.findIndex((p) => p === "p");
    if (postIdx !== -1 && pathParts[postIdx + 1]) {
      return {
        canonicalUrl: `https://www.instagram.com/p/${pathParts[postIdx + 1]}`,
        platform: "instagram",
      };
    }
    if (pathParts[0] === "share" && pathParts[1]) {
      return {
        canonicalUrl: `https://www.instagram.com/share/${pathParts[1]}`,
        platform: "instagram",
      };
    }
    throw new Error("지원하지 않는 인스타그램 URL 형식입니다.");
  }

  if (host === "youtube.com" || host === "m.youtube.com") {
    if (pathParts[0] === "shorts" && pathParts[1]) {
      return {
        canonicalUrl: `https://www.youtube.com/shorts/${pathParts[1]}`,
        platform: "youtube",
      };
    }
    const v = parsed.searchParams.get("v");
    if (pathParts[0] === "watch" && v) {
      return {
        canonicalUrl: `https://www.youtube.com/watch?v=${v}`,
        platform: "youtube",
      };
    }
    throw new Error("지원하지 않는 유튜브 URL 형식입니다.");
  }

  if (host === "youtu.be" && pathParts[0]) {
    return {
      canonicalUrl: `https://www.youtube.com/watch?v=${pathParts[0]}`,
      platform: "youtube",
    };
  }

  // SSRF 방어: 허용된 플랫폼 호스트(인스타그램·유튜브) 외 임의 URL 차단
  throw new Error("인스타그램 또는 유튜브 URL만 지원합니다.");
}

import type { ReelPlatform } from "./types";

export interface NormalizedUrl {
  canonicalUrl: string;
  platform: ReelPlatform;
}

const TRACKING_PARAMS = new Set([
  "igsh",
  "igshid",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "fbclid",
  "si",
  "feature",
]);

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
    // /reel/{code}, /reels/{code}, /p/{code}, or /{username}/reel/{code}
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
  }

  if (host === "youtu.be" && pathParts[0]) {
    return {
      canonicalUrl: `https://www.youtube.com/watch?v=${pathParts[0]}`,
      platform: "youtube",
    };
  }

  // Fallback for other URLs: strip known tracking params and trailing slash
  for (const key of Array.from(parsed.searchParams.keys())) {
    if (TRACKING_PARAMS.has(key.toLowerCase())) {
      parsed.searchParams.delete(key);
    }
  }
  parsed.hash = "";
  const cleaned = parsed.toString().replace(/\/+$/, "");

  return {
    canonicalUrl: cleaned,
    platform: host.includes("instagram")
      ? "instagram"
      : host.includes("youtube")
        ? "youtube"
        : "other",
  };
}

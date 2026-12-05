export const DEFAULT_CATEGORIES = [
  "개발",
  "진로",
  "취미",
  "여행",
  "레시피",
  "가볼만한곳",
  "기타",
] as const;

export const MAX_CATEGORIES = 15;

export type Category = string;

export function normalizeCategories(cats?: string[] | null): string[] {
  if (!Array.isArray(cats) || cats.length === 0) {
    return [...DEFAULT_CATEGORIES];
  }
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of cats) {
    const trimmed = String(raw ?? "").trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      result.push(trimmed);
    }
  }
  if (!seen.has("기타")) {
    result.push("기타");
  }
  return result.slice(0, MAX_CATEGORIES);
}

export type ReelPlatform = "instagram" | "youtube" | "manual" | "other";
export type ReelStatus = "pending" | "processing" | "completed" | "failed";
export type InfoDensity = "high" | "medium" | "low_or_meme";

export type ErrorCode =
  | "INVALID_URL"
  | "DOWNLOAD_FAILED"
  | "LOGIN_REQUIRED"
  | "MEDIA_TOO_LARGE"
  | "LLM_ERROR"
  | "WORKER_INTERRUPTED"
  | "UNKNOWN";

export interface ExtractedEntities {
  tools_or_brands?: string[];
  places?: string[];
  numbers_and_ratios?: string[];
}

export type ReelKind = "memo" | "todo";

export interface Reel {
  id: string;
  user_id: string;
  kind?: ReelKind;
  source_url: string | null;
  canonical_url: string | null;
  platform: ReelPlatform;
  status: ReelStatus;
  attempt_count: number;
  error_code: ErrorCode | null;
  error_message: string | null;
  processing_started_at: string | null;
  completed_at: string | null;
  author_name: string | null;
  original_caption: string | null;
  duration_sec: number | null;
  info_density: InfoDensity | null;
  entities: ExtractedEntities;
  title: string | null;
  category: Category;
  one_liner: string | null;
  key_points: string[];
  content_md: string;
  tags: string[];
  transcript: string | null;
  is_user_edited: boolean;
  is_favorite: boolean;
  is_pinned: boolean;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  display_name: string | null;
  ingest_key_hash?: string | null;
  categories?: string[];
  created_at: string;
}

export interface HybridSearchHit {
  id: string;
  title: string | null;
  category: Category;
  one_liner: string | null;
  tags: string[];
  score: number;
}

export interface RelatedReelHit {
  id: string;
  title: string | null;
  category: Category;
  similarity: number;
}

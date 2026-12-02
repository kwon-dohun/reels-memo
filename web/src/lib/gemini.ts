import { GoogleGenAI } from "@google/genai";

const GEMINI_TEXT_MODEL =
  process.env.GEMINI_TEXT_MODEL?.trim() || "gemini-3.1-flash-lite";

let aiClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY is not configured");
    }
    aiClient = new GoogleGenAI({ apiKey });
  }
  return aiClient;
}

export function buildEmbeddingInput(params: {
  category: string;
  title: string | null;
  one_liner: string | null;
  content_md: string;
  tags: string[];
}): string {
  const title = params.title ?? "";
  const oneLiner = params.one_liner ?? "";
  const body = (params.content_md ?? "").slice(0, 1500);
  const tags = (params.tags ?? []).join(", ");
  return `[${params.category}] ${title}\n${oneLiner}\n${body}\n태그: ${tags}`;
}

/**
 * Generates a 768-dimensional L2-normalized embedding using gemini-embedding-001.
 */
export async function generateNormalizedEmbedding(
  text: string
): Promise<number[] | null> {
  const trimmed = text.trim();
  if (!trimmed) return null;

  const ai = getGeminiClient();
  const res = await ai.models.embedContent({
    model: "gemini-embedding-001",
    contents: trimmed,
    config: { outputDimensionality: 768 },
  });

  const values = res.embeddings?.[0]?.values;
  if (!values || values.length === 0) return null;

  const norm = Math.sqrt(values.reduce((acc, v) => acc + v * v, 0));
  if (norm === 0) return null;

  return values.map((v) => v / norm);
}

export interface ReclassifyMemoInput {
  id: string;
  title: string | null;
  one_liner: string | null;
  tags: string[];
  category: string;
}

/**
 * Batch-reclassifies existing memos into the user's current category list using Gemini.
 */
export async function reclassifyMemosWithGemini(
  memos: ReclassifyMemoInput[],
  categories: string[]
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (memos.length === 0 || categories.length === 0) return result;

  const allowed = new Set(categories);
  const ai = getGeminiClient();

  const CHUNK_SIZE = 40;
  for (let i = 0; i < memos.length; i += CHUNK_SIZE) {
    const chunk = memos.slice(i, i + CHUNK_SIZE);
    const items = chunk.map((m) => ({
      id: m.id,
      title: m.title ?? "",
      one_liner: m.one_liner ?? "",
      tags: (m.tags ?? []).slice(0, 6),
    }));

    const prompt = [
      `아래 메모들을 사용자의 현재 카테고리 목록 중 가장 알맞은 단일 카테고리로 분류하라.`,
      `반드시 허용된 카테고리 목록에 있는 이름만 정확히 사용하고, 적절한 항목이 없으면 "기타"를 선택하라.`,
      `허용 카테고리 목록: ${categories.join(", ")}`,
      `메모 목록(JSON): ${JSON.stringify(items)}`,
      `응답은 반드시 {"assignments": [{"id": "...", "category": "..."}]} 형태의 JSON으로만 반환하라.`,
    ].join("\n");

    const res = await ai.models.generateContent({
      model: GEMINI_TEXT_MODEL,
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        temperature: 0.1,
        thinkingConfig: { thinkingBudget: 0 },
      },
    });

    if (!res.text) continue;
    try {
      const parsed = JSON.parse(res.text) as {
        assignments?: Array<{ id?: string; category?: string }>;
      };
      for (const item of parsed.assignments ?? []) {
        if (!item.id || !item.category) continue;
        const cat = item.category.trim();
        result.set(item.id, allowed.has(cat) ? cat : "기타");
      }
    } catch {
      // ignore malformed chunk JSON
    }
  }

  return result;
}

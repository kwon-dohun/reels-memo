import { GoogleGenAI } from "@google/genai";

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

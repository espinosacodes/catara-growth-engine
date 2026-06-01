import OpenAI from "openai";
import { createHash } from "node:crypto";
import { loadConfig } from "../config.js";
import { logger } from "../logger.js";

export interface EmbeddingResult {
  vector: number[];
  model: string;
  source: "openai" | "deterministic-mock";
}

let openaiClient: OpenAI | null = null;

function getOpenAI(): OpenAI | null {
  if (openaiClient !== null) return openaiClient;
  const cfg = loadConfig();
  if (cfg.OPENAI_API_KEY === undefined || cfg.OPENAI_API_KEY.length === 0) {
    return null;
  }
  openaiClient = new OpenAI({ apiKey: cfg.OPENAI_API_KEY });
  return openaiClient;
}

const STOPWORDS_ES = new Set([
  "el","la","los","las","de","del","y","o","a","en","por","para","con","sin",
  "un","una","unos","unas","que","es","son","ser","fue","ha","han","se","su",
  "sus","al","lo","como","más","menos","pero","si","no","ya","muy","este",
  "esta","estos","estas","ese","esa","esos","esas","cuando","donde","cómo",
  "qué","quién","cuál","entre","sobre","hasta","desde","sin","yo","tú","él",
  "ella","nosotros","ustedes","ellos","ellas","mi","tu","te","me","le","les"
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !STOPWORDS_ES.has(t));
}

/**
 * Deterministic TF-style hashed embedding for offline demos. Same input →
 * same vector across runs. Keyword overlap between query and chunk yields
 * higher cosine similarity, which keeps the RAG demo coherent without
 * needing a real OpenAI key.
 */
function deterministicEmbed(text: string, dims: number): number[] {
  const tokens = tokenize(text);
  if (tokens.length === 0) return new Array<number>(dims).fill(0);

  const vec = new Array<number>(dims).fill(0);
  const weight = 1 / Math.sqrt(tokens.length);

  for (const token of tokens) {
    const hash = createHash("sha256").update(token).digest();
    // Use first 4 bytes as a uint32 → bucket index. Use next 4 bytes
    // (sign bit) to flip the sign so anti-collisions don't all add up.
    const bucket = hash.readUInt32BE(0) % dims;
    const sign = (hash.readUInt32BE(4) & 1) === 0 ? 1 : -1;
    const current = vec[bucket] ?? 0;
    vec[bucket] = current + sign * weight;
  }

  // L2 normalize so cosine similarity behaves.
  let norm = 0;
  for (const v of vec) norm += v * v;
  norm = Math.sqrt(norm);
  if (norm === 0) return vec;
  for (let i = 0; i < dims; i += 1) {
    vec[i] = (vec[i] ?? 0) / norm;
  }
  return vec;
}

export async function embed(text: string): Promise<EmbeddingResult> {
  const cfg = loadConfig();
  const client = getOpenAI();

  if (client === null) {
    logger.warn(
      { dims: cfg.OPENAI_EMBEDDING_DIMENSIONS, model: "deterministic-mock" },
      "OPENAI_API_KEY missing — falling back to deterministic hashed embeddings (offline demo mode)"
    );
    return {
      vector: deterministicEmbed(text, cfg.OPENAI_EMBEDDING_DIMENSIONS),
      model: "deterministic-mock-v1",
      source: "deterministic-mock"
    };
  }

  const response = await client.embeddings.create({
    model: cfg.OPENAI_EMBEDDING_MODEL,
    input: text,
    dimensions: cfg.OPENAI_EMBEDDING_DIMENSIONS
  });

  const first = response.data[0];
  if (first === undefined) {
    throw new Error("OpenAI embeddings API returned no vectors");
  }
  return {
    vector: first.embedding,
    model: cfg.OPENAI_EMBEDDING_MODEL,
    source: "openai"
  };
}

export async function embedBatch(texts: readonly string[]): Promise<EmbeddingResult[]> {
  const cfg = loadConfig();
  const client = getOpenAI();

  if (client === null) {
    return texts.map((t) => ({
      vector: deterministicEmbed(t, cfg.OPENAI_EMBEDDING_DIMENSIONS),
      model: "deterministic-mock-v1",
      source: "deterministic-mock" as const
    }));
  }

  const response = await client.embeddings.create({
    model: cfg.OPENAI_EMBEDDING_MODEL,
    input: texts as string[],
    dimensions: cfg.OPENAI_EMBEDDING_DIMENSIONS
  });

  if (response.data.length !== texts.length) {
    throw new Error(
      `OpenAI returned ${response.data.length} vectors for ${texts.length} inputs`
    );
  }

  return response.data.map((d) => ({
    vector: d.embedding,
    model: cfg.OPENAI_EMBEDDING_MODEL,
    source: "openai" as const
  }));
}

/** pgvector text literal: `[0.123,-0.456,...]`. */
export function toPgVector(vector: readonly number[]): string {
  return `[${vector.join(",")}]`;
}

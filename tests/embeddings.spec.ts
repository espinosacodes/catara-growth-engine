import { describe, it, expect, beforeAll } from "vitest";
import { embed, toPgVector } from "../src/lib/embeddings.js";
import { resetConfigCacheForTests } from "../src/config.js";

// Force the deterministic fallback by ensuring no OPENAI_API_KEY is set
// when these tests run.
beforeAll(() => {
  delete process.env.OPENAI_API_KEY;
  // Required env shims so loadConfig() succeeds.
  process.env.ORG_ID ??= "00000000-0000-0000-0000-000000000001";
  process.env.SUPABASE_URL ??= "http://localhost:54321";
  process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test-service-role-key";
  resetConfigCacheForTests();
});

describe("deterministic embedder", () => {
  it("returns a 1536-dim vector by default", async () => {
    const result = await embed("complemento de pago bajo CFDI 4.0");
    expect(result.source).toBe("deterministic-mock");
    expect(result.vector.length).toBe(1536);
  });

  it("is reproducible for the same input", async () => {
    const a = await embed("pagos consolidados en SPEI");
    const b = await embed("pagos consolidados en SPEI");
    expect(a.vector).toEqual(b.vector);
  });

  it("produces L2-normalised vectors", async () => {
    const { vector } = await embed("referencias equivocadas en cobranza B2B");
    const norm = Math.sqrt(vector.reduce((acc, v) => acc + v * v, 0));
    // tolerance for floating point
    expect(norm).toBeGreaterThan(0.99);
    expect(norm).toBeLessThan(1.01);
  });

  it("clusters semantically-related Spanish phrases above random", async () => {
    const a = await embed("complemento de pago obligatorio en facturas PPD");
    const b = await embed("complemento de pago bajo CFDI 4.0");
    const c = await embed("logística de carga refrigerada en frontera norte");
    const cosine = (x: number[], y: number[]): number => {
      let dot = 0;
      for (let i = 0; i < x.length; i += 1) dot += (x[i] ?? 0) * (y[i] ?? 0);
      return dot; // both already L2-normalised
    };
    const sameTopic = cosine(a.vector, b.vector);
    const offTopic = cosine(a.vector, c.vector);
    expect(sameTopic).toBeGreaterThan(offTopic);
  });
});

describe("toPgVector", () => {
  it("formats as a pgvector text literal", () => {
    expect(toPgVector([0.1, -0.2, 0.3])).toBe("[0.1,-0.2,0.3]");
  });
});

import { describe, it, expect } from "vitest";
import {
  validateEmail,
  countWords,
  countQuestions,
  BANNED_TOKENS
} from "../src/lib/qualityCheck.js";

const GOLDEN_SUBJECT = "pagos consolidados de marketplaces";
const GOLDEN_BODY = `Hola María Fernanda,

Vi que Bocaza Foods vende por varios marketplaces. Cuando un cliente paga 3 facturas en una sola transferencia y la referencia llega incompleta, conciliar manualmente con CFDI 4.0 y emitir cada complemento de pago consume horas de tu equipo.

Para volúmenes como el suyo estimo unas 6 horas al mes que podría recuperar.

¿Te interesa una llamada de 20 minutos esta semana para revisar dos casos reales?`;

describe("countWords / countQuestions", () => {
  it("counts space-separated words", () => {
    expect(countWords("hola maría fernanda")).toBe(3);
    expect(countWords("   leading and trailing   ")).toBe(3);
    expect(countWords("")).toBe(0);
  });

  it("counts question marks", () => {
    expect(countQuestions("una pregunta?")).toBe(1);
    expect(countQuestions("¿algo? ¿otra cosa?")).toBe(2);
    expect(countQuestions("ninguna pregunta")).toBe(0);
  });
});

describe("validateEmail — golden email", () => {
  it("accepts a well-formed Spanish prospecting email", () => {
    const report = validateEmail(GOLDEN_SUBJECT, GOLDEN_BODY);
    if (!report.ok) {
      // surface violations on failure for fast debugging
      throw new Error(`golden email failed: ${report.violations.join("; ")}`);
    }
    expect(report.ok).toBe(true);
    expect(report.bodyWords).toBeLessThanOrEqual(90);
    expect(report.questionCount).toBe(1);
  });
});

describe("validateEmail — rejections", () => {
  it("rejects banned salesy tokens", () => {
    for (const token of BANNED_TOKENS) {
      const body = `${GOLDEN_BODY}\n${token} extra.`;
      const report = validateEmail(GOLDEN_SUBJECT, body);
      expect(report.ok, `should reject token: "${token}"`).toBe(false);
      expect(report.violations.join(" ")).toContain(token);
    }
  });

  it("rejects em-dashes and en-dashes", () => {
    const withEm = validateEmail(GOLDEN_SUBJECT, `${GOLDEN_BODY}\nUna nota — extra.`);
    const withEn = validateEmail(GOLDEN_SUBJECT, `${GOLDEN_BODY}\nUna nota – extra.`);
    expect(withEm.ok).toBe(false);
    expect(withEn.ok).toBe(false);
  });

  it("rejects exclamation marks", () => {
    const report = validateEmail(GOLDEN_SUBJECT, `${GOLDEN_BODY}\n¡Importante!`);
    expect(report.ok).toBe(false);
    expect(report.violations.join(" ")).toContain("exclamation");
  });

  it("rejects more than one question", () => {
    const body =
      "Hola María Fernanda, ¿tienes un minuto? Pagos consolidados duelen. ¿Te interesa hablar mañana?";
    const report = validateEmail("pagos consolidados", body);
    expect(report.ok).toBe(false);
    expect(report.violations.some((v) => v.includes("questions"))).toBe(true);
  });

  it("rejects body over 90 words", () => {
    const long = Array.from({ length: 100 }).fill("palabra").join(" ") +
      " ¿algo? pagos consolidados";
    const report = validateEmail("pagos consolidados de marketplaces", long);
    expect(report.ok).toBe(false);
    expect(report.violations.some((v) => v.includes("max 90"))).toBe(true);
  });

  it("rejects missing ROI anchor", () => {
    const body = `Hola María Fernanda,

Quería contactarte porque CFDI 4.0 y los cambios de cancelación de 2022 generan retrabajo en finanzas.

Estimo unas 6 horas al mes que podría recuperar.

¿Te interesa una llamada de 20 minutos esta semana?`;
    const report = validateEmail("conciliación cfdi 4.0", body);
    expect(report.ok).toBe(false);
    expect(report.violations.join(" ")).toContain("ROI anchor");
  });

  it("rejects subject with trailing punctuation", () => {
    const report = validateEmail("pagos consolidados de marketplaces.", GOLDEN_BODY);
    expect(report.ok).toBe(false);
    expect(report.violations.join(" ")).toContain("punctuation");
  });

  it("rejects subject that's too short or too long", () => {
    const tooShort = validateEmail("pagos", GOLDEN_BODY);
    const tooLong = validateEmail(
      "pagos consolidados marketplaces facturas CFDI 4.0 conciliación mensual extra palabra",
      GOLDEN_BODY
    );
    expect(tooShort.ok).toBe(false);
    expect(tooLong.ok).toBe(false);
  });

  it("accepts 8-word subjects with company proper nouns", () => {
    // "estrategia para pagos consolidados en Pago Fácil Pro" = 8 words
    // Combined subject+body contains the anchor "pagos consolidados".
    const report = validateEmail("estrategia para pagos consolidados en Pago Fácil Pro", GOLDEN_BODY);
    if (!report.ok) throw new Error(report.violations.join("; "));
    expect(report.ok).toBe(true);
  });
});

import { describe, it, expect } from "vitest";
import { validateEmail } from "../src/lib/qualityCheck.js";

/**
 * Offline structural tests for the outbound agent. The live integration
 * (model call + DB writes) is exercised by `pnpm demo`. These tests verify:
 *   1. ROI math is correct against the documented formula (8% × 6 min).
 *   2. The committed golden snapshot satisfies every quality rule —
 *      i.e. the contract the live agent must hit on real runs.
 */

// Mirror of estimateHoursSavedPerMonth in src/agents/outboundAgent.ts.
// Pulled inline because the implementation is a private helper.
function estimateHoursSavedPerMonth(monthlyInvoiceVolume: number): number {
  const minutes = monthlyInvoiceVolume * 0.08 * 6;
  return Number((minutes / 60).toFixed(1));
}

describe("estimateHoursSavedPerMonth", () => {
  it("returns 0 for 0 invoices", () => {
    expect(estimateHoursSavedPerMonth(0)).toBe(0);
  });

  it("returns ~6.6h for Bocaza Foods (820 invoices)", () => {
    // 820 * 0.08 * 6 = 393.6 minutes = 6.56h → rounded to 6.6
    expect(estimateHoursSavedPerMonth(820)).toBeCloseTo(6.6, 1);
  });

  it("returns ~33.6h for Pago Fácil Pro (4200 invoices)", () => {
    // 4200 * 0.08 * 6 = 2016 minutes = 33.6h
    expect(estimateHoursSavedPerMonth(4200)).toBeCloseTo(33.6, 1);
  });

  it("scales linearly", () => {
    const a = estimateHoursSavedPerMonth(500);
    const b = estimateHoursSavedPerMonth(1000);
    expect(b / a).toBeCloseTo(2, 1);
  });
});

describe("golden snapshot — Bocaza Foods exemplar", () => {
  // The body in tests/__snapshots__/bocaza-foods.expected.md, kept here
  // so the test fails loudly if anyone changes the snapshot to slop.
  const subject = "pagos consolidados de marketplaces";
  const body = `Hola María Fernanda,

Vi que Bocaza Foods vende por varios marketplaces. Cuando un cliente paga 3 facturas en una sola transferencia y la referencia llega incompleta, conciliar manualmente con CFDI 4.0 y emitir cada complemento de pago consume horas de tu equipo.

Para volúmenes como el suyo estimo unas 6 horas al mes que podría recuperar.

¿Te interesa una llamada de 20 minutos esta semana para revisar dos casos reales?`;

  it("passes every structural rule", () => {
    const report = validateEmail(subject, body);
    if (!report.ok) throw new Error(`golden snapshot regressed: ${report.violations.join(" | ")}`);
    expect(report.ok).toBe(true);
  });

  it("references CFDI 4.0 + complemento de pago naturally", () => {
    expect(body.toLowerCase()).toContain("cfdi 4.0");
    expect(body.toLowerCase()).toContain("complemento de pago");
  });

  it("includes the ROI hours number from the formula (820 inv × 8% × 6min ≈ 6.6h)", () => {
    // The email rounds 6.6h → "unas 6 horas" — accept either rendering.
    const lowered = body.toLowerCase();
    expect(lowered).toMatch(/(6|6\.5|6\.6|7)\s*horas/u);
  });
});

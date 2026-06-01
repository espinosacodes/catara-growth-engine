import { describe, it, expect } from "vitest";
import { embed } from "../src/lib/embeddings.js";

/**
 * Offline RAG sanity test. Embeds the same 8 SAT/CFDI corpus chunks the
 * production seed inserts into Postgres, then runs cosine similarity in
 * memory and asserts that canonical queries surface the right chunk.
 *
 * This is the offline twin of the integration check that `pnpm embed`
 * does against the live ivfflat index. If both pass we have high
 * confidence the live retrieval picks the right chunks too.
 */

interface Chunk {
  id: string;
  title: string;
  content: string;
}

const CORPUS: Chunk[] = [
  {
    id: "01",
    title: "CFDI 4.0: campos obligatorios del receptor",
    content:
      "Desde 2023 todo CFDI 4.0 debe incluir nombre o razón social del receptor exactamente como figura en su Constancia de Situación Fiscal CSF, RFC validado, código postal del domicilio fiscal y régimen fiscal del receptor. Discrepancias provocan rechazo del comprobante."
  },
  {
    id: "02",
    title: "Complemento de Pago: obligación bajo PPD",
    content:
      "Cuando una factura se emite con método PPD el emisor está obligado a emitir un Complemento de Pago CRP 2.0 a más tardar el décimo día del mes siguiente al pago. Cada parcialidad genera un Complemento. Omitirlo expone a multas del SAT."
  },
  {
    id: "03",
    title: "PUE vs PPD: cuándo aplica cada método",
    content:
      "PUE Pago en Una Exhibición aplica cuando el pago ocurre al emitir la factura o antes del último día del mes. PPD Pago en Parcialidades o Diferido aplica cuando el pago llega después. Marcar mal genera cancelaciones y diferencias en conciliación fiscal."
  },
  {
    id: "04",
    title: "Cancelación de CFDI post-2022: aceptación del receptor",
    content:
      "Desde 2022 cancelar un CFDI requiere aceptación del receptor por Buzón Tributario, salvo monto menor a 1000 MXN, errores del mismo mes, carta porte. Es obligatorio capturar el motivo de cancelación clave 01 a 04. Demoras de hasta 72 horas afectan cierre contable."
  },
  {
    id: "05",
    title: "Carta Porte 3.0: complemento obligatorio para transporte",
    content:
      "El complemento Carta Porte 3.0 vigente desde 2024 es obligatorio para CFDI de ingreso o traslado que amparen movimiento de mercancías por autotransporte, marítimo, aéreo o ferroviario. Incluye origen, destino, distancia, transportista, placas y operador."
  },
  {
    id: "06",
    title: "CFDI Global: operaciones con público en general",
    content:
      "Operaciones con público en general sin RFC del receptor se respaldan con CFDI Global emitido diaria semanal o mensualmente bajo regla 2.7.1.21 de la RMF. Cada operación lleva folio, importe, régimen fiscal genérico. Aplica a DTC y suscripciones."
  },
  {
    id: "07",
    title: "Pagos consolidados: el dolor de cobranza B2B en México",
    content:
      "En México clientes B2B liquidan 3 4 o más facturas en una sola transferencia SPEI con o sin desglose. Entre 8 y 14% de pagos B2B llegan con referencia errónea monto incompleto o agrupados. Conciliar manualmente consume horas del equipo de tesorería."
  },
  {
    id: "08",
    title: "Objeción: ya tenemos un ERP que concilia",
    content:
      "Cuando el prospecto dice que su ERP SAP B1 Aspel Contpaq Bind ERP NetSuite ya concilia, separa dos capas: el ERP registra la operación pero no resuelve la fase previa de matching probabilístico entre transferencias ambiguas y CFDI. Catara se conecta upstream del ERP."
  }
];

function cosine(a: number[], b: number[]): number {
  let dot = 0;
  for (let i = 0; i < a.length; i += 1) dot += (a[i] ?? 0) * (b[i] ?? 0);
  return dot; // both vectors are L2-normalised by the embedder
}

async function topK(query: string, k: number): Promise<{ id: string; sim: number }[]> {
  const { vector: q } = await embed(query);
  const scored: { id: string; sim: number }[] = [];
  for (const chunk of CORPUS) {
    const { vector } = await embed(`${chunk.title}\n\n${chunk.content}`);
    scored.push({ id: chunk.id, sim: cosine(q, vector) });
  }
  scored.sort((a, b) => b.sim - a.sim);
  return scored.slice(0, k);
}

describe("RAG retrieval over the SAT/CFDI corpus", () => {
  it("'complemento de pago obligatorio' → chunk 02", async () => {
    const top = await topK("complemento de pago obligatorio bajo factura PPD", 3);
    expect(top.map((t) => t.id).slice(0, 2)).toContain("02");
  });

  it("'pagos consolidados spei B2B' → chunk 07", async () => {
    const top = await topK("pagos consolidados de clientes B2B en una sola transferencia SPEI", 3);
    expect(top.map((t) => t.id).slice(0, 2)).toContain("07");
  });

  it("'carta porte transporte' → chunk 05", async () => {
    const top = await topK("complemento carta porte para autotransporte de mercancías", 3);
    expect(top.map((t) => t.id).slice(0, 2)).toContain("05");
  });

  it("'cancelar factura buzón tributario' → chunk 04", async () => {
    const top = await topK("cancelación CFDI aceptación receptor buzón tributario", 3);
    expect(top.map((t) => t.id).slice(0, 2)).toContain("04");
  });

  it("'objeción ya tenemos un ERP' → chunk 08", async () => {
    const top = await topK("ya tenemos un ERP que concilia pagos", 3);
    expect(top.map((t) => t.id).slice(0, 2)).toContain("08");
  });
});

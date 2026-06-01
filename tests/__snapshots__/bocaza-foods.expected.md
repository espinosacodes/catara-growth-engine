# Golden snapshot — Bocaza Foods cold-email exemplar

> This file is the reference output for the demo. It is the kind of email
> the agent should produce when given lead `11111111-0000-0000-0000-000000000001`
> with the seeded `pain_points` and `monthly_invoice_volume`. It is **not**
> a model output — it's the target. Run `pnpm demo` with `OPENAI_API_KEY`
> set and the streamed result should pass `validateEmail()` against the
> same rules this file satisfies.
>
> Quality gates this file passes (mirrored in `tests/qualityCheck.spec.ts`):
>   • 0 banned tokens · 0 em-dashes · 0 exclamation marks
>   • exactly 1 question · body ≤ 90 words · subject 4-7 words
>   • references at least one ROI anchor (pagos consolidados)
>   • cites CFDI 4.0 / complemento de pago naturally

---

**Para:** mfrobles@bocazafoods.mx
**De:** daniela@catara.mx
**Asunto:** pagos consolidados de marketplaces

Hola María Fernanda,

Vi que Bocaza Foods vende por varios marketplaces. Cuando un cliente paga 3 facturas en una sola transferencia y la referencia llega incompleta, conciliar manualmente con CFDI 4.0 y emitir cada complemento de pago consume horas de tu equipo.

Para volúmenes como el suyo estimo unas 6 horas al mes que podría recuperar.

¿Te interesa una llamada de 20 minutos esta semana para revisar dos casos reales?

Daniela
Catara

---

**ROI math behind the "6 horas al mes":**

- 820 invoices/month × 8% reconciliation error rate = 65.6 problematic invoices
- 6 minutes of manual resolution each = 394 minutes/month ≈ **6.5 hours/month**
- Rounded to 6h in the email body so the number reads natural

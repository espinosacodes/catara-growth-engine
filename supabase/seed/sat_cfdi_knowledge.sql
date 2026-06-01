-- ============================================================================
-- Seed: SAT / CFDI regulatory knowledge chunks for RAG.
-- 8 chunks, locale es-MX. Embeddings populated by `pnpm embed` —
-- the script is idempotent and only fills NULL embeddings.
-- All content reflects rules in effect under CFDI 4.0 and the 2022+ updates.
-- ============================================================================

insert into lead_context_embeddings (
  id, scope, locale, title, content, source_url, metadata
) values
  (
    '22222222-0000-0000-0000-000000000001',
    'regulation',
    'es-MX',
    'CFDI 4.0: campos obligatorios del receptor',
    'Desde el 1 de enero de 2023, todo CFDI 4.0 debe incluir el nombre o razón social del receptor exactamente como figura en su Constancia de Situación Fiscal (CSF), su RFC validado, código postal del domicilio fiscal y el régimen fiscal del receptor. Una discrepancia entre el nombre del receptor en el CFDI y la CSF provoca el rechazo del comprobante. Los emisores deben solicitar la CSF actualizada del receptor antes de timbrar; muchas empresas mexicanas pierden horas de cobranza por facturas rechazadas debido a este cambio.',
    'https://www.sat.gob.mx/cfdi40',
    '{"keywords":["CFDI 4.0","RFC","constancia situación fiscal","régimen fiscal"]}'::jsonb
  ),
  (
    '22222222-0000-0000-0000-000000000002',
    'regulation',
    'es-MX',
    'Complemento de Pago: obligación bajo PPD',
    'Cuando una factura se emite con método de pago PPD (Pago en Parcialidades o Diferido), el emisor está obligado a emitir un Complemento de Pago (CRP 2.0) a más tardar el décimo día natural del mes siguiente a aquel en que se recibió el pago. Cada parcialidad genera un Complemento. Omitir o atrasar el complemento expone al contribuyente a multas del SAT y rompe la trazabilidad fiscal. Para empresas con cientos de cobros mensuales esto significa horas-hombre destinadas a vincular cada SPEI con su factura origen y emitir el CRP correspondiente.',
    'https://www.sat.gob.mx/complemento-pago',
    '{"keywords":["complemento de pago","PPD","CRP 2.0","SPEI"]}'::jsonb
  ),
  (
    '22222222-0000-0000-0000-000000000003',
    'regulation',
    'es-MX',
    'PUE vs PPD: cuándo aplica cada método',
    'PUE (Pago en Una Exhibición) aplica cuando el pago se realiza al momento de emitir la factura o antes del último día del mes. PPD (Pago en Parcialidades o Diferido) aplica cuando el pago se realiza después del último día del mes de emisión, o cuando se acuerda pagar en parcialidades. Marcar incorrectamente PUE cuando el pago llega en meses posteriores genera diferencias en la conciliación fiscal y obliga a la cancelación y reemisión del CFDI. En México 6 de cada 10 facturas marcadas PUE terminan pagándose como PPD por descalce de fechas.',
    'https://www.sat.gob.mx/metodos-pago',
    '{"keywords":["PUE","PPD","método de pago","conciliación"]}'::jsonb
  ),
  (
    '22222222-0000-0000-0000-000000000004',
    'regulation',
    'es-MX',
    'Cancelación de CFDI post-2022: aceptación del receptor',
    'A partir de 2022 el SAT exige que toda cancelación de CFDI cuente con la aceptación expresa del receptor a través del Buzón Tributario, salvo excepciones específicas (monto menor a 1,000 MXN, errores dentro del mismo mes de emisión, traslados con carta porte, entre otras). Adicionalmente desde 2022 es obligatorio capturar el motivo de cancelación (clave 01 a 04) en cada solicitud. Esto significa que correcciones que antes eran inmediatas hoy pueden tardar 72 horas o quedar bloqueadas, afectando el cierre contable mensual.',
    'https://www.sat.gob.mx/cancelacion-cfdi',
    '{"keywords":["cancelación CFDI","buzón tributario","motivo de cancelación"]}'::jsonb
  ),
  (
    '22222222-0000-0000-0000-000000000005',
    'regulation',
    'es-MX',
    'Carta Porte 3.0: complemento obligatorio para transporte',
    'El complemento Carta Porte 3.0, vigente desde 2024, es obligatorio para cualquier CFDI de tipo Ingreso o Traslado que ampare el movimiento de mercancías por autotransporte, marítimo, aéreo o ferroviario en territorio nacional. Debe incluir origen, destino, distancia recorrida, datos del transportista, placas y operador. Para empresas de logística y distribución cada Carta Porte mal emitida implica detenciones en retén, multas y rechazo del CFDI por parte del cliente final.',
    'https://www.sat.gob.mx/carta-porte',
    '{"keywords":["carta porte","transporte","logística","traslado"]}'::jsonb
  ),
  (
    '22222222-0000-0000-0000-000000000006',
    'regulation',
    'es-MX',
    'CFDI Global: operaciones con público en general',
    'Las operaciones con el público en general (ventas sin RFC del receptor) deben respaldarse con un CFDI Global que puede emitirse de forma diaria, semanal o mensual según la regla 2.7.1.21 de la RMF. Cada operación incluida debe tener su número de folio, importe y régimen fiscal genérico. Para comercios DTC y suscripciones digitales el correcto cálculo del CFDI Global semanal evita observaciones del SAT y simplifica la conciliación de plataformas de cobro como Conekta, Stripe o Mercado Pago.',
    'https://www.sat.gob.mx/cfdi-global',
    '{"keywords":["CFDI global","público en general","DTC","RMF"]}'::jsonb
  ),
  (
    '22222222-0000-0000-0000-000000000007',
    'industry_insight',
    'es-MX',
    'Pagos consolidados: el dolor de cobranza B2B en México',
    'En México es práctica común que un cliente B2B liquide 3, 4 o más facturas en una sola transferencia SPEI, con o sin desglose en el concepto. Estudios sectoriales estiman que entre el 8% y el 14% de los pagos B2B llegan con referencia errónea, monto incompleto o agrupados. Cada pago consolidado requiere que el equipo de finanzas concilie manualmente: identificar facturas origen, validar el monto neto vs retenciones, emitir el complemento de pago por factura y registrar contablemente. El costo oculto se mide en horas-hombre del área de tesorería y en rotación del equipo contable.',
    null,
    '{"keywords":["pagos consolidados","SPEI","cobranza B2B","conciliación manual"]}'::jsonb
  ),
  (
    '22222222-0000-0000-0000-000000000008',
    'objection_handler',
    'es-MX',
    'Objeción: ya tenemos un ERP que concilia',
    'Cuando el prospecto dice que su ERP (SAP B1, Aspel, Contpaq, Bind ERP, NetSuite) ya concilia pagos, el ángulo correcto es separar dos capas: (1) el ERP registra la operación una vez identificada, pero NO resuelve la fase previa de matching probabilístico entre transferencias bancarias ambiguas y CFDI emitidos; (2) ningún ERP en el mercado mexicano hoy maneja pagos consolidados, referencias erróneas o montos incompletos sin intervención humana. Catara se conecta upstream del ERP y entrega al ERP los pagos ya identificados y vinculados a sus CFDI. No reemplaza al ERP, lo alimenta.',
    null,
    '{"keywords":["objeción","ERP","SAP","Contpaq","matching"]}'::jsonb
  )
on conflict (id) do nothing;

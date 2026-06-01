-- ============================================================================
-- Seed: demo organization + 10 Mexican SME prospects
-- The org_id matches the .env.example default ORG_ID so `pnpm demo` works
-- against a freshly migrated DB without any extra wiring.
-- ============================================================================

insert into organizations (id, name, slug)
values (
  '00000000-0000-0000-0000-000000000001',
  'Catara Internal',
  'catara'
)
on conflict (id) do nothing;

-- Industries: e-commerce, logistics, vertical-SaaS, fintech, construction,
-- wholesale, food-DTC, medical, fashion-DTC, agro. All MX, mix of cities.

insert into leads (
  id, org_id, company_name, company_domain, industry, employee_count_range,
  country, city, decision_maker_name, decision_maker_role, decision_maker_email,
  linkedin_url, monthly_invoice_volume, pain_points, pipeline_stage
) values
  (
    '11111111-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000001',
    'Bocaza Foods', 'bocazafoods.mx', 'E-commerce alimentos', '11-50',
    'MX', 'Ciudad de México',
    'María Fernanda Robles', 'CFO', 'mfrobles@bocazafoods.mx',
    'https://www.linkedin.com/in/mfrobles-bocaza',
    820,
    '["pagos consolidados de marketplaces","referencias equivocadas en SPEI","conciliación manual de Mercado Pago vs CFDI"]'::jsonb,
    'new'
  ),
  (
    '11111111-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000001',
    'Logística Norte MX', 'logisticanorte.com.mx', 'Logística y freight', '51-200',
    'MX', 'Monterrey',
    'Jorge Alberto Treviño', 'Director de Finanzas', 'jtrevino@logisticanorte.com.mx',
    'https://www.linkedin.com/in/jorgetrevino-logisticanorte',
    1240,
    '["pagos incompletos en cartas porte","conciliación de complemento de pago","clientes que pagan 3 facturas en una sola transferencia"]'::jsonb,
    'new'
  ),
  (
    '11111111-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000001',
    'Saxum Clínicas', 'saxum.health', 'SaaS vertical (clínicas dentales)', '11-50',
    'MX', 'Guadalajara',
    'Andrea Cervantes', 'Contralora', 'acervantes@saxum.health',
    'https://www.linkedin.com/in/andrea-cervantes-saxum',
    360,
    '["cobranza recurrente con tarjeta vs SPEI","referencias mal capturadas por clínicas","CFDI PUE vs PPD cuando hay reembolsos"]'::jsonb,
    'new'
  ),
  (
    '11111111-0000-0000-0000-000000000004',
    '00000000-0000-0000-0000-000000000001',
    'Pago Fácil Pro', 'pagofacilpro.mx', 'Fintech BNPL', '51-200',
    'MX', 'Ciudad de México',
    'Ricardo Mendoza', 'VP Finanzas', 'rmendoza@pagofacilpro.mx',
    'https://www.linkedin.com/in/ricardomendoza-pagofacil',
    4200,
    '["altos volúmenes de pagos parciales","conciliación con múltiples cuentas bancarias","timbrado masivo de complementos de pago"]'::jsonb,
    'new'
  ),
  (
    '11111111-0000-0000-0000-000000000005',
    '00000000-0000-0000-0000-000000000001',
    'Construcciones Maya', 'construccionesmaya.mx', 'Construcción y obra civil', '51-200',
    'MX', 'Mérida',
    'Luis Felipe Canto', 'Director Administrativo', 'lcanto@construccionesmaya.mx',
    'https://www.linkedin.com/in/luisfelipe-canto',
    210,
    '["anticipos vs estimaciones","CFDI con complemento de pago en obras","retenciones de IVA mal aplicadas"]'::jsonb,
    'new'
  ),
  (
    '11111111-0000-0000-0000-000000000006',
    '00000000-0000-0000-0000-000000000001',
    'DistribuyaMX', 'distribuyamx.com', 'Mayoreo y distribución', '51-200',
    'MX', 'Puebla',
    'Patricia Ovalle', 'Gerente de Tesorería', 'povalle@distribuyamx.com',
    'https://www.linkedin.com/in/patriciaovalle-distribuyamx',
    1830,
    '["pagos consolidados de cadenas comerciales","descuentos no acordados aplicados al pago","cancelaciones de CFDI post-2022"]'::jsonb,
    'new'
  ),
  (
    '11111111-0000-0000-0000-000000000007',
    '00000000-0000-0000-0000-000000000001',
    'Café del Volcán', 'cafedelvolcan.mx', 'DTC suscripciones', '11-50',
    'MX', 'Xalapa',
    'Daniela Quiroz', 'CFO', 'dquiroz@cafedelvolcan.mx',
    'https://www.linkedin.com/in/danielaquiroz-cafedelvolcan',
    640,
    '["renovaciones de suscripción con tarjeta","SPEI esporádicos sin referencia","operaciones con público en general"]'::jsonb,
    'new'
  ),
  (
    '11111111-0000-0000-0000-000000000008',
    '00000000-0000-0000-0000-000000000001',
    'MediKit Salud', 'medikitsalud.com.mx', 'Distribución médica', '11-50',
    'MX', 'Querétaro',
    'Héctor Solís', 'Director de Finanzas', 'hsolis@medikitsalud.com.mx',
    'https://www.linkedin.com/in/hectorsolis-medikit',
    720,
    '["facturación a hospitales con pago a 90 días","retenciones IVA e ISR mal acreditadas","complemento de pago atrasado"]'::jsonb,
    'new'
  ),
  (
    '11111111-0000-0000-0000-000000000009',
    '00000000-0000-0000-0000-000000000001',
    'ModaUrbana Studio', 'modaurbana.studio', 'Moda DTC', '11-50',
    'MX', 'Ciudad de México',
    'Valeria Esquivel', 'Cofundadora y CFO', 'vesquivel@modaurbana.studio',
    'https://www.linkedin.com/in/valeriaesquivel-modaurbana',
    520,
    '["devoluciones cruzadas con notas de crédito","Shopify Payments vs SPEI","CFDI global semanal mal calculado"]'::jsonb,
    'new'
  ),
  (
    '11111111-0000-0000-0000-000000000010',
    '00000000-0000-0000-0000-000000000001',
    'AgroVerde Cooperativa', 'agroverde.coop', 'Agro y exportación', '51-200',
    'MX', 'Culiacán',
    'Sergio Ibarra', 'Tesorero', 'sibarra@agroverde.coop',
    'https://www.linkedin.com/in/sergioibarra-agroverde',
    910,
    '["pagos en USD vs MXN con tipo de cambio diferido","carta porte 3.0 para exportación","CFDI a socios cooperativistas"]'::jsonb,
    'new'
  )
on conflict (id) do nothing;

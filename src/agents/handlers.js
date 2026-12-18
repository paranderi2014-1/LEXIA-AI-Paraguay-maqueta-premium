import { callTool, detectMatter, detectRisk, TOOLS } from './tools.js';
import { isIsoDate, norm, sentences, truncate } from '../util.js';

const DISCLAIMER = 'Asistencia de trabajo: no sustituye el asesoramiento profesional ni el control del texto oficial vigente.';

function out(partial) {
  return {
    summary: '',
    findings: [],
    citations: [],
    warnings: [],
    next_steps: [],
    status: 'completado',
    ...partial,
  };
}

function sourceCitation(source) {
  const verified = Boolean(source.checked_at) && source.validity === 'vigente';
  return {
    reference: `${source.title}${source.article ? `, artículo ${source.article}` : ''}`,
    source_id: source.id,
    status: verified ? 'verificada' : 'no_verificada',
    detail: verified
      ? `Fuente registrada y verificada el ${source.checked_at}.`
      : 'Fuente registrada en el corpus sin verificación de vigencia completa.',
  };
}

function findCaseDocs(ctx, input) {
  const caseId = input.case_id || ctx.caseId;
  if (!caseId) return { caseRow: null, docs: [] };
  const caseRow = callTool(ctx, 'case.read', { case_id: caseId });
  const docs = callTool(ctx, 'case.documents', { case_id: caseId });
  return { caseRow, docs };
}

function textOrDoc(ctx, input) {
  if (input.text && String(input.text).trim()) return String(input.text);
  if (input.document_id) {
    const doc = callTool(ctx, 'document.read', { document_id: input.document_id });
    return String(doc.text || '');
  }
  return '';
}

function citationList(ctx, text) {
  const refs = new Set();
  const patterns = [
    /(?:Ley|Decreto|Resoluci[oó]n|C[oó]digo|Constituci[oó]n)\s*(?:N[°ºo]\.?\s*)?\d{1,6}(?:\s*\/\s*\d{4})?(?:\s*,?\s*art(?:[ií]culo)?\.?\s*\d{1,4}\s*[a-z]?)?/gi,
    /art(?:[ií]culo)?\.?\s*\d{1,4}\s*[a-z]?\s+de\s+(?:la\s+)?(?:Ley|Decreto|C[oó]digo|Constituci[oó]n)\s*(?:N[°ºo]\.?\s*)?\d{1,6}(?:\s*\/\s*\d{4})?/gi,
  ];
  for (const re of patterns) {
    for (const match of String(text).matchAll(re)) refs.add(match[0].replace(/\s+/g, ' ').trim());
  }
  return [...refs].slice(0, 25).map((reference) => callTool(ctx, 'citation.check', { reference }));
}

function hasCitation(text) {
  return /(?:art(?:[ií]culo)?\.?\s*\d)|(?:Ley\s+\d)|(?:C[oó]digo\s+\w+)/i.test(text);
}

export const HANDLERS = {
  orchestrate(ctx, input) {
    const plan = callTool(ctx, 'orchestrator.plan', { query: input.query, matter: input.matter });
    const findings = plan.plan.map((agentId, index) => ({
      title: `Paso ${index + 1}: ${agentId}`,
      detail: 'Módulo seleccionado por el orquestador según materia, riesgo y permisos.',
      basis: 'plan de ejecución',
    }));
    return out({
      summary: `Consulta clasificada como ${plan.matter}. Riesgo ${plan.risk.high ? 'alto: se exige revisión humana' : 'ordinario'}. Plan de ${plan.plan.length} módulos.`,
      findings,
      warnings: plan.risk.high ? [`Señales de riesgo detectadas: ${plan.risk.signals.join(', ')}.`] : [],
      next_steps: ['Ejecutar el plan y verificar cada cita contra el corpus.', DISCLAIMER],
      status: 'planificado',
      plan,
    });
  },

  research(ctx, input) {
    const matter = input.matter || ctx.agent.options.matter || detectMatter(input.query);
    const results = callTool(ctx, 'corpus.search', { query: input.query, matter, limit: 6 });
    const findings = results.map((source) => ({
      title: source.title,
      detail: source.snippet || 'Fuente registrada sin extracto disponible.',
      basis: `${source.doc_type}${source.organ ? ` · ${source.organ}` : ''}${source.number ? ` · ${source.number}` : ''}`,
    }));
    const citations = results.map(sourceCitation);
    let caseInfo = null;
    if (input.case_id || ctx.caseId) {
      const { caseRow, docs } = findCaseDocs(ctx, input);
      caseInfo = { case: caseRow?.code || null, documents: docs.length };
      if (caseRow) {
        findings.push({
          title: `Expediente ${caseRow.code}`,
          detail: `${caseRow.title}. Materia: ${caseRow.matter || 'sin registrar'}. Documentos disponibles: ${docs.length}.`,
          basis: 'expediente autorizado',
        });
      }
    }
    const warnings = [];
    if (results.length === 0) warnings.push('No se localizaron fuentes en el corpus de la organización para esta consulta.');
    warnings.push(DISCLAIMER);
    return out({
      summary: results.length
        ? `Se localizaron ${results.length} fuentes relacionadas con la consulta en materia ${matter}.`
        : `No hay evidencia suficiente en el corpus para responder la consulta en materia ${matter}.`,
      findings,
      citations,
      warnings,
      next_steps: results.length
        ? ['Contrastar cada cita con la fuente oficial y su fecha de vigencia.', 'Completar hechos y prueba antes de redactar.']
        : ['Cargar la norma o jurisprudencia aplicable en el corpus antes de responder.'],
      case_info: caseInfo,
    });
  },

  legislation(ctx, input) {
    const query = [input.number, input.query, input.article].filter(Boolean).join(' ');
    const results = callTool(ctx, 'corpus.search', {
      query: query || 'norma',
      docTypes: ['ley', 'codigo', 'decreto', 'resolucion', 'constitucion'],
      limit: 6,
    });
    return out({
      summary: results.length
        ? `Se identificaron ${results.length} normas candidatas en el corpus.`
        : 'No se localizaron normas coincidentes en el corpus.',
      findings: results.map((source) => ({
        title: source.title,
        detail: source.snippet || 'Sin extracto disponible.',
        basis: `${source.doc_type}${source.number ? ` ${source.number}` : ''}${source.validity ? ` · vigencia registrada: ${source.validity}` : ''}`,
      })),
      citations: results.map(sourceCitation),
      warnings: results.length ? [DISCLAIMER] : ['Sin norma localizada: no se debe completar el número ni el artículo por inferencia.'],
      next_steps: ['Confirmar número, artículo y vigencia en la fuente oficial.'],
    });
  },

  jurisprudence(ctx, input) {
    const results = callTool(ctx, 'corpus.search', {
      query: input.query,
      docTypes: ['sentencia', 'acuerdo', 'resolucion_judicial'],
      limit: 6,
    });
    return out({
      summary: results.length
        ? `Se localizaron ${results.length} decisiones judiciales en el corpus.`
        : 'No se localizaron decisiones judiciales en el corpus.',
      findings: results.map((source) => ({
        title: source.title,
        detail: source.snippet || 'Sin extracto disponible.',
        basis: `${source.organ || 'tribunal no registrado'}${source.published_at ? ` · ${source.published_at}` : ''}`,
      })),
      citations: results.map(sourceCitation),
      warnings: results.length ? ['No se afirma carácter vinculante sin fuente que lo acredite.', DISCLAIMER] : ['Sin jurisprudencia localizada.'],
      next_steps: ['Verificar tribunal, fecha y pasaje relevante en la fuente original.'],
    });
  },

  precedent(ctx, input) {
    const results = callTool(ctx, 'corpus.search', {
      query: input.query,
      docTypes: ['sentencia', 'acuerdo'],
      limit: 5,
    });
    const queryTerms = new Set(norm(input.query).split(/\s+/).filter((t) => t.length > 4));
    const findings = results.map((source) => {
      const sourceTerms = new Set(norm(`${source.title} ${source.snippet}`).split(/\s+/).filter((t) => t.length > 4));
      const shared = [...queryTerms].filter((t) => sourceTerms.has(t));
      return {
        title: source.title,
        detail: shared.length
          ? `Coincidencias textuales: ${shared.slice(0, 6).join(', ')}. Revisar ratio y diferencias de hechos.`
          : 'Sin coincidencias textuales suficientes: la analogía no está demostrada.',
        basis: source.snippet || '',
      };
    });
    return out({
      summary: results.length
        ? `Se compararon ${results.length} decisiones con el problema planteado.`
        : 'No hay decisiones previas en el corpus para comparar.',
      findings,
      citations: results.map(sourceCitation),
      warnings: ['La similitud textual no demuestra identidad de hechos ni obligatoriedad del precedente.', DISCLAIMER],
      next_steps: ['Revisar cada decisión completa y sus límites de aplicación.'],
    });
  },

  interpret(ctx, input) {
    let source = null;
    if (input.source_id) source = callTool(ctx, 'corpus.get', { source_id: input.source_id });
    else {
      const results = callTool(ctx, 'corpus.search', { query: input.query || input.facts || 'norma', limit: 1 });
      if (results.length) source = callTool(ctx, 'corpus.get', { source_id: results[0].id });
    }
    if (!source) {
      return out({
        summary: 'No hay una disposición localizada en el corpus para interpretar.',
        warnings: ['No se interpreta un texto inexistente. Cargue la norma en el corpus.'],
        next_steps: ['Incorporar la norma con su artículo y fecha de verificación.'],
      });
    }
    const articleNumber = input.article ? String(input.article).trim() : source.article;
    const excerpt = articleNumber
      ? truncate(String(source.text).split(new RegExp(`art(?:[ií]culo)?\\.?\\s*${articleNumber}`, 'i'))[1] || source.text, 700)
      : truncate(source.text, 700);
    return out({
      summary: `Interpretación asistida de "${source.title}"${articleNumber ? `, artículo ${articleNumber}` : ''}.`,
      findings: [
        { title: 'Texto expreso', detail: excerpt || 'El texto no está disponible.', basis: 'fuente del corpus' },
        {
          title: 'Inferencia',
          detail: input.facts
            ? `Aplicación posible a los hechos declarados: ${truncate(input.facts, 400)}. La inferencia debe validarse con el texto completo y normas relacionadas.`
            : 'Sin hechos declarados no se formula una inferencia aplicada.',
          basis: 'razonamiento asistido',
        },
        {
          title: 'Controversia',
          detail: 'Pueden existir lecturas alternativas; el sistema no declara una interpretación única ni vigente sin fuente oficial.',
          basis: 'advertencia',
        },
      ],
      citations: [sourceCitation(source)],
      warnings: ['Interpretación asistida sujeta a revisión profesional.', DISCLAIMER],
      next_steps: ['Contrastar con la fuente oficial y normas concordantes.'],
    });
  },

  updates(ctx, input) {
    return out({
      summary: 'Monitoreo de novedades normativas bloqueado por dependencia externa.',
      findings: [
        {
          title: 'Conector oficial requerido',
          detail: ctx.agent.external_dependency,
          basis: 'dependencia externa declarada',
        },
      ],
      warnings: ['No se simulan novedades ni fechas de publicación.'],
      next_steps: ['Habilitar una fuente oficial autorizada y registrar su fecha de consulta.'],
      status: 'bloqueado_por_dependencia_externa',
    });
  },

  citation(ctx, input) {
    const citations = citationList(ctx, input.text);
    return out({
      summary: citations.length
        ? `Se detectaron ${citations.length} referencias; ${citations.filter((c) => c.status === 'verificada').length} verificadas en el corpus.`
        : 'No se detectaron referencias normativas en el texto.',
      findings: citations.map((c) => ({
        title: c.reference,
        detail: c.detail || '',
        basis: c.status,
      })),
      citations,
      warnings: citations.some((c) => c.status !== 'verificada')
        ? ['Hay referencias no localizadas: no deben presentarse como vigentes sin contraste.']
        : [],
      next_steps: ['Completar o corregir las referencias no verificadas.'],
    });
  },

  verify_sources(ctx, input) {
    const citations = citationList(ctx, input.text);
    const verified = citations.filter((c) => c.status === 'verificada').length;
    return out({
      summary: citations.length
        ? `Verificación independiente: ${verified} de ${citations.length} citas localizadas en el corpus.`
        : 'No hay citas que verificar en el texto.',
      findings: citations.map((c) => ({
        title: c.reference,
        detail: c.detail || '',
        basis: c.status === 'verificada' ? 'existencia y artículo coincidentes' : 'no localizada',
      })),
      citations,
      warnings: citations.length === 0 ? ['El texto no contiene citas: no puede acreditarse respaldo normativo.'] : [],
      next_steps: ['Sustituir citas no verificadas por la referencia oficial correcta.'],
    });
  },

  hallucination(ctx, input) {
    const claims = sentences(input.text).filter((s) =>
      /(?:ley|c[oó]digo|art[ií]culo|establece|dispone|obliga|proh[ií]be|nulidad|plazo|prescripci[oó]n)/i.test(s)
    );
    const uncited = claims.filter((s) => !hasCitation(s));
    const citations = citationList(ctx, input.text);
    const findings = [
      ...uncited.slice(0, 12).map((claim) => ({
        title: 'Afirmación sin cita localizable',
        detail: truncate(claim, 300),
        basis: 'requiere respaldo',
      })),
      ...citations.map((c) => ({
        title: c.reference,
        detail: c.detail || '',
        basis: c.status,
      })),
    ];
    return out({
      summary: claims.length
        ? `${uncited.length} de ${claims.length} afirmaciones jurídicas no tienen cita localizable.`
        : 'No se detectaron afirmaciones jurídicas verificables en el texto.',
      findings,
      citations,
      warnings: uncited.length ? ['No entregar como respuesta validada: completar respaldo o retirar la afirmación.'] : [],
      next_steps: ['Añadir fuente localizable a cada afirmación o reformularla como hipótesis.'],
    });
  },

  quality(ctx, input) {
    const issues = callTool(ctx, 'text.style', { text: input.text });
    const citations = citationList(ctx, input.text);
    const findings = issues.map((issue) => ({ title: issue.type, detail: issue.detail, basis: 'revisión de estilo' }));
    if (citations.length === 0) {
      findings.push({ title: 'Sin citas detectadas', detail: 'El documento no contiene referencias normativas localizables.', basis: 'control de calidad' });
    }
    return out({
      summary: `Control de calidad: ${issues.length} observaciones de estilo y ${citations.length} citas detectadas.`,
      findings,
      citations,
      warnings: citations.length === 0 ? ['Documento sin citas: verificar fundamentación antes de presentar.'] : [],
      next_steps: ['Corregir las observaciones y verificar cada cita.'],
    });
  },

  confidentiality(ctx, input) {
    const scan = callTool(ctx, 'privacy.scan', { text: input.text });
    return out({
      summary: scan.count
        ? `Se detectaron ${scan.count} datos personales o identificadores en el texto.`
        : 'No se detectaron identificadores personales con los patrones disponibles.',
      findings: scan.found.map((item) => ({
        title: item.type,
        detail: `Coincidencia enmascarada: ${item.value}`,
        basis: 'detección por patrón',
      })),
      warnings: [
        'Los documentos no se envían a proveedores externos: el motor es local.',
        scan.count ? 'Revisar si el texto puede compartirse antes de exportarlo.' : 'La detección por patrones no es exhaustiva.',
      ],
      next_steps: ['Minimizar datos personales y registrar la base de tratamiento.'],
    });
  },

  human_review(ctx, input) {
    const summary = callTool(ctx, 'review.summary', { text: input.text });
    return out({
      summary: 'Resultado enviado a revisión humana obligatoria antes de su uso.',
      findings: summary.criteria.map((criterion, index) => ({
        title: `Criterio ${index + 1}`,
        detail: criterion,
        basis: 'revisión humana',
      })),
      warnings: ['Sin aprobación registrada el resultado no puede considerarse validado.'],
      next_steps: ['Aprobar o rechazar en el módulo de Revisión con nota y responsable.'],
      status: 'requiere_revision',
    });
  },

  audit(ctx, input) {
    const events = callTool(ctx, 'audit.query', { limit: input.limit || 20 });
    return out({
      summary: `Se recuperaron ${events.length} eventos de auditoría de la organización.`,
      findings: events.map((event) => ({
        title: event.action,
        detail: `${event.entity || 'entidad'} ${event.entity_id || ''} · ${event.created_at}`,
        basis: event.user_id || 'sistema',
      })),
      warnings: [],
      next_steps: ['Revisar accesos y aprobaciones sensibles periódicamente.'],
    });
  },

  ocr(ctx, input) {
    const doc = callTool(ctx, 'document.read', { document_id: input.document_id });
    const text = String(doc.text || '');
    return out({
      summary: text
        ? `Documento "${doc.name}": ${text.length} caracteres de texto disponibles.`
        : `El documento "${doc.name}" no contiene texto extraíble; requiere OCR con revisión manual.`,
      findings: [
        {
          title: doc.name,
          detail: text ? truncate(text, 500) : 'Sin texto nativo. No se reconstruye texto ilegible.',
          basis: `${doc.mime || 'tipo desconocido'} · ${doc.pages} página(s)`,
        },
      ],
      warnings: text ? ['Verificar que el texto extraído coincida con el original.'] : ['Motor OCR no instalado en este entorno.'],
      next_steps: text ? ['Clasificar y resumir el documento.'] : ['Cargar una versión con texto o habilitar un motor OCR autorizado.'],
      extracted_chars: text.length,
    });
  },

  classify_doc(ctx, input) {
    const text = textOrDoc(ctx, input);
    const result = callTool(ctx, 'text.classify', { text });
    return out({
      summary: `Tipo documental estimado: ${result.type} (confianza ${Math.round(result.confidence * 100)}%).`,
      findings: Object.entries(result.scores).map(([type, score]) => ({
        title: type,
        detail: `Coincidencias de rasgos: ${score}`,
        basis: 'clasificación por reglas',
      })),
      warnings: result.confidence < 0.4 ? ['Confianza baja: revisar manualmente la clasificación.'] : [],
      next_steps: ['Confirmar el tipo documental antes de asignarlo al expediente.'],
      classification: result,
    });
  },

  extract_fields(ctx, input) {
    const text = textOrDoc(ctx, input);
    const fields = callTool(ctx, 'text.extract', { text });
    return out({
      summary: fields.length ? `Se extrajeron ${fields.length} campos estructurados.` : 'No se detectaron campos con los patrones disponibles.',
      findings: fields.slice(0, 12).map((field) => ({
        title: field.label,
        detail: field.value,
        basis: field.type,
      })),
      warnings: ['La extracción por patrones requiere revisión: puede omitir variantes de formato.'],
      next_steps: ['Confirmar cada campo contra el documento original.'],
      fields,
    });
  },

  summarize_doc(ctx, input) {
    const text = textOrDoc(ctx, input);
    const result = callTool(ctx, 'text.summarize', { text, max_sentences: input.max_sentences });
    return out({
      summary: result.summary || 'El documento no contiene texto suficiente para resumir.',
      findings: result.picked.map((p) => ({ title: `Fragmento ${p.index + 1}`, detail: p.text, basis: 'resumen extractivo' })),
      warnings: ['Resumen extractivo: no agrega hechos ni interpretaciones.'],
      next_steps: ['Leer el documento completo antes de usarlo en un escrito.'],
    });
  },

  evidence_org(ctx, input) {
    const { caseRow, docs } = findCaseDocs(ctx, input);
    const groups = new Map();
    for (const doc of docs) {
      const type = callTool(ctx, 'document.read', { document_id: doc.id }).text
        ? callTool(ctx, 'text.classify', { text: callTool(ctx, 'document.read', { document_id: doc.id }).text }).type
        : 'sin_texto';
      if (!groups.has(type)) groups.set(type, []);
      groups.get(type).push(doc.name);
    }
    return out({
      summary: `Expediente ${caseRow.code}: ${docs.length} documentos agrupados en ${groups.size} categorías.`,
      findings: [...groups.entries()].map(([type, names]) => ({
        title: type,
        detail: names.join(' · '),
        basis: 'organización de evidencia',
      })),
      warnings: docs.length === 0 ? ['El expediente no tiene documentos cargados.'] : [],
      next_steps: docs.length ? ['Verificar que cada hecho tenga prueba asociada.'] : ['Cargar la documentación del expediente.'],
    });
  },

  doc_intelligence(ctx, input) {
    const { caseRow, docs } = findCaseDocs(ctx, input);
    const terms = norm(input.query).split(/\s+/).filter((t) => t.length > 4);
    const findings = [];
    for (const meta of docs) {
      const doc = callTool(ctx, 'document.read', { document_id: meta.id });
      const text = String(doc.text || '');
      const lowered = norm(text);
      const hits = terms.filter((t) => lowered.includes(t));
      if (hits.length === 0) continue;
      const index = lowered.indexOf(hits[0]);
      findings.push({
        title: doc.name,
        detail: truncate(text.slice(Math.max(0, index - 120), index + 320).replace(/\s+/g, ' '), 500),
        basis: `coincidencias: ${hits.slice(0, 5).join(', ')}`,
      });
    }
    const corpus = callTool(ctx, 'corpus.search', { query: input.query, limit: 3 });
    return out({
      summary: `Expediente ${caseRow.code}: ${findings.length} documentos responden a la consulta.`,
      findings: [
        ...findings,
        ...corpus.map((source) => ({ title: source.title, detail: source.snippet || '', basis: 'corpus normativo' })),
      ],
      citations: corpus.map(sourceCitation),
      warnings: findings.length === 0 ? ['No hay coincidencias en los documentos del expediente.'] : ['Las respuestas se basan en coincidencias textuales; verificar el documento completo.'],
      next_steps: ['Confirmar los pasajes en el documento original.'],
    });
  },

  case_analysis(ctx, input) {
    const { caseRow, docs } = findCaseDocs(ctx, input);
    const texts = docs.map((meta) => callTool(ctx, 'document.read', { document_id: meta.id }).text || '');
    const joined = texts.join('\n');
    const dates = callTool(ctx, 'text.timeline', { text: joined });
    const claims = sentences(joined).filter((s) => /(?:pretende|solicita|reclama|peticiona|demanda)/i.test(s)).slice(0, 5);
    const evidence = docs.map((d) => d.name);
    const corpus = callTool(ctx, 'corpus.search', { query: input.query || caseRow.title, limit: 3 });
    return out({
      summary: `Análisis del expediente ${caseRow.code}: ${docs.length} documentos, ${dates.length} fechas detectadas.`,
      findings: [
        { title: 'Hechos y fechas', detail: dates.length ? dates.map((d) => `${d.date}: ${d.label}`).join('\n') : 'Sin fechas detectadas en los documentos.', basis: 'documentos del expediente' },
        { title: 'Pretensiones', detail: claims.length ? claims.join('\n') : 'No se detectaron pretensiones explícitas; completar con el profesional.', basis: 'análisis textual' },
        { title: 'Prueba disponible', detail: evidence.length ? evidence.join(' · ') : 'Sin documentos cargados.', basis: 'expediente' },
        { title: 'Vacíos', detail: evidence.length ? 'Verificar prueba para cada hecho y la competencia del juzgado.' : 'Falta documentación base del expediente.', basis: 'control' },
      ],
      citations: corpus.map(sourceCitation),
      warnings: ['Análisis asistido; requiere revisión humana antes de cualquier presentación.', DISCLAIMER],
      next_steps: ['Completar hechos, prueba y normas aplicables.'],
    });
  },

  evidence_analysis(ctx, input) {
    const { caseRow, docs } = findCaseDocs(ctx, input);
    const theoryTerms = norm(input.theory || '').split(/\s+/).filter((t) => t.length > 4);
    const findings = docs.map((meta) => {
      const doc = callTool(ctx, 'document.read', { document_id: meta.id });
      const lowered = norm(doc.text || '');
      const hits = theoryTerms.filter((t) => lowered.includes(t));
      return {
        title: meta.name,
        detail: hits.length
          ? `Vinculado a la teoría del caso por: ${hits.join(', ')}.`
          : 'No se detectó vínculo textual con la teoría del caso; revisar pertinencia.',
        basis: 'análisis probatorio',
      };
    });
    return out({
      summary: `Expediente ${caseRow.code}: ${docs.length} pruebas evaluadas frente a la teoría del caso.`,
      findings,
      warnings: docs.length ? ['La pertinencia probatoria debe ser valorada por el profesional.'] : ['Sin pruebas cargadas.'],
      next_steps: ['Incorporar prueba faltante para cada hecho controvertido.'],
    });
  },

  timeline(ctx, input) {
    const { caseRow, docs } = findCaseDocs(ctx, input);
    const text = [input.text || '', ...docs.map((meta) => callTool(ctx, 'document.read', { document_id: meta.id }).text || '')].join('\n');
    const events = callTool(ctx, 'text.timeline', { text });
    return out({
      summary: `Cronología del expediente ${caseRow?.code || ''}: ${events.length} actuaciones con fecha.`,
      findings: events.map((event) => ({ title: event.date, detail: event.label, basis: 'documento del expediente' })),
      warnings: events.length === 0 ? ['No se detectaron fechas en la documentación disponible.'] : [],
      next_steps: ['Confirmar cada fecha con la actuación original.'],
      events,
    });
  },

  deadline(ctx, input) {
    const result = callTool(ctx, 'deadline.compute', {
      start_date: input.start_date,
      days: input.days,
      business_days: input.business_days,
      rule: input.rule,
    });
    let caseInfo = '';
    if (input.case_id || ctx.caseId) {
      const caseRow = callTool(ctx, 'case.read', { case_id: input.case_id || ctx.caseId });
      caseInfo = ` Expediente ${caseRow.code}.`;
    }
    return out({
      summary: `Vencimiento calculado: ${result.due_date} (${result.days} ${result.business_days ? 'días hábiles' : 'días corridos'}).${caseInfo}`,
      findings: [
        { title: 'Regla aplicada', detail: result.rule, basis: result.rule_version },
        { title: 'Inicio', detail: result.start_date, basis: 'fecha declarada' },
        {
          title: 'Feriados considerados',
          detail: result.holidays_applied.length ? result.holidays_applied.join(', ') : 'Ninguno dentro del período.',
          basis: 'calendario de la organización',
        },
      ],
      warnings: ['El cálculo no reemplaza el control del plazo procesal aplicable.', DISCLAIMER],
      next_steps: ['Verificar la regla y el feriado aplicable antes de presentar.'],
      due_date: result.due_date,
      rule_version: result.rule_version,
    });
  },

  draft(ctx, input) {
    const template = input.template || ctx.agent.options.template || 'escrito';
    const result = callTool(ctx, 'draft.template', { template, facts: input.facts });
    let caseInfo = '';
    if (input.case_id || ctx.caseId) {
      const caseRow = callTool(ctx, 'case.read', { case_id: input.case_id || ctx.caseId });
      caseInfo = ` Expediente ${caseRow.code}.`;
    }
    return out({
      summary: `Borrador de ${result.template} generado con campos pendientes.${caseInfo}`,
      findings: result.sections.map((section) => ({ title: section, detail: 'Sección incluida en el borrador.', basis: 'plantilla' })),
      citations: result.sources.map(sourceCitation),
      warnings: ['Borrador: no presentar sin revisión y aprobación profesional.', DISCLAIMER],
      next_steps: ['Completar los campos marcados y verificar las citas.'],
      draft: result.draft,
    });
  },

  style(ctx, input) {
    const issues = callTool(ctx, 'text.style', { text: input.text });
    return out({
      summary: `Se identificaron ${issues.length} observaciones de claridad y estilo.`,
      findings: issues.map((issue) => ({ title: issue.type, detail: issue.detail, basis: 'revisión de estilo' })),
      warnings: ['Las sugerencias no alteran el contenido jurídico.'],
      next_steps: ['Aplicar las correcciones que correspondan.'],
    });
  },

  validator(ctx, input) {
    const issues = callTool(ctx, 'text.style', { text: input.text });
    const citations = citationList(ctx, input.text);
    const docType = String(input.doc_type || 'escrito');
    const required = ['hechos', 'fundamentos', 'petitorio'];
    const lowered = norm(input.text);
    const missing = required.filter((section) => !lowered.includes(section));
    return out({
      summary: `Validación de ${docType}: ${missing.length} secciones requeridas faltantes y ${citations.length} citas detectadas.`,
      findings: [
        ...missing.map((section) => ({ title: `Falta: ${section}`, detail: 'Sección requerida no detectada en el texto.', basis: 'requisitos formales' })),
        ...issues.slice(0, 8).map((issue) => ({ title: issue.type, detail: issue.detail, basis: 'estilo' })),
      ],
      citations,
      warnings: citations.some((c) => c.status !== 'verificada') ? ['Hay citas no verificadas.'] : [],
      next_steps: ['Completar secciones faltantes y verificar citas.'],
    });
  },

  contract_analysis(ctx, input) {
    const clauses = callTool(ctx, 'contract.scan', { text: input.text });
    return out({
      summary: `Se identificaron ${clauses.length} cláusulas relevantes en el contrato.`,
      findings: clauses.map((clause) => ({
        title: clause.type,
        detail: clause.quote,
        basis: `riesgo ${clause.risk}`,
      })),
      warnings: clauses.length ? ['Análisis asistido: revisar el contrato completo.'] : ['No se detectaron cláusulas con los patrones disponibles.'],
      next_steps: ['Revisar obligaciones, plazos y remedios.'],
    });
  },

  contract_risk(ctx, input) {
    const clauses = callTool(ctx, 'contract.scan', { text: input.text });
    const risky = clauses.filter((c) => c.risk === 'alto');
    return out({
      summary: `Riesgo contractual: ${risky.length} cláusulas de riesgo alto de ${clauses.length} identificadas.`,
      findings: risky.map((clause) => ({ title: clause.type, detail: clause.quote, basis: 'riesgo alto' })),
      warnings: risky.length ? ['Cláusulas potencialmente desfavorables: requieren revisión profesional.'] : ['Sin cláusulas de riesgo alto detectadas por patrones.'],
      next_steps: ['Negociar o aclarar las cláusulas señaladas.'],
    });
  },

  intake(ctx, input) {
    const intake = callTool(ctx, 'intake.structure', { text: input.client_text });
    return out({
      summary: `Intake estructurado: materia ${intake.matter}, urgencia ${intake.urgency}.`,
      findings: [
        { title: 'Materia estimada', detail: intake.matter, basis: 'clasificación' },
        { title: 'Urgencia', detail: intake.urgency, basis: 'señales textuales' },
        { title: 'Datos faltantes', detail: intake.missing.length ? intake.missing.join(', ') : 'Sin faltantes detectados.', basis: 'control de intake' },
      ],
      warnings: ['La materia estimada debe confirmarse con el cliente.'],
      next_steps: intake.missing.length ? [`Solicitar: ${intake.missing.join(', ')}.`] : ['Agendar entrevista inicial.'],
      intake,
    });
  },

  triage(ctx, input) {
    const triage = callTool(ctx, 'triage.classify', { text: input.query });
    return out({
      summary: `Triage: materia ${triage.matter}, urgencia ${triage.urgency}.`,
      findings: [
        { title: 'Materia', detail: triage.matter, basis: 'clasificación' },
        { title: 'Señales de urgencia', detail: triage.signals.length ? triage.signals.join(', ') : 'Ninguna detectada', basis: 'texto' },
        { title: 'Módulos sugeridos', detail: triage.suggested_agents.join(', '), basis: 'enrutamiento' },
      ],
      warnings: ['La clasificación automática puede requerir corrección.'],
      next_steps: ['Asignar al área correspondiente.'],
      triage,
    });
  },

  doc_collection(ctx, input) {
    const checklist = callTool(ctx, 'checklist.matter', { matter: input.matter });
    let received = [];
    if (input.case_id || ctx.caseId) {
      const { docs } = findCaseDocs(ctx, input);
      received = docs.map((d) => d.name);
    }
    return out({
      summary: `Checklist documental para ${input.matter}: ${checklist.length} recaudos.`,
      findings: checklist.map((item, index) => ({
        title: `Recaudo ${index + 1}`,
        detail: item,
        basis: received.length ? 'verificar contra documentos cargados' : 'pendiente de carga',
      })),
      warnings: ['La lista es orientativa y debe ajustarse al caso concreto.'],
      next_steps: ['Solicitar al cliente los recaudos faltantes.'],
      checklist,
      received,
    });
  },

  task_manager(ctx, input) {
    const lines = String(input.tasks_text)
      .split(/\n+/)
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 20);
    const created = [];
    for (const line of lines) {
      const dateMatch = line.match(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
      let due = null;
      if (dateMatch) {
        const iso = `${dateMatch[3]}-${dateMatch[2].padStart(2, '0')}-${dateMatch[1].padStart(2, '0')}`;
        if (isIsoDate(iso)) due = iso;
      }
      const title = line.replace(/(\d{1,2})[/-](\d{1,2})[/-](\d{4})/, '').replace(/\s+/g, ' ').trim();
      created.push(callTool(ctx, 'task.create', { title: title || line, due_date: due, case_id: input.case_id || ctx.caseId }));
    }
    return out({
      summary: `Se crearon ${created.length} tareas en la organización.`,
      findings: created.map((task) => ({ title: task.title, detail: `Vence: ${task.due_date || 'sin fecha'}`, basis: 'tarea creada' })),
      warnings: created.length === 0 ? ['No se recibieron tareas para crear.'] : [],
      next_steps: ['Revisar la agenda y asignar responsables.'],
      tasks_created: created,
    });
  },

  calendar(ctx, input) {
    const items = callTool(ctx, 'calendar.list', { days_ahead: input.days_ahead || 30 });
    return out({
      summary: `Agenda: ${items.length} tareas y vencimientos próximos.`,
      findings: items.map((item) => ({
        title: `${item.due_date} · ${item.title}`,
        detail: `${item.kind}${item.case_id ? ` · expediente ${item.case_id}` : ''}`,
        basis: item.status || 'pendiente',
      })),
      warnings: items.length === 0 ? ['No hay vencimientos registrados en el período.'] : [],
      next_steps: ['Confirmar recordatorios con el equipo.'],
      items,
    });
  },

  court_rules(ctx, input) {
    const matter = ctx.agent.options.matter || 'procesal civil';
    const results = callTool(ctx, 'corpus.search', { query: input.query, limit: 5 });
    return out({
      summary: results.length
        ? `Se localizaron ${results.length} referencias para ${matter}.`
        : `No hay fuentes cargadas para ${matter}; no se completa la regla por inferencia.`,
      findings: results.map((source) => ({
        title: source.title,
        detail: source.snippet || 'Sin extracto.',
        basis: `${source.doc_type}${source.article ? ` · artículo ${source.article}` : ''}`,
      })),
      citations: results.map(sourceCitation),
      warnings: ['Las reglas procesales deben verificarse en la norma vigente y el calendario aplicable.', DISCLAIMER],
      next_steps: ['Confirmar el artículo y la regla de cómputo antes de calcular plazos.'],
    });
  },

  monitoring(ctx, input) {
    const status = callTool(ctx, 'monitoring.status', {});
    return out({
      summary: 'Monitoreo judicial bloqueado por dependencia externa.',
      findings: [{ title: 'Requisito pendiente', detail: status.requirement, basis: 'dependencia externa' }],
      warnings: ['No se consulta ningún portal judicial sin autorización expresa.'],
      next_steps: ['Habilitar un conector autorizado y registrar la fuente.'],
      status: 'bloqueado_por_dependencia_externa',
    });
  },

  data_privacy(ctx, input) {
    const scan = callTool(ctx, 'privacy.scan', { text: input.processing_text });
    const lowered = norm(input.processing_text);
    const findings = [
      { title: 'Datos personales detectados', detail: scan.count ? `${scan.count} coincidencias enmascaradas.` : 'No se detectaron identificadores en la descripción.', basis: 'patrones' },
      { title: 'Base y finalidad', detail: lowered.includes('cliente') ? 'Tratamiento vinculado a la relación profesional; completar base jurídica.' : 'Completar base jurídica y finalidad.', basis: 'análisis' },
      { title: 'Seguridad', detail: lowered.includes('nube') || lowered.includes('cloud') ? 'Revisar ubicación del proveedor, cifrado y contrato de tratamiento.' : 'Revisar control de acceso y respaldo.', basis: 'análisis' },
      { title: 'Conservación', detail: 'Definir plazo y criterio de eliminación de expedientes.', basis: 'análisis' },
    ];
    return out({
      summary: 'Revisión de privacidad del tratamiento declarado.',
      findings,
      warnings: ['No constituye dictamen legal: requiere revisión de un profesional.'],
      next_steps: ['Documentar base jurídica, medidas y plazos.'],
    });
  },

  privacy_policy(ctx, input) {
    callTool(ctx, 'org.profile', {});
    const result = callTool(ctx, 'policy.template', {
      kind: 'politica_privacidad',
      data_types: input.data_types,
      org_context: input.org_context,
    });
    return out({
      summary: 'Borrador de política de privacidad generado con campos pendientes.',
      findings: [{ title: 'Documento', detail: 'Política de privacidad y aviso de tratamiento.', basis: 'plantilla' }],
      warnings: ['Borrador sujeto a revisión legal antes de publicar.'],
      next_steps: ['Completar campos y validar con el responsable de datos.'],
      draft: result.draft,
    });
  },

  dpia(ctx, input) {
    const scan = callTool(ctx, 'privacy.scan', { text: input.processing_text });
    const result = callTool(ctx, 'policy.template', { kind: 'evaluacion_impacto', processing_text: input.processing_text });
    return out({
      summary: `Evaluación de impacto estructurada con ${scan.count} identificadores detectados en la descripción.`,
      findings: [
        { title: 'Riesgo de datos personales', detail: scan.count ? 'La descripción contiene identificadores; revisar minimización.' : 'Sin identificadores en la descripción.', basis: 'patrones' },
        { title: 'Documento', detail: 'Evaluación de impacto con riesgos y medidas.', basis: 'plantilla' },
      ],
      warnings: ['Requiere validación del responsable de protección de datos.'],
      next_steps: ['Completar riesgos, medidas y responsable.'],
      draft: result.draft,
    });
  },

  breach(ctx, input) {
    const result = callTool(ctx, 'policy.template', { kind: 'respuesta_brecha', incident_text: input.incident_text });
    return out({
      summary: 'Checklist de respuesta a incidentes generado.',
      findings: [
        { title: 'Contención', detail: 'Revocar accesos y preservar registros.', basis: 'procedimiento' },
        { title: 'Evaluación', detail: 'Determinar datos y personas afectadas.', basis: 'procedimiento' },
      ],
      warnings: ['Los plazos de notificación deben verificarse con la normativa aplicable.'],
      next_steps: ['Registrar el incidente y designar responsable.'],
      draft: result.draft,
    });
  },

  governance(ctx, input) {
    const result = callTool(ctx, 'policy.template', { kind: 'gobernanza_ia', context: input.context });
    return out({
      summary: 'Marco de gobernanza de IA generado con controles mínimos.',
      findings: [
        { title: 'Revisión humana', detail: 'Obligatoria en resultados de alto impacto.', basis: 'control' },
        { title: 'Trazabilidad', detail: 'Registrar agente, versión, fuentes y aprobaciones.', basis: 'control' },
      ],
      warnings: ['Documento base sujeto a aprobación institucional.'],
      next_steps: ['Designar responsables y frecuencia de revisión.'],
      draft: result.draft,
    });
  },
};

export { DISCLAIMER, detectMatter, detectRisk, TOOLS };

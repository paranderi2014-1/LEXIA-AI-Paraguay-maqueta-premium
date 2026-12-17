import { all, one, run } from '../db.js';
import { addDays, isIsoDate, isWeekend, norm, nowIso, sentences, tokenize, truncate, uid } from '../util.js';

export class AgentError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export const MATTER_KEYWORDS = {
  constitucional: ['constitucion', 'constitucional', 'amparo', 'habeas', 'garantia'],
  civil: ['civil', 'contrato', 'obligacion', 'daño', 'danos', 'propiedad', 'sucesion', 'familia'],
  'procesal civil': ['procesal civil', 'demanda', 'contestacion', 'recurso', 'apelacion', 'reposicion', 'juzgado civil', 'traslado'],
  penal: ['penal', 'delito', 'imputado', 'querella', 'accion penal', 'prision'],
  'procesal penal': ['procesal penal', 'cautelar', 'audiencia', 'fiscal', 'imputacion', 'medida cautelar'],
  laboral: ['laboral', 'despido', 'salario', 'trabajador', 'empleador', 'indemnizacion', 'vacaciones'],
  comercial: ['comercial', 'sociedad', 'societario', 'estatuto', 'acciones', 'cheque', 'pagare', 'empresa'],
  administrativo: ['administrativo', 'licitacion', 'contratacion publica', 'municipalidad', 'resolucion administrativa'],
  tributario: ['tributario', 'impuesto', 'iva', 'renta', 'set', 'tributacion', 'fiscal'],
  'niñez y adolescencia': ['ninez', 'adolescente', 'menor', 'adopcion', 'tutela'],
  familia: ['familia', 'divorcio', 'alimentos', 'tenencia', 'matrimonio', 'filiacion'],
  agrario: ['agrario', 'rural', 'tierra', 'arrendamiento agricola', 'estancia'],
  'propiedad intelectual': ['propiedad intelectual', 'marca', 'patente', 'derecho de autor', 'registro de marca'],
  'tecnología y derecho digital': ['tecnologia', 'digital', 'firma electronica', 'datos', 'internet', 'cedula electronica', 'documento digital'],
};

const URGENCY_KEYWORDS = ['urgente', 'audiencia', 'plazo', 'vencimiento', 'detenido', 'detencion', 'medida cautelar', 'hoy', 'manana'];

const TEMPLATES = {
  demanda: {
    title: 'DEMANDA',
    sections: ['Identificación del juzgado', 'Carátula y partes', 'Objeto de la demanda', 'Hechos', 'Fundamentos de derecho', 'Prueba ofrecida', 'Petitorio', 'Firma y patrocinio'],
  },
  contestacion: {
    title: 'CONTESTACIÓN DE DEMANDA',
    sections: ['Identificación del expediente', 'Partes', 'Hechos que se niegan', 'Defensas y excepciones', 'Fundamentos de derecho', 'Prueba', 'Petitorio', 'Firma y patrocinio'],
  },
  recurso: {
    title: 'RECURSO',
    sections: ['Identificación de la resolución recurrida', 'Partes', 'Agravios', 'Fundamentos de derecho', 'Petitorio', 'Firma y patrocinio'],
  },
  contrato: {
    title: 'CONTRATO',
    sections: ['Partes', 'Objeto', 'Plazo', 'Precio y forma de pago', 'Obligaciones de las partes', 'Rescisión y mora', 'Ley aplicable y jurisdicción', 'Firmas'],
  },
  escrito: {
    title: 'ESCRITO JUDICIAL',
    sections: ['Identificación del expediente', 'Partes', 'Solicitud', 'Fundamentos', 'Petitorio', 'Firma y patrocinio'],
  },
};

const DOC_CHECKLISTS = {
  'procesal civil': ['Poder o representación', 'Documento de identidad de las partes', 'Prueba documental', 'Contratos o facturas vinculadas', 'Constancia de intimación previa', 'Detalle de montos reclamados'],
  laboral: ['Contrato de trabajo', 'Recibos de salario', 'Constancia de despido o comunicación', 'Registro de asistencia', 'Testigos', 'Liquidación de rubros'],
  penal: ['Denuncia o imputación', 'Documento de identidad', 'Prueba documental', 'Listado de testigos', 'Informes técnicos disponibles'],
  comercial: ['Estatuto social', 'Acta de asamblea', 'Registro de acciones', 'Documentación contable', 'Contratos vinculados'],
  familia: ['Documento de identidad', 'Acta de matrimonio o nacimiento', 'Comprobantes de ingresos', 'Informes sociales disponibles'],
  'propiedad intelectual': ['Solicitud de registro', 'Comprobante de tasa', 'Etiqueta o signo distintivo', 'Poder del solicitante'],
  default: ['Documento de identidad', 'Poder o representación', 'Prueba documental disponible', 'Detalle de hechos y fechas'],
};

export function callTool(ctx, name, args = {}) {
  const allowed = ctx.agent?.tools_allowed || [];
  if (!allowed.includes(name)) {
    throw new AgentError('TOOL_NOT_ALLOWED', `Herramienta no autorizada para este agente: ${name}`, 400);
  }
  const impl = TOOLS[name];
  if (!impl) throw new AgentError('TOOL_NOT_FOUND', `Herramienta inexistente: ${name}`, 400);
  const started = Date.now();
  try {
    const output = impl(ctx, args);
    recordStep(ctx, name, args, output, true, Date.now() - started);
    return output;
  } catch (error) {
    recordStep(ctx, name, args, { error: error.code || 'ERROR', message: error.message }, false, Date.now() - started);
    throw error;
  }
}

function recordStep(ctx, tool, input, output, ok, ms) {
  if (!ctx.runId) return;
  run(
    ctx.db,
    `INSERT INTO run_steps (id, run_id, step_no, tool, input_json, output_json, ok, ms)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    uid('step'),
    ctx.runId,
    (ctx.steps?.length || 0) + 1,
    tool,
    JSON.stringify(redactForLog(input)),
    JSON.stringify(redactForLog(output)),
    ok ? 1 : 0,
    ms
  );
  if (ctx.steps) ctx.steps.push({ tool, ok, ms });
}

function redactForLog(value) {
  const text = JSON.stringify(value ?? null);
  if (!text) return null;
  return text.length > 4000 ? `${text.slice(0, 4000)}…` : text;
}

function sourceRow(row, score = 0) {
  return {
    id: row.id,
    title: row.title,
    doc_type: row.doc_type,
    organ: row.organ,
    number: row.number,
    article: row.article,
    url: row.url,
    published_at: row.published_at,
    checked_at: row.checked_at,
    validity: row.validity,
    score,
  };
}

function snippet(text, terms, size = 320) {
  const plain = String(text || '').replace(/\s+/g, ' ').trim();
  if (!plain) return '';
  const normalized = norm(plain);
  let idx = -1;
  for (const term of terms) {
    idx = normalized.indexOf(term);
    if (idx >= 0) break;
  }
  if (idx < 0) return truncate(plain, size);
  const start = Math.max(0, idx - 90);
  return `${start > 0 ? '…' : ''}${truncate(plain.slice(start, start + size), size)}`;
}

export const TOOLS = {
  'corpus.search'(ctx, args) {
    const query = String(args.query ?? ctx.input?.query ?? '');
    const terms = tokenize(query);
    const rows = all(ctx.db, 'SELECT * FROM sources WHERE org_id = ? ORDER BY created_at DESC', ctx.orgId);
    const docTypes = args.docTypes ? new Set(args.docTypes) : null;
    const scored = [];
    for (const row of rows) {
      if (docTypes && !docTypes.has(row.doc_type)) continue;
      if (args.matter && row.matter && row.matter !== args.matter) continue;
      const hay = norm(`${row.title} ${row.number || ''} ${row.article || ''} ${row.organ || ''} ${row.text}`);
      let score = 0;
      for (const term of terms) {
        if (!term) continue;
        if (norm(row.title).includes(term)) score += 5;
        if (norm(`${row.number || ''}`).includes(term)) score += 4;
        const occurrences = hay.split(term).length - 1;
        score += Math.min(occurrences, 6);
      }
      if (terms.length === 0) score = 1;
      if (score > 0) scored.push({ row, score });
    }
    scored.sort((a, b) => b.score - a.score);
    const limit = Math.min(Math.max(Number(args.limit) || 5, 1), ctx.agent?.limits?.max_sources || 8);
    return scored.slice(0, limit).map(({ row, score }) => ({
      ...sourceRow(row, score),
      snippet: snippet(row.text, terms),
    }));
  },

  'corpus.get'(ctx, args) {
    const row = one(ctx.db, 'SELECT * FROM sources WHERE id = ? AND org_id = ?', String(args.source_id || ''), ctx.orgId);
    if (!row) throw new AgentError('NOT_FOUND', 'La fuente indicada no existe en el corpus de la organización.', 404);
    return { ...sourceRow(row), text: row.text };
  },

  'corpus.recent'(ctx, args) {
    const limit = Math.min(Number(args.limit) || 10, 50);
    const rows = all(
      ctx.db,
      'SELECT * FROM sources WHERE org_id = ? ORDER BY COALESCE(checked_at, created_at) DESC LIMIT ?',
      ctx.orgId,
      limit
    );
    return rows.map((row) => sourceRow(row));
  },

  'citation.check'(ctx, args) {
    const reference = truncate(String(args.reference || '').trim(), 300);
    if (!reference) return { reference: '', status: 'sin_fuente', found: false, detail: 'Referencia vacía' };
    const law = reference.match(/(\d{1,6})\s*\/\s*(\d{4})/);
    const article = reference.match(/art(?:iculo|ículo)?\.?\s*(\d{1,4}\s*[a-z]?)/i);
    const rows = all(ctx.db, 'SELECT * FROM sources WHERE org_id = ?', ctx.orgId);
    const candidates = rows.filter((row) => {
      const hay = norm(`${row.title} ${row.number || ''}`);
      if (law) {
        const num = `${law[1]}/${law[2]}`;
        if (hay.includes(norm(num)) || hay.includes(law[1])) return true;
      }
      const refTerms = tokenize(reference).filter((t) => t.length > 4);
      return refTerms.some((t) => hay.includes(t));
    });
    for (const row of candidates) {
      if (article) {
        const articleNum = article[1].trim();
        const inMeta = norm(row.article || '').includes(norm(articleNum));
        const inText = new RegExp(`art(?:iculo|ículo)?\\.?\\s*${articleNum}\\b`, 'i').test(row.text);
        if (inMeta || inText) {
          return {
            reference,
            status: 'verificada',
            found: true,
            source_id: row.id,
            detail: `Coincide con "${row.title}"${row.article ? `, artículo ${row.article}` : ''}.`,
          };
        }
      } else {
        return {
          reference,
          status: 'verificada',
          found: true,
          source_id: row.id,
          detail: `Coincide con "${row.title}".`,
        };
      }
    }
    return {
      reference,
      status: 'no_verificada',
      found: false,
      detail: 'No se localizó una fuente coincidente en el corpus de la organización.',
    };
  },

  'case.read'(ctx, args) {
    const id = String(args.case_id || ctx.caseId || '');
    if (!id) return null;
    const row = one(ctx.db, 'SELECT * FROM cases WHERE id = ? AND org_id = ?', id, ctx.orgId);
    if (!row) throw new AgentError('NOT_FOUND', 'El expediente indicado no existe o no pertenece a la organización.', 404);
    return row;
  },

  'case.documents'(ctx, args) {
    const id = String(args.case_id || ctx.caseId || '');
    if (!id) return [];
    const caseRow = TOOLS['case.read'](ctx, { case_id: id });
    if (!caseRow) return [];
    return all(ctx.db, 'SELECT id, name, mime, size, pages, status, created_at FROM documents WHERE org_id = ? AND case_id = ? ORDER BY created_at', ctx.orgId, id);
  },

  'document.read'(ctx, args) {
    const id = String(args.document_id || '');
    if (!id) throw new AgentError('VALIDATION_ERROR', 'Falta el documento a procesar.', 400);
    const row = one(ctx.db, 'SELECT * FROM documents WHERE id = ? AND org_id = ?', id, ctx.orgId);
    if (!row) throw new AgentError('NOT_FOUND', 'El documento no existe o no pertenece a la organización.', 404);
    return row;
  },

  'deadline.compute'(ctx, args) {
    const start = String(args.start_date || '');
    if (!isIsoDate(start)) throw new AgentError('VALIDATION_ERROR', 'La fecha de inicio debe tener formato AAAA-MM-DD.', 400);
    const days = Math.max(1, Math.min(Number(args.days) || 0, 365));
    const business = Boolean(args.business_days);
    const holidays = new Set(all(ctx.db, 'SELECT date FROM holidays WHERE org_id = ?', ctx.orgId).map((r) => r.date));
    let cursor = start;
    let remaining = days;
    const applied = [];
    if (business) {
      while (remaining > 0) {
        cursor = addDays(cursor, 1);
        if (isWeekend(cursor) || holidays.has(cursor)) continue;
        remaining -= 1;
      }
    } else {
      cursor = addDays(cursor, days);
      for (const holiday of holidays) {
        if (holiday > start && holiday <= cursor) applied.push(holiday);
      }
    }
    return {
      due_date: cursor,
      start_date: start,
      days,
      business_days: business,
      holidays_applied: applied,
      rule: String(args.rule || ''),
      rule_version: 'py-calendario-2026.1',
      note: 'Cálculo trazable con los feriados registrados por la organización. Verifique la regla procesal aplicable antes de presentar.',
    };
  },

  'task.create'(ctx, args) {
    const title = truncate(String(args.title || '').trim(), 200);
    if (!title) throw new AgentError('VALIDATION_ERROR', 'La tarea necesita un título.', 400);
    const id = uid('task');
    const now = nowIso();
    const due = isIsoDate(args.due_date) ? args.due_date : null;
    run(
      ctx.db,
      `INSERT INTO tasks (id, org_id, case_id, title, detail, due_date, priority, status, assigned_to, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, ?, ?, ?)`,
      id,
      ctx.orgId,
      args.case_id || ctx.caseId || null,
      title,
      args.detail ? truncate(String(args.detail), 1000) : null,
      due,
      ['baja', 'media', 'alta'].includes(args.priority) ? args.priority : 'media',
      ctx.userId,
      ctx.userId,
      now,
      now
    );
    return { id, title, due_date: due, status: 'pendiente' };
  },

  'tasks.list'(ctx, args) {
    const caseId = args.case_id || ctx.caseId || null;
    const rows = caseId
      ? all(ctx.db, 'SELECT * FROM tasks WHERE org_id = ? AND case_id = ? ORDER BY COALESCE(due_date, created_at)', ctx.orgId, caseId)
      : all(ctx.db, 'SELECT * FROM tasks WHERE org_id = ? ORDER BY COALESCE(due_date, created_at)', ctx.orgId);
    return rows;
  },

  'calendar.list'(ctx, args) {
    const daysAhead = Math.min(Math.max(Number(args.days_ahead) || 30, 1), 365);
    const today = nowIso().slice(0, 10);
    const limitDate = addDays(today, daysAhead);
    const tasks = all(
      ctx.db,
      `SELECT id, title, due_date, status, case_id FROM tasks
       WHERE org_id = ? AND due_date IS NOT NULL AND due_date <= ? AND status != 'completada'
       ORDER BY due_date`,
      ctx.orgId,
      limitDate
    ).map((t) => ({ kind: 'tarea', ...t }));
    const deadlines = all(
      ctx.db,
      `SELECT id, rule AS title, due_date, case_id FROM deadlines
       WHERE org_id = ? AND due_date <= ? ORDER BY due_date`,
      ctx.orgId,
      limitDate
    ).map((d) => ({ kind: 'vencimiento', ...d }));
    return [...tasks, ...deadlines].sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
  },

  'audit.query'(ctx, args) {
    const limit = Math.min(Math.max(Number(args.limit) || 20, 1), 100);
    return all(
      ctx.db,
      'SELECT action, entity, entity_id, user_id, created_at FROM audit_events WHERE org_id = ? ORDER BY created_at DESC LIMIT ?',
      ctx.orgId,
      limit
    );
  },

  'privacy.scan'(ctx, args) {
    const text = String(args.text || '');
    const patterns = [
      { type: 'correo electrónico', re: /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi },
      { type: 'teléfono', re: /(?:\+595|0)\s?\d{2,3}[\s-]?\d{3}[\s-]?\d{3}/g },
      { type: 'cédula de identidad', re: /\b\d{6,8}\b/g },
      { type: 'RUC', re: /\b\d{6,8}-\d\b/g },
    ];
    const found = [];
    for (const { type, re } of patterns) {
      for (const match of text.matchAll(re)) {
        const value = match[0];
        if (type === 'cédula de identidad' && value.length < 6) continue;
        found.push({ type, value: maskValue(value), index: match.index });
      }
    }
    return { found, count: found.length };
  },

  'text.classify'(ctx, args) {
    const text = norm(String(args.text || ''));
    const scores = {
      demanda: countAny(text, ['demanda', 'objeto de la demanda', 'petitorio', 'se condene']),
      contestacion: countAny(text, ['contestacion', 'niega', 'excepciones', 'defensa']),
      recurso: countAny(text, ['recurso', 'agravio', 'apelacion', 'reposicion', 'revocacion']),
      contrato: countAny(text, ['contrato', 'clausula', 'locador', 'locatario', 'partes contratantes']),
      sentencia: countAny(text, ['sentencia', 'fallo', 'resuelve', 'juzgado resuelve']),
      escrito: countAny(text, ['solicita', 'tenga por presentado', 'escrito']),
      poder: countAny(text, ['poder', 'mandato', 'apoderado', 'otorgante']),
      dictamen: countAny(text, ['dictamen', 'opinion juridica', 'informe legal']),
    };
    const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
    const total = ranked.reduce((sum, [, n]) => sum + n, 0);
    const [type, score] = ranked[0];
    return {
      type: score > 0 ? type : 'documento_generico',
      confidence: total > 0 ? Math.round((score / total) * 100) / 100 : 0,
      scores,
    };
  },

  'text.extract'(ctx, args) {
    const text = String(args.text || '');
    const fields = [];
    const push = (type, re, label) => {
      for (const match of text.matchAll(re)) {
        fields.push({ type, label, value: match[0].trim(), index: match.index });
      }
    };
    push('fecha', /\b\d{1,2}[/-]\d{1,2}[/-]\d{4}\b/g, 'fecha numérica');
    push('fecha', /\b\d{1,2}\s+de\s+(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+de\s+\d{4}\b/gi, 'fecha en texto');
    push('importe', /\b(?:Gs\.?|₲|USD|US\$)\s?[\d.,]+/gi, 'importe');
    push('expediente', /\b(?:expediente|expte\.?|causa)\s*(?:n[°ºo]\.?\s*)?[\d/-]+/gi, 'número de expediente');
    push('correo', /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, 'correo electrónico');
    push('teléfono', /(?:\+595|0)\s?\d{2,3}[\s-]?\d{3}[\s-]?\d{3}/g, 'teléfono');
    push('RUC', /\b\d{6,8}-\d\b/g, 'RUC');
    return fields.slice(0, 80);
  },

  'text.summarize'(ctx, args) {
    const text = String(args.text || '');
    const max = Math.min(Math.max(Number(args.max_sentences) || 4, 2), 12);
    const parts = sentences(text);
    if (parts.length === 0) return { summary: truncate(text, 400), picked: [] };
    const freq = new Map();
    for (const term of tokenize(text)) freq.set(term, (freq.get(term) || 0) + 1);
    const scored = parts.map((sentence, index) => {
      const terms = tokenize(sentence);
      const score = terms.reduce((sum, t) => sum + (freq.get(t) || 0), 0) / Math.max(terms.length, 1);
      return { index, sentence, score };
    });
    const picked = scored
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, max)
      .sort((a, b) => a.index - b.index);
    return {
      summary: picked.map((p) => p.sentence).join(' '),
      picked: picked.map((p) => ({ index: p.index, text: truncate(p.sentence, 400) })),
    };
  },

  'text.timeline'(ctx, args) {
    const text = String(args.text || '');
    const events = [];
    const monthNames = 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre';
    const re = new RegExp(`\\b(\\d{1,2})[/-](\\d{1,2})[/-](\\d{4})\\b|\\b(\\d{1,2})\\s+de\\s+(${monthNames})\\s+de\\s+(\\d{4})\\b`, 'gi');
    const months = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
    for (const match of text.matchAll(re)) {
      let iso;
      if (match[1]) {
        iso = `${match[3]}-${String(match[2]).padStart(2, '0')}-${String(match[1]).padStart(2, '0')}`;
      } else {
        const month = months.indexOf(String(match[5]).toLowerCase()) + 1;
        iso = `${match[6]}-${String(month).padStart(2, '0')}-${String(match[4]).padStart(2, '0')}`;
      }
      if (Number.isNaN(Date.parse(iso))) continue;
      const contextStart = Math.max(0, match.index - 70);
      events.push({
        date: iso,
        label: truncate(text.slice(contextStart, match.index + match[0].length + 90).replace(/\s+/g, ' ').trim(), 220),
      });
    }
    events.sort((a, b) => a.date.localeCompare(b.date));
    return events.slice(0, 60);
  },

  'text.style'(ctx, args) {
    const text = String(args.text || '');
    const issues = [];
    for (const sentence of sentences(text)) {
      const words = sentence.split(/\s+/).length;
      if (words > 35) issues.push({ type: 'frase_larga', detail: truncate(sentence, 220) });
    }
    const lowered = norm(text);
    for (const phrase of ['el mismo', 'la misma', 'dicho', 'dicha', 'en virtud de lo expuesto', 'por la presente']) {
      if (lowered.includes(phrase)) issues.push({ type: 'expresion_ambigua', detail: `Revisar el uso de "${phrase}".` });
    }
    const words = tokenize(text);
    const counts = new Map();
    for (const word of words) counts.set(word, (counts.get(word) || 0) + 1);
    for (const [word, count] of counts) {
      if (count >= 6 && word.length > 5) issues.push({ type: 'repeticion', detail: `La palabra "${word}" aparece ${count} veces.` });
    }
    return issues.slice(0, 30);
  },

  'contract.scan'(ctx, args) {
    const text = String(args.text || '');
    const clauses = [];
    const definitions = [
      { type: 'plazo', terms: ['plazo', 'vigencia', 'duracion'] },
      { type: 'precio', terms: ['precio', 'canon', 'honorario', 'pago', 'renta'] },
      { type: 'rescisión', terms: ['rescision', 'rescindir', 'terminacion', 'aviso'] },
      { type: 'mora', terms: ['mora', 'interes', 'penalidad'] },
      { type: 'renuncia', terms: ['renuncia', 'renunciar'] },
      { type: 'unilateralidad', terms: ['unilateral', 'sin aviso', 'discrecional'] },
      { type: 'confidencialidad', terms: ['confidencialidad', 'confidencial'] },
      { type: 'jurisdicción', terms: ['jurisdiccion', 'arbitraje', 'competencia'] },
    ];
    for (const sentence of sentences(text)) {
      const lowered = norm(sentence);
      for (const def of definitions) {
        if (def.terms.some((t) => lowered.includes(t))) {
          const risky = ['renuncia', 'unilateralidad', 'mora'].includes(def.type);
          clauses.push({ type: def.type, quote: truncate(sentence, 300), risk: risky ? 'alto' : 'medio' });
          break;
        }
      }
    }
    return clauses.slice(0, 40);
  },

  'intake.structure'(ctx, args) {
    const text = String(args.text || '');
    const lowered = norm(text);
    const matter = detectMatter(text);
    const urgency = URGENCY_KEYWORDS.some((k) => lowered.includes(k)) ? 'alta' : 'normal';
    const email = text.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i)?.[0] || null;
    const phone = text.match(/(?:\+595|0)\s?\d{2,3}[\s-]?\d{3}[\s-]?\d{3}/)?.[0] || null;
    const missing = [];
    if (!email) missing.push('correo electrónico');
    if (!phone) missing.push('teléfono');
    if (!/\b(?:documento|c[eé]dula|ruc)\b/i.test(text)) missing.push('documento de identidad o RUC');
    return {
      matter,
      urgency,
      email,
      phone,
      missing,
      summary: truncate(text.replace(/\s+/g, ' '), 500),
    };
  },

  'triage.classify'(ctx, args) {
    const text = String(args.text || '');
    const matter = detectMatter(text);
    const lowered = norm(text);
    const urgency = URGENCY_KEYWORDS.filter((k) => lowered.includes(k));
    return {
      matter,
      urgency: urgency.length >= 2 ? 'alta' : urgency.length === 1 ? 'media' : 'normal',
      signals: urgency,
      suggested_agents: matter === 'laboral'
        ? ['legal-research', 'paraguay-labor-law', 'legal-drafting', 'procedural-deadline']
        : matter === 'procesal penal'
          ? ['legal-research', 'paraguay-criminal-procedure', 'legal-document-validator']
          : ['legal-research', 'legislation-finder', 'legal-citation', 'legal-source-verification'],
    };
  },

  'checklist.matter'(ctx, args) {
    const matter = norm(String(args.matter || ''));
    return DOC_CHECKLISTS[matter] || DOC_CHECKLISTS.default;
  },

  'draft.template'(ctx, args) {
    const templateKey = TEMPLATES[args.template] ? args.template : 'escrito';
    const template = TEMPLATES[templateKey];
    const org = one(ctx.db, 'SELECT name FROM organizations WHERE id = ?', ctx.orgId);
    const sources = TOOLS['corpus.search'](ctx, { query: args.facts, limit: 3 });
    const lines = [];
    lines.push(`${template.title}`);
    lines.push('');
    lines.push(`Organización: ${org?.name || '[COMPLETAR: despacho]'}`);
    lines.push('Profesional responsable: [COMPLETAR: nombre y matrícula]');
    lines.push('');
    template.sections.forEach((section, index) => {
      lines.push(`${index + 1}. ${section.toUpperCase()}`);
      if (section === 'Hechos') lines.push(`[COMPLETAR: ${truncate(args.facts, 400)}]`);
      else if (section === 'Fundamentos de derecho') {
        if (sources.length) {
          lines.push('Referencias localizadas en el corpus (verificar vigencia antes de presentar):');
          sources.forEach((s) => lines.push(`- ${s.title}${s.article ? `, artículo ${s.article}` : ''}${s.url ? ` (${s.url})` : ''}`));
        } else {
          lines.push('[COMPLETAR: normas aplicables — no se localizaron fuentes en el corpus]');
        }
      } else lines.push('[COMPLETAR]');
      lines.push('');
    });
    lines.push('ADVERTENCIA: borrador generado como asistencia de trabajo. Requiere revisión y aprobación de un profesional antes de su presentación.');
    return { draft: lines.join('\n'), template: templateKey, sections: template.sections, sources };
  },

  'org.profile'(ctx) {
    return one(ctx.db, 'SELECT id, name, slug, created_at FROM organizations WHERE id = ?', ctx.orgId);
  },

  'policy.template'(ctx, args) {
    return buildPolicy(args.kind, args, ctx);
  },

  'monitoring.status'() {
    return {
      blocked: true,
      requirement: 'API o convenio autorizado con el Poder Judicial. No se automatizan portales con login ni CAPTCHA.',
    };
  },

  'review.summary'(ctx, args) {
    return {
      criteria: [
        'Verificar cada cita contra la fuente original vigente.',
        'Confirmar hechos, partes y montos con el expediente.',
        'Revisar competencia, plazo y vía procesal.',
        'Registrar persona autorizante, fecha y versión aprobada.',
      ],
      text_length: String(args.text || '').length,
      requested_by: ctx.userId,
    };
  },

  'orchestrator.plan'(ctx, args) {
    const text = String(args.query || '');
    const matter = args.matter || detectMatter(text);
    const risk = detectRisk(text);
    const plan = ['legal-research', 'paraguay-legal-research', 'legislation-finder', 'jurisprudence-search', 'legal-citation', 'legal-source-verification', 'legal-hallucination-detection'];
    if (matter.startsWith('procesal') || matter === 'laboral') plan.push('procedural-deadline');
    if (risk.high) plan.push('legal-human-review');
    return { matter, risk, plan };
  },
};

function maskValue(value) {
  const text = String(value);
  if (text.includes('@')) {
    const [user, domain] = text.split('@');
    return `${user.slice(0, 2)}***@${domain}`;
  }
  if (text.length <= 4) return '***';
  return `${text.slice(0, 2)}***${text.slice(-2)}`;
}

function countAny(text, terms) {
  return terms.reduce((sum, term) => sum + (text.includes(term) ? 1 : 0), 0);
}

export function detectMatter(text) {
  const lowered = norm(text);
  let best = 'civil';
  let bestScore = 0;
  for (const [matter, keywords] of Object.entries(MATTER_KEYWORDS)) {
    let score = 0;
    for (const keyword of keywords) {
      if (lowered.includes(keyword)) score += keyword.includes(' ') ? 3 : 2;
    }
    if (score > bestScore) {
      bestScore = score;
      best = matter;
    }
  }
  return best;
}

export function detectRisk(text) {
  const lowered = norm(text);
  const signals = [];
  for (const term of ['demanda', 'contestacion', 'recurso', 'contrato', 'plazo', 'despido', 'audiencia', 'prescripcion', 'nulidad']) {
    if (lowered.includes(term)) signals.push(term);
  }
  return { high: signals.length > 0, signals };
}

function buildPolicy(kind, args, ctx) {
  const org = TOOLS['org.profile'](ctx) || { name: '[COMPLETAR: organización]' };
  const base = [
    `Documento: ${kind.toUpperCase()}`,
    `Organización: ${org.name}`,
    `Fecha de generación: ${nowIso().slice(0, 10)}`,
    '',
  ];
  if (kind === 'politica_privacidad') {
    base.push(
      '1. Responsable del tratamiento',
      `[COMPLETAR: razón social y domicilio de ${org.name}]`,
      '',
      '2. Datos tratados',
      `[COMPLETAR: ${truncate(args.data_types || '', 600)}]`,
      '',
      '3. Finalidad y base',
      'Los datos se tratan para la prestación de servicios jurídicos, con base en la relación profesional y las obligaciones legales aplicables.',
      '',
      '4. Conservación y seguridad',
      '[COMPLETAR: plazo de conservación, medidas de seguridad y responsables]',
      '',
      '5. Derechos de las personas',
      '[COMPLETAR: canal de contacto para acceso, rectificación y supresión]',
      '',
      'ADVERTENCIA: borrador sujeto a revisión legal antes de su publicación.'
    );
  } else if (kind === 'evaluacion_impacto') {
    base.push(
      '1. Descripción del tratamiento',
      truncate(args.processing_text || '', 1200),
      '',
      '2. Necesidad y proporcionalidad',
      '[COMPLETAR: base jurídica, minimización y plazo]',
      '',
      '3. Riesgos identificados',
      '- Acceso no autorizado a expedientes.',
      '- Conservación excesiva de datos.',
      '- Transferencia a terceros sin base.',
      '',
      '4. Medidas',
      '- Control de acceso por expediente.',
      '- Registro de auditoría.',
      '- Cifrado en tránsito y respaldo.',
      '',
      '5. Responsable y revisión',
      '[COMPLETAR: responsable de protección de datos y fecha de revisión]'
    );
  } else if (kind === 'respuesta_brecha') {
    base.push(
      '1. Contención inmediata',
      '- Revocar accesos y sesiones afectadas.',
      '- Preservar registros de auditoría.',
      '',
      '2. Evaluación',
      `Incidente declarado: ${truncate(args.incident_text || '', 800)}`,
      '- Determinar datos y personas afectadas.',
      '- Evaluar riesgo y necesidad de notificación.',
      '',
      '3. Notificación y comunicación',
      '[COMPLETAR: autoridad, personas afectadas y plazos aplicables]',
      '',
      '4. Cierre',
      '[COMPLETAR: causa raíz, medidas correctivas y responsable]'
    );
  } else {
    base.push(
      '1. Inventario de usos de IA',
      truncate(args.context || '', 900),
      '',
      '2. Controles mínimos',
      '- Revisión humana obligatoria en resultados de alto impacto.',
      '- Registro de agente, versión, fuentes y aprobaciones.',
      '- Prohibición de enviar documentos a proveedores no autorizados.',
      '- Pruebas de aceptación por agente antes de marcarlo operativo.',
      '',
      '3. Roles',
      '[COMPLETAR: responsables de gobernanza, seguridad y calidad]',
      '',
      '4. Revisión',
      '[COMPLETAR: frecuencia de revisión y criterios de suspensión]'
    );
  }
  return { draft: base.join('\n') };
}

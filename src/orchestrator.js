import { audit, one, run } from './db.js';
import { getAgent } from './agents/catalog.js';
import { runAgent } from './agents/runtime.js';
import { AgentError, detectMatter, detectRisk } from './agents/tools.js';
import { nowIso, truncate, uid } from './util.js';

const EXECUTABLE = new Set([
  'legal-research',
  'paraguay-legal-research',
  'legislation-finder',
  'jurisprudence-search',
  'legal-citation',
  'legal-source-verification',
  'legal-hallucination-detection',
  'legal-human-review',
]);

function extractNumber(text) {
  const match = String(text).match(/(\d{1,6})\s*\/\s*(\d{4})/);
  return match ? `${match[1]}/${match[2]}` : undefined;
}

function buildInput(agent, { query, matter, caseId, draftText }) {
  const candidate = {
    query,
    matter,
    case_id: caseId || undefined,
    text: draftText,
    number: extractNumber(query),
  };
  const input = {};
  for (const key of Object.keys(agent.input_schema.properties)) {
    const value = candidate[key];
    if (value !== undefined && value !== null && value !== '') input[key] = value;
  }
  return input;
}

export async function runOrchestration({ db, orgId, user, query, matter, caseId = null, ip = null }) {
  const cleanQuery = truncate(String(query || '').trim(), 4000);
  if (cleanQuery.length < 5) {
    throw new AgentError('VALIDATION_ERROR', 'La consulta debe tener al menos 5 caracteres.', 400);
  }
  const resolvedMatter = matter || detectMatter(cleanQuery);
  const risk = detectRisk(cleanQuery);
  const plan = [
    'legal-research',
    'paraguay-legal-research',
    'legislation-finder',
    'jurisprudence-search',
    'legal-citation',
    'legal-source-verification',
    'legal-hallucination-detection',
    ...(risk.high ? ['legal-human-review'] : []),
    ...(resolvedMatter.startsWith('procesal') || resolvedMatter === 'laboral' ? ['procedural-deadline'] : []),
  ];

  const runs = [];
  const citations = new Map();
  const warnings = new Set();
  const nextSteps = new Set();
  let draftText = '';

  for (const agentId of plan) {
    const agent = getAgent(agentId);
    if (!agent) continue;
    if (!EXECUTABLE.has(agentId)) {
      runs.push({
        agent_id: agentId,
        display_name: agent.display_name,
        status: 'requiere_datos',
        detail: 'El módulo necesita fechas o datos adicionales; se sugiere ejecutarlo desde su ficha.',
      });
      continue;
    }
    const input = buildInput(agent, { query: cleanQuery, matter: resolvedMatter, caseId, draftText });
    try {
      const result = await runAgent({ db, orgId, user, agent, input, caseId, ip });
      if (agentId === 'legal-research' || agentId === 'paraguay-legal-research') {
        draftText = [
          result.output.summary,
          ...result.output.findings.map((f) => `${f.title}: ${f.detail}`),
          ...result.output.citations.map((c) => `Referencia: ${c.reference} (${c.status}).`),
        ].join('\n');
      }
      for (const citation of result.output.citations || []) {
        if (!citations.has(citation.reference)) citations.set(citation.reference, citation);
      }
      for (const warning of result.output.warnings || []) warnings.add(warning);
      for (const step of result.output.next_steps || []) nextSteps.add(step);
      runs.push({
        agent_id: agentId,
        display_name: agent.display_name,
        run_id: result.runId,
        status: 'completado',
        output: result.output,
        review: result.review || null,
      });
    } catch (error) {
      warnings.add(`El módulo ${agent.display_name} devolvió un error controlado: ${error.message}`);
      runs.push({
        agent_id: agentId,
        display_name: agent.display_name,
        status: 'error',
        error: { code: error.code || 'AGENT_ERROR', message: error.message },
      });
    }
  }

  const citationList = [...citations.values()];
  const verified = citationList.filter((c) => c.status === 'verificada').length;
  const review = runs.find((r) => r.review)?.review || null;
  const id = uid('orc');
  const result = {
    id,
    query: cleanQuery,
    matter: resolvedMatter,
    risk,
    plan,
    runs,
    citations: citationList,
    verification: { total: citationList.length, verified, pending: citationList.length - verified },
    warnings: [...warnings],
    next_steps: [...nextSteps],
    review,
    created_at: nowIso(),
  };
  run(
    db,
    `INSERT INTO orchestrations (id, org_id, user_id, query, matter, risk, case_id, plan_json, result_json, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    orgId,
    user.id,
    cleanQuery,
    resolvedMatter,
    risk.high ? 'alto' : 'ordinario',
    caseId,
    JSON.stringify(plan),
    JSON.stringify(result),
    result.created_at
  );
  audit(db, {
    orgId,
    userId: user.id,
    action: 'orquestacion.ejecutada',
    entity: 'orchestration',
    entityId: id,
    meta: { matter: resolvedMatter, risk: risk.high ? 'alto' : 'ordinario', runs: runs.length, citations: citationList.length },
    ip,
  });
  return result;
}

export function orchestrationHistory(db, orgId, limit = 20) {
  return db
    .query(
      `SELECT id, query, matter, risk, created_at,
              json_extract(result_json, '$.verification.verified') AS verified,
              json_extract(result_json, '$.verification.total') AS total
       FROM orchestrations WHERE org_id = ? ORDER BY created_at DESC LIMIT ?`
    )
    .all(orgId, Math.min(Math.max(Number(limit) || 20, 1), 50));
}

export function getOrchestration(db, orgId, id) {
  const row = one(db, 'SELECT * FROM orchestrations WHERE id = ? AND org_id = ?', id, orgId);
  if (!row) throw new AgentError('NOT_FOUND', 'La consulta no existe.', 404);
  return { ...row, result: JSON.parse(row.result_json), plan: JSON.parse(row.plan_json) };
}

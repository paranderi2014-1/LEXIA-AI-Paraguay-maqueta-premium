import { all, audit, one, run } from '../db.js';
import { formatErrors, validate } from './schema.js';
import { HANDLERS } from './handlers.js';
import { AgentError } from './tools.js';
import { nowIso, uid } from '../util.js';

export const ROLE_LEVELS = { owner: 4, admin: 3, lawyer: 2, assistant: 1, viewer: 0 };
export const RUN_ROLES = new Set(['owner', 'admin', 'lawyer', 'assistant']);

export function canRunAgents(user) {
  return Boolean(user && RUN_ROLES.has(user.role));
}

export function agentStatus(db, agent) {
  if (agent.forced_status) {
    return {
      status: agent.forced_status,
      forced: true,
      reason: agent.external_dependency || agent.limitations || null,
      passed: null,
      total: null,
      ran_at: null,
    };
  }
  const row = one(
    db,
    'SELECT passed, total, ran_at FROM agent_tests WHERE agent_id = ? AND agent_version = ? ORDER BY ran_at DESC LIMIT 1',
    agent.agent_id,
    agent.agent_version
  );
  if (!row) {
    return { status: 'implementado_no_probado', forced: false, reason: 'Sin pruebas de aceptación ejecutadas.', passed: null, total: null, ran_at: null };
  }
  const status = row.total > 0 && row.passed === row.total ? 'operativo_verificado' : row.passed > 0 ? 'parcial' : 'en_pruebas';
  return { status, forced: false, reason: null, passed: row.passed, total: row.total, ran_at: row.ran_at };
}

function withTimeout(fn, ms, code = 'TIMEOUT') {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new AgentError(code, 'La ejecución superó el tiempo máximo permitido.', 408));
    }, ms);
    Promise.resolve()
      .then(fn)
      .then((value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      });
  });
}

export async function runAgent({ db, orgId, user, agent, input = {}, caseId = null, ip = null, persist = true }) {
  if (!canRunAgents(user)) {
    const error = new AgentError('PERMISSION_DENIED', 'El rol actual no tiene permiso para ejecutar agentes.', 403);
    throw error;
  }
  const inputErrors = validate(agent.input_schema, input);
  const runId = uid('run');
  const startedAt = nowIso();
  if (inputErrors.length > 0) {
    if (persist) {
      run(
        db,
        `INSERT INTO agent_runs (id, org_id, agent_id, agent_version, user_id, case_id, input_json, status, error_code, error_message, started_at, finished_at, duration_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'rechazado', 'VALIDATION_ERROR', ?, ?, ?, 0)`,
        runId,
        orgId,
        agent.agent_id,
        agent.agent_version,
        user.id,
        caseId,
        JSON.stringify(input),
        formatErrors(inputErrors, 6),
        startedAt,
        startedAt
      );
      audit(db, { orgId, userId: user.id, action: 'agente.rechazado', entity: 'agent_run', entityId: runId, meta: { agent: agent.agent_id }, ip });
    }
    throw new AgentError('VALIDATION_ERROR', `Entrada inválida: ${formatErrors(inputErrors, 4)}`, 400);
  }

  const inputChars = JSON.stringify(input).length;
  if (inputChars > agent.limits.max_input_chars) {
    const error = new AgentError('LIMIT_EXCEEDED', `La entrada supera el límite de ${agent.limits.max_input_chars} caracteres.`, 413);
    if (persist) {
      run(
        db,
        `INSERT INTO agent_runs (id, org_id, agent_id, agent_version, user_id, case_id, input_json, status, error_code, error_message, started_at, finished_at, duration_ms)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'rechazado', 'LIMIT_EXCEEDED', ?, ?, ?, 0)`,
        runId,
        orgId,
        agent.agent_id,
        agent.agent_version,
        user.id,
        caseId,
        JSON.stringify(input).slice(0, 2000),
        error.message,
        startedAt,
        startedAt
      );
    }
    throw error;
  }

  const handler = HANDLERS[agent.handler];
  if (!handler) {
    throw new AgentError('HANDLER_NOT_FOUND', `El agente no tiene una implementación registrada (${agent.handler}).`, 500);
  }

  const approvalRequired = agent.human_approval_required ? 1 : 0;
  run(
    db,
    `INSERT INTO agent_runs (id, org_id, agent_id, agent_version, user_id, case_id, input_json, status, approval_required, started_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'en_ejecucion', ?, ?)`,
    runId,
    orgId,
    agent.agent_id,
    agent.agent_version,
    user.id,
    caseId || input.case_id || null,
    JSON.stringify(input),
    approvalRequired,
    startedAt
  );

  const ctx = {
    db,
    orgId,
    userId: user.id,
    user,
    agent,
    input,
    caseId: caseId || input.case_id || null,
    runId,
    steps: [],
  };

  const t0 = Date.now();
  try {
    const output = await withTimeout(() => handler(ctx, input), agent.timeout_ms);
    const outputErrors = validate(agent.output_schema, output);
    if (outputErrors.length > 0) {
      throw new AgentError('OUTPUT_SCHEMA_ERROR', `La salida no cumple el contrato: ${formatErrors(outputErrors, 4)}`, 500);
    }
    const duration = Date.now() - t0;
    run(
      db,
      `UPDATE agent_runs SET status = 'completado', output_json = ?, finished_at = ?, duration_ms = ? WHERE id = ?`,
      JSON.stringify(output),
      nowIso(),
      duration,
      runId
    );
    let review = null;
    if (agent.human_approval_required) {
      review = {
        id: uid('rev'),
        status: 'pendiente',
      };
      run(
        db,
        `INSERT INTO reviews (id, org_id, run_id, status, requested_by, created_at) VALUES (?, ?, ?, 'pendiente', ?, ?)`,
        review.id,
        orgId,
        runId,
        user.id,
        nowIso()
      );
      audit(db, { orgId, userId: user.id, action: 'revision.solicitada', entity: 'review', entityId: review.id, meta: { run: runId, agent: agent.agent_id }, ip });
    }
    audit(db, {
      orgId,
      userId: user.id,
      action: 'agente.ejecutado',
      entity: 'agent_run',
      entityId: runId,
      meta: { agent: agent.agent_id, version: agent.agent_version, duration_ms: duration, steps: ctx.steps.length },
      ip,
    });
    return { ok: true, runId, output, review, duration_ms: duration };
  } catch (error) {
    const duration = Date.now() - t0;
    const code = error.code || 'AGENT_ERROR';
    const message = error.message || 'Error controlado durante la ejecución.';
    run(
      db,
      `UPDATE agent_runs SET status = 'error', error_code = ?, error_message = ?, finished_at = ?, duration_ms = ? WHERE id = ?`,
      code,
      message,
      nowIso(),
      duration,
      runId
    );
    audit(db, { orgId, userId: user.id, action: 'agente.error', entity: 'agent_run', entityId: runId, meta: { agent: agent.agent_id, code }, ip });
    if (error instanceof AgentError) throw error;
    throw new AgentError(code, message, 500);
  }
}

export function decideReview({ db, orgId, user, reviewId, decision, note, ip = null }) {
  if (!['aprobado', 'rechazado'].includes(decision)) {
    throw new AgentError('VALIDATION_ERROR', 'La decisión debe ser aprobado o rechazado.', 400);
  }
  if (!['owner', 'admin', 'lawyer'].includes(user.role)) {
    throw new AgentError('PERMISSION_DENIED', 'El rol actual no puede resolver revisiones.', 403);
  }
  const review = one(db, 'SELECT * FROM reviews WHERE id = ? AND org_id = ?', reviewId, orgId);
  if (!review) throw new AgentError('NOT_FOUND', 'La revisión no existe.', 404);
  if (review.status !== 'pendiente') throw new AgentError('CONFLICT', 'La revisión ya fue resuelta.', 409);
  if (review.requested_by === user.id && user.role !== 'owner') {
    throw new AgentError('PERMISSION_DENIED', 'La aprobación requiere una persona distinta de quien solicitó la revisión.', 403);
  }
  const selfApproved = review.requested_by === user.id;
  const finalNote = selfApproved ? `[autoaprobación del responsable] ${note || ''}`.trim() : note || null;
  run(
    db,
    'UPDATE reviews SET status = ?, decided_by = ?, decided_at = ?, note = ? WHERE id = ?',
    decision,
    user.id,
    nowIso(),
    finalNote,
    reviewId
  );
  audit(db, {
    orgId,
    userId: user.id,
    action: `revision.${decision}`,
    entity: 'review',
    entityId: reviewId,
    meta: { run: review.run_id, self_approved: selfApproved },
    ip,
  });
  return one(db, 'SELECT * FROM reviews WHERE id = ?', reviewId);
}

export function pendingReviews(db, orgId) {
  return all(
    db,
    `SELECT r.*, a.agent_id, a.output_json, a.input_json, u.name AS requested_by_name
     FROM reviews r
     JOIN agent_runs a ON a.id = r.run_id
     LEFT JOIN users u ON u.id = r.requested_by
     WHERE r.org_id = ? AND r.status = 'pendiente'
     ORDER BY r.created_at DESC`,
    orgId
  );
}

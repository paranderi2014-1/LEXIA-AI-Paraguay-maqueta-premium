import express from 'express';
import { all, audit, one, run } from './db.js';
import { changePassword, createMember, getSessionUser, login, logout, publicUser, register } from './auth.js';
import { AGENTS, GROUPS, getAgent } from './agents/catalog.js';
import { agentStatus, canRunAgents, decideReview, pendingReviews, runAgent } from './agents/runtime.js';
import { runSelfTest } from './agents/selftest.js';
import { getOrchestration, orchestrationHistory, runOrchestration } from './orchestrator.js';
import { AgentError, TOOLS } from './agents/tools.js';
import {
  clearSessionCookie,
  clientIp,
  createRateLimiter,
  parseCookies,
  sessionCookie,
} from './security.js';
import { isEmail, isIsoDate, nowIso, sha256Hex, truncate, uid } from './util.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function requireUser(req) {
  if (!req.user) throw new AgentError('UNAUTHENTICATED', 'Debe iniciar sesión.', 401);
  return req.user;
}

function requireRole(user, roles) {
  if (!roles.includes(user.role)) throw new AgentError('PERMISSION_DENIED', 'El rol actual no tiene permiso para esta acción.', 403);
}

function str(value, max = 4000) {
  return truncate(String(value ?? '').trim(), max);
}

function agentView(db, agent) {
  return { ...agent, status_info: agentStatus(db, agent) };
}

export function createApiRouter({ db, publicOrgSlug = 'lexia' }) {
  const router = express.Router();
  const authLimiter = createRateLimiter({ windowMs: 60_000, max: 25 });
  const intakeLimiter = createRateLimiter({ windowMs: 60_000, max: 8 });

  router.use((req, res, next) => {
    const token = parseCookies(req.headers.cookie).lexia_session;
    req.sessionToken = token;
    req.user = token ? getSessionUser(db, token) : null;
    next();
  });

  // Defensa CSRF: las mutaciones exigen JSON y la cabecera del cliente propio.
  router.use((req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      if (req.headers['x-lexia-client'] !== 'app') {
        return res.status(403).json({ error: { code: 'CSRF_GUARD', message: 'Falta la cabecera del cliente.' } });
      }
      const hasBody = Number(req.headers['content-length'] || 0) > 0 || Boolean(req.headers['transfer-encoding']);
      if (hasBody && !req.is('application/json')) {
        return res.status(415).json({ error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Se requiere JSON.' } });
      }
    }
    next();
  });

  router.get('/health', (req, res) => {
    const row = one(db, 'SELECT 1 AS ok');
    res.json({ ok: Boolean(row?.ok), service: 'lexia-ai-paraguay', time: nowIso() });
  });

  /* ---------------- Autenticación ---------------- */

  router.post(
    '/auth/register',
    wrap((req, res) => {
      const ip = clientIp(req);
      if (!authLimiter(`register:${ip}`).allowed) throw new AgentError('RATE_LIMITED', 'Demasiados intentos. Espere un minuto.', 429);
      const result = register({ db, orgName: req.body.orgName, name: req.body.name, email: req.body.email, password: req.body.password, ip });
      res.setHeader('Set-Cookie', sessionCookie(result.token, req));
      res.status(201).json({ user: result.user, org: result.org });
    })
  );

  router.post(
    '/auth/login',
    wrap((req, res) => {
      const ip = clientIp(req);
      if (!authLimiter(`login:${ip}`).allowed) throw new AgentError('RATE_LIMITED', 'Demasiados intentos. Espere un minuto.', 429);
      const result = login({ db, email: req.body.email, password: req.body.password, ip });
      res.setHeader('Set-Cookie', sessionCookie(result.token, req));
      res.json({ user: result.user, org: result.org });
    })
  );

  router.post(
    '/auth/logout',
    wrap((req, res) => {
      logout(db, req.sessionToken, req.user, clientIp(req));
      res.setHeader('Set-Cookie', clearSessionCookie(req));
      res.json({ ok: true });
    })
  );

  router.get('/auth/me', (req, res) => {
    if (!req.user) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Sin sesión.' } });
    const org = one(db, 'SELECT id, name, slug, created_at FROM organizations WHERE id = ?', req.user.org_id);
    res.json({
      user: publicUser(req.user),
      org,
      permissions: { can_run_agents: canRunAgents(req.user), can_admin: ['owner', 'admin'].includes(req.user.role) },
    });
  });

  router.post(
    '/auth/password',
    wrap((req, res) => {
      const user = requireUser(req);
      changePassword({ db, user, currentPassword: req.body.current, nextPassword: req.body.next, ip: clientIp(req) });
      res.json({ ok: true });
    })
  );

  /* ---------------- Público ---------------- */

  function publicOrg() {
    return one(db, 'SELECT * FROM organizations WHERE slug = ?', publicOrgSlug) || one(db, 'SELECT * FROM organizations ORDER BY created_at LIMIT 1');
  }

  router.get('/public/config', (req, res) => {
    const org = publicOrg();
    const statuses = AGENTS.map((agent) => agentStatus(db, agent));
    res.json({
      org: org ? { name: org.name, slug: org.slug } : null,
      agents: {
        total: AGENTS.length,
        verified: statuses.filter((s) => s.status === 'operativo_verificado').length,
        blocked: statuses.filter((s) => s.status === 'bloqueado_por_dependencia_externa').length,
      },
      modules: Object.keys(GROUPS).length,
    });
  });

  router.post(
    '/public/intake',
    wrap((req, res) => {
      const ip = clientIp(req);
      if (!intakeLimiter(`intake:${ip}`).allowed) throw new AgentError('RATE_LIMITED', 'Demasiadas solicitudes. Intente más tarde.', 429);
      const name = str(req.body.name, 120);
      const email = str(req.body.email, 180).toLowerCase();
      const message = str(req.body.message, 2000);
      const phone = str(req.body.phone, 40);
      if (name.length < 2) throw new AgentError('VALIDATION_ERROR', 'Indique su nombre.', 400);
      if (!isEmail(email)) throw new AgentError('VALIDATION_ERROR', 'Indique un correo válido.', 400);
      if (message.length < 10) throw new AgentError('VALIDATION_ERROR', 'Describa su consulta (mínimo 10 caracteres).', 400);
      const org = publicOrg();
      if (!org) throw new AgentError('NO_ORG', 'Todavía no hay un espacio receptor configurado.', 503);
      const id = uid('lead');
      run(
        db,
        'INSERT INTO intake (id, org_id, name, email, phone, message, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        id,
        org.id,
        name,
        email,
        phone || null,
        message,
        'nuevo',
        nowIso()
      );
      audit(db, { orgId: org.id, userId: null, action: 'contacto.recibido', entity: 'intake', entityId: id, meta: { email }, ip });
      res.status(201).json({ ok: true, id });
    })
  );

  /* ---------------- Agentes ---------------- */

  router.get('/agents', (req, res) => {
    const user = requireUser(req);
    res.json({ groups: GROUPS, agents: AGENTS.map((agent) => agentView(db, agent)) });
  });

  router.post(
    '/agents/selftest',
    wrap(async (req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin']);
      const result = await runSelfTest({ persistTo: db });
      audit(db, { orgId: user.org_id, userId: user.id, action: 'agentes.selftest', entity: 'catalog', meta: { verified: result.verified }, ip: clientIp(req) });
      res.json(result);
    })
  );

  router.get('/agents/status', (req, res) => {
    requireUser(req);
    const rows = AGENTS.map((agent) => ({ agent_id: agent.agent_id, display_name: agent.display_name, ...agentStatus(db, agent) }));
    const summary = {
      total: rows.length,
      operativo_verificado: rows.filter((r) => r.status === 'operativo_verificado').length,
      parcial: rows.filter((r) => r.status === 'parcial').length,
      bloqueado: rows.filter((r) => r.status === 'bloqueado_por_dependencia_externa').length,
      sin_pruebas: rows.filter((r) => r.status === 'implementado_no_probado').length,
    };
    res.json({ summary, agents: rows });
  });

  router.get('/agents/:id', (req, res) => {
    const user = requireUser(req);
    const agent = getAgent(req.params.id);
    if (!agent) throw new AgentError('NOT_FOUND', 'Agente no encontrado.', 404);
    const runs = all(
      db,
      `SELECT r.id, r.status, r.started_at, r.duration_ms, u.name AS user_name
       FROM agent_runs r LEFT JOIN users u ON u.id = r.user_id
       WHERE r.org_id = ? AND r.agent_id = ? ORDER BY r.started_at DESC LIMIT 8`,
      user.org_id,
      agent.agent_id
    );
    const test = one(
      db,
      'SELECT passed, total, results_json, ran_at FROM agent_tests WHERE agent_id = ? AND agent_version = ? ORDER BY ran_at DESC LIMIT 1',
      agent.agent_id,
      agent.agent_version
    );
    res.json({
      agent: agentView(db, agent),
      runs,
      tests: test ? { ...test, results: JSON.parse(test.results_json) } : null,
    });
  });

  router.post(
    '/agents/:id/run',
    wrap(async (req, res) => {
      const user = requireUser(req);
      const agent = getAgent(req.params.id);
      if (!agent) throw new AgentError('NOT_FOUND', 'Agente no encontrado.', 404);
      const input = req.body.input && typeof req.body.input === 'object' ? req.body.input : {};
      const caseId = req.body.case_id ? str(req.body.case_id, 64) : null;
      const result = await runAgent({ db, orgId: user.org_id, user, agent, input, caseId, ip: clientIp(req) });
      res.json({ run_id: result.runId, output: result.output, review: result.review, duration_ms: result.duration_ms });
    })
  );

  /* ---------------- Orquestador ---------------- */

  router.post(
    '/orchestrator/run',
    wrap(async (req, res) => {
      const user = requireUser(req);
      if (!canRunAgents(user)) throw new AgentError('PERMISSION_DENIED', 'El rol actual no puede ejecutar consultas.', 403);
      const result = await runOrchestration({
        db,
        orgId: user.org_id,
        user,
        query: req.body.query,
        matter: req.body.matter ? str(req.body.matter, 80) : null,
        caseId: req.body.case_id ? str(req.body.case_id, 64) : null,
        ip: clientIp(req),
      });
      res.json(result);
    })
  );

  router.get('/orchestrator/history', (req, res) => {
    const user = requireUser(req);
    res.json({ items: orchestrationHistory(db, user.org_id, req.query.limit) });
  });

  router.get('/orchestrator/:id', (req, res) => {
    const user = requireUser(req);
    res.json(getOrchestration(db, user.org_id, req.params.id));
  });

  /* ---------------- Expedientes ---------------- */

  router.get('/cases', (req, res) => {
    const user = requireUser(req);
    const q = str(req.query.q || '', 120);
    const rows = all(
      db,
      `SELECT c.*,
        (SELECT COUNT(*) FROM documents d WHERE d.case_id = c.id AND d.org_id = c.org_id) AS documents,
        (SELECT COUNT(*) FROM tasks t WHERE t.case_id = c.id AND t.org_id = c.org_id AND t.status != 'completada') AS open_tasks
       FROM cases c WHERE c.org_id = ? AND (? = '' OR c.code LIKE ? OR c.title LIKE ? OR c.court LIKE ?)
       ORDER BY c.updated_at DESC LIMIT 100`,
      user.org_id,
      q,
      `%${q}%`,
      `%${q}%`,
      `%${q}%`
    );
    res.json({ items: rows });
  });

  router.post(
    '/cases',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin', 'lawyer', 'assistant']);
      const code = str(req.body.code, 60);
      const title = str(req.body.title, 200);
      if (code.length < 2) throw new AgentError('VALIDATION_ERROR', 'El número de causa es obligatorio.', 400);
      if (title.length < 3) throw new AgentError('VALIDATION_ERROR', 'La carátula es obligatoria.', 400);
      if (one(db, 'SELECT id FROM cases WHERE org_id = ? AND code = ?', user.org_id, code)) {
        throw new AgentError('CONFLICT', 'Ya existe un expediente con ese número.', 409);
      }
      const id = uid('case');
      const now = nowIso();
      run(
        db,
        `INSERT INTO cases (id, org_id, code, title, matter, court, client, status, notes, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'abierto', ?, ?, ?, ?)`,
        id,
        user.org_id,
        code,
        title,
        str(req.body.matter, 80) || null,
        str(req.body.court, 160) || null,
        str(req.body.client, 160) || null,
        str(req.body.notes, 4000) || null,
        user.id,
        now,
        now
      );
      audit(db, { orgId: user.org_id, userId: user.id, action: 'expediente.creado', entity: 'case', entityId: id, meta: { code }, ip: clientIp(req) });
      res.status(201).json(one(db, 'SELECT * FROM cases WHERE id = ?', id));
    })
  );

  router.get('/cases/:id', (req, res) => {
    const user = requireUser(req);
    const caseRow = one(db, 'SELECT * FROM cases WHERE id = ? AND org_id = ?', req.params.id, user.org_id);
    if (!caseRow) throw new AgentError('NOT_FOUND', 'Expediente no encontrado.', 404);
    res.json({
      case: caseRow,
      documents: all(db, 'SELECT id, name, mime, size, pages, status, created_at FROM documents WHERE org_id = ? AND case_id = ? ORDER BY created_at', user.org_id, caseRow.id),
      tasks: all(db, 'SELECT * FROM tasks WHERE org_id = ? AND case_id = ? ORDER BY created_at DESC', user.org_id, caseRow.id),
      deadlines: all(db, 'SELECT * FROM deadlines WHERE org_id = ? AND case_id = ? ORDER BY due_date', user.org_id, caseRow.id),
      runs: all(
        db,
        `SELECT r.id, r.agent_id, r.status, r.started_at, r.duration_ms FROM agent_runs r
         WHERE r.org_id = ? AND r.case_id = ? ORDER BY r.started_at DESC LIMIT 15`,
        user.org_id,
        caseRow.id
      ),
    });
  });

  router.patch(
    '/cases/:id',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin', 'lawyer', 'assistant']);
      const caseRow = one(db, 'SELECT * FROM cases WHERE id = ? AND org_id = ?', req.params.id, user.org_id);
      if (!caseRow) throw new AgentError('NOT_FOUND', 'Expediente no encontrado.', 404);
      const fields = ['title', 'matter', 'court', 'client', 'status', 'notes'];
      const updates = [];
      const params = [];
      for (const field of fields) {
        if (req.body[field] !== undefined) {
          updates.push(`${field} = ?`);
          params.push(str(req.body[field], field === 'notes' ? 4000 : 200) || null);
        }
      }
      if (updates.length === 0) throw new AgentError('VALIDATION_ERROR', 'No hay cambios para aplicar.', 400);
      updates.push('updated_at = ?');
      params.push(nowIso(), caseRow.id);
      run(db, `UPDATE cases SET ${updates.join(', ')} WHERE id = ?`, ...params);
      audit(db, { orgId: user.org_id, userId: user.id, action: 'expediente.actualizado', entity: 'case', entityId: caseRow.id, ip: clientIp(req) });
      res.json(one(db, 'SELECT * FROM cases WHERE id = ?', caseRow.id));
    })
  );

  router.delete(
    '/cases/:id',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin']);
      const caseRow = one(db, 'SELECT * FROM cases WHERE id = ? AND org_id = ?', req.params.id, user.org_id);
      if (!caseRow) throw new AgentError('NOT_FOUND', 'Expediente no encontrado.', 404);
      const deps = one(
        db,
        `SELECT (SELECT COUNT(*) FROM documents WHERE case_id = ?) + (SELECT COUNT(*) FROM tasks WHERE case_id = ?) + (SELECT COUNT(*) FROM deadlines WHERE case_id = ?) AS total`,
        caseRow.id,
        caseRow.id,
        caseRow.id
      );
      if (deps.total > 0) {
        throw new AgentError('CONFLICT', 'El expediente tiene documentos, tareas o plazos asociados. Archívelo en lugar de eliminarlo.', 409);
      }
      run(db, 'DELETE FROM cases WHERE id = ?', caseRow.id);
      audit(db, { orgId: user.org_id, userId: user.id, action: 'expediente.eliminado', entity: 'case', entityId: caseRow.id, ip: clientIp(req) });
      res.json({ ok: true });
    })
  );

  /* ---------------- Documentos ---------------- */

  router.get('/documents', (req, res) => {
    const user = requireUser(req);
    const caseId = req.query.case_id ? str(req.query.case_id, 64) : null;
    const rows = caseId
      ? all(db, 'SELECT id, case_id, name, mime, size, pages, status, created_at FROM documents WHERE org_id = ? AND case_id = ? ORDER BY created_at DESC', user.org_id, caseId)
      : all(db, 'SELECT id, case_id, name, mime, size, pages, status, created_at FROM documents WHERE org_id = ? ORDER BY created_at DESC LIMIT 100', user.org_id);
    res.json({ items: rows });
  });

  router.post(
    '/documents',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin', 'lawyer', 'assistant']);
      const name = str(req.body.name, 160);
      const text = String(req.body.text || '');
      if (name.length < 2) throw new AgentError('VALIDATION_ERROR', 'El nombre del documento es obligatorio.', 400);
      if (text.trim().length < 10) throw new AgentError('VALIDATION_ERROR', 'El documento no contiene texto suficiente.', 400);
      if (text.length > 200_000) throw new AgentError('LIMIT_EXCEEDED', 'El documento supera los 200.000 caracteres.', 413);
      const caseId = req.body.case_id ? str(req.body.case_id, 64) : null;
      if (caseId && !one(db, 'SELECT id FROM cases WHERE id = ? AND org_id = ?', caseId, user.org_id)) {
        throw new AgentError('NOT_FOUND', 'El expediente indicado no existe.', 404);
      }
      const id = uid('doc');
      run(
        db,
        `INSERT INTO documents (id, org_id, case_id, name, mime, size, sha256, text, pages, status, uploaded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'texto_extraido', ?, ?)`,
        id,
        user.org_id,
        caseId,
        name,
        str(req.body.mime, 100) || 'text/plain',
        text.length,
        sha256Hex(text),
        text,
        Math.max(1, Math.ceil(text.length / 3000)),
        user.id,
        nowIso()
      );
      audit(db, { orgId: user.org_id, userId: user.id, action: 'documento.cargado', entity: 'document', entityId: id, meta: { name, case_id: caseId }, ip: clientIp(req) });
      res.status(201).json(one(db, 'SELECT id, case_id, name, mime, size, pages, status, created_at FROM documents WHERE id = ?', id));
    })
  );

  router.get('/documents/:id', (req, res) => {
    const user = requireUser(req);
    const doc = one(db, 'SELECT * FROM documents WHERE id = ? AND org_id = ?', req.params.id, user.org_id);
    if (!doc) throw new AgentError('NOT_FOUND', 'Documento no encontrado.', 404);
    res.json(doc);
  });

  router.delete(
    '/documents/:id',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin', 'lawyer']);
      const doc = one(db, 'SELECT * FROM documents WHERE id = ? AND org_id = ?', req.params.id, user.org_id);
      if (!doc) throw new AgentError('NOT_FOUND', 'Documento no encontrado.', 404);
      run(db, 'DELETE FROM documents WHERE id = ?', doc.id);
      audit(db, { orgId: user.org_id, userId: user.id, action: 'documento.eliminado', entity: 'document', entityId: doc.id, ip: clientIp(req) });
      res.json({ ok: true });
    })
  );

  /* ---------------- Corpus ---------------- */

  router.get('/sources', (req, res) => {
    const user = requireUser(req);
    const q = str(req.query.q || '', 120);
    const rows = all(
      db,
      `SELECT id, title, doc_type, organ, number, article, url, published_at, checked_at, validity, created_at,
              substr(text, 1, 240) AS preview
       FROM sources WHERE org_id = ? AND (? = '' OR title LIKE ? OR number LIKE ? OR text LIKE ?)
       ORDER BY created_at DESC LIMIT 100`,
      user.org_id,
      q,
      `%${q}%`,
      `%${q}%`,
      `%${q}%`
    );
    res.json({ items: rows });
  });

  router.post(
    '/sources',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin', 'lawyer', 'assistant']);
      const title = str(req.body.title, 300);
      const text = String(req.body.text || '');
      if (title.length < 5) throw new AgentError('VALIDATION_ERROR', 'El título de la fuente es obligatorio.', 400);
      if (text.trim().length < 20) throw new AgentError('VALIDATION_ERROR', 'El texto de la fuente es demasiado corto.', 400);
      if (text.length > 200_000) throw new AgentError('LIMIT_EXCEEDED', 'La fuente supera los 200.000 caracteres.', 413);
      const docType = str(req.body.doc_type, 40) || 'ley';
      const validity = ['vigente', 'derogada', 'no_verificada'].includes(req.body.validity) ? req.body.validity : 'no_verificada';
      const id = uid('src');
      run(
        db,
        `INSERT INTO sources (id, org_id, title, doc_type, organ, number, article, url, published_at, checked_at, validity, text, sha256, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        user.org_id,
        title,
        docType,
        str(req.body.organ, 160) || null,
        str(req.body.number, 60) || null,
        str(req.body.article, 30) || null,
        str(req.body.url, 500) || null,
        isIsoDate(req.body.published_at) ? req.body.published_at : null,
        isIsoDate(req.body.checked_at) ? req.body.checked_at : null,
        validity,
        text,
        sha256Hex(text),
        user.id,
        nowIso()
      );
      audit(db, { orgId: user.org_id, userId: user.id, action: 'fuente.creada', entity: 'source', entityId: id, meta: { title, doc_type: docType }, ip: clientIp(req) });
      res.status(201).json(one(db, 'SELECT id, title, doc_type, number, article, validity, checked_at, created_at FROM sources WHERE id = ?', id));
    })
  );

  router.patch(
    '/sources/:id',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin', 'lawyer']);
      const source = one(db, 'SELECT * FROM sources WHERE id = ? AND org_id = ?', req.params.id, user.org_id);
      if (!source) throw new AgentError('NOT_FOUND', 'Fuente no encontrada.', 404);
      const updates = [];
      const params = [];
      if (req.body.validity && ['vigente', 'derogada', 'no_verificada'].includes(req.body.validity)) {
        updates.push('validity = ?');
        params.push(req.body.validity);
      }
      if (req.body.checked_at !== undefined) {
        updates.push('checked_at = ?');
        params.push(isIsoDate(req.body.checked_at) ? req.body.checked_at : null);
      }
      if (req.body.url !== undefined) {
        updates.push('url = ?');
        params.push(str(req.body.url, 500) || null);
      }
      if (updates.length === 0) throw new AgentError('VALIDATION_ERROR', 'No hay cambios para aplicar.', 400);
      params.push(source.id);
      run(db, `UPDATE sources SET ${updates.join(', ')} WHERE id = ?`, ...params);
      audit(db, { orgId: user.org_id, userId: user.id, action: 'fuente.actualizada', entity: 'source', entityId: source.id, ip: clientIp(req) });
      res.json(one(db, 'SELECT id, title, doc_type, number, article, validity, checked_at, url FROM sources WHERE id = ?', source.id));
    })
  );

  router.delete(
    '/sources/:id',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin']);
      const source = one(db, 'SELECT * FROM sources WHERE id = ? AND org_id = ?', req.params.id, user.org_id);
      if (!source) throw new AgentError('NOT_FOUND', 'Fuente no encontrada.', 404);
      run(db, 'DELETE FROM sources WHERE id = ?', source.id);
      audit(db, { orgId: user.org_id, userId: user.id, action: 'fuente.eliminada', entity: 'source', entityId: source.id, ip: clientIp(req) });
      res.json({ ok: true });
    })
  );

  /* ---------------- Tareas y plazos ---------------- */

  router.get('/tasks', (req, res) => {
    const user = requireUser(req);
    res.json({
      items: all(db, 'SELECT * FROM tasks WHERE org_id = ? ORDER BY COALESCE(due_date, created_at) LIMIT 200', user.org_id),
    });
  });

  router.post(
    '/tasks',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin', 'lawyer', 'assistant']);
      const title = str(req.body.title, 200);
      if (title.length < 3) throw new AgentError('VALIDATION_ERROR', 'El título de la tarea es obligatorio.', 400);
      const id = uid('task');
      const now = nowIso();
      const caseId = req.body.case_id ? str(req.body.case_id, 64) : null;
      if (caseId && !one(db, 'SELECT id FROM cases WHERE id = ? AND org_id = ?', caseId, user.org_id)) {
        throw new AgentError('NOT_FOUND', 'El expediente indicado no existe.', 404);
      }
      run(
        db,
        `INSERT INTO tasks (id, org_id, case_id, title, detail, due_date, priority, status, assigned_to, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'pendiente', ?, ?, ?, ?)`,
        id,
        user.org_id,
        caseId,
        title,
        str(req.body.detail, 1000) || null,
        isIsoDate(req.body.due_date) ? req.body.due_date : null,
        ['baja', 'media', 'alta'].includes(req.body.priority) ? req.body.priority : 'media',
        req.body.assigned_to ? str(req.body.assigned_to, 64) : user.id,
        user.id,
        now,
        now
      );
      audit(db, { orgId: user.org_id, userId: user.id, action: 'tarea.creada', entity: 'task', entityId: id, ip: clientIp(req) });
      res.status(201).json(one(db, 'SELECT * FROM tasks WHERE id = ?', id));
    })
  );

  router.patch(
    '/tasks/:id',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin', 'lawyer', 'assistant']);
      const task = one(db, 'SELECT * FROM tasks WHERE id = ? AND org_id = ?', req.params.id, user.org_id);
      if (!task) throw new AgentError('NOT_FOUND', 'Tarea no encontrada.', 404);
      const updates = [];
      const params = [];
      if (req.body.status && ['pendiente', 'en_curso', 'completada'].includes(req.body.status)) {
        updates.push('status = ?');
        params.push(req.body.status);
      }
      if (req.body.title !== undefined) {
        updates.push('title = ?');
        params.push(str(req.body.title, 200));
      }
      if (req.body.due_date !== undefined) {
        updates.push('due_date = ?');
        params.push(isIsoDate(req.body.due_date) ? req.body.due_date : null);
      }
      if (req.body.priority && ['baja', 'media', 'alta'].includes(req.body.priority)) {
        updates.push('priority = ?');
        params.push(req.body.priority);
      }
      if (updates.length === 0) throw new AgentError('VALIDATION_ERROR', 'No hay cambios para aplicar.', 400);
      updates.push('updated_at = ?');
      params.push(nowIso(), task.id);
      run(db, `UPDATE tasks SET ${updates.join(', ')} WHERE id = ?`, ...params);
      audit(db, { orgId: user.org_id, userId: user.id, action: 'tarea.actualizada', entity: 'task', entityId: task.id, ip: clientIp(req) });
      res.json(one(db, 'SELECT * FROM tasks WHERE id = ?', task.id));
    })
  );

  router.delete(
    '/tasks/:id',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin', 'lawyer']);
      const task = one(db, 'SELECT * FROM tasks WHERE id = ? AND org_id = ?', req.params.id, user.org_id);
      if (!task) throw new AgentError('NOT_FOUND', 'Tarea no encontrada.', 404);
      run(db, 'DELETE FROM tasks WHERE id = ?', task.id);
      audit(db, { orgId: user.org_id, userId: user.id, action: 'tarea.eliminada', entity: 'task', entityId: task.id, ip: clientIp(req) });
      res.json({ ok: true });
    })
  );

  router.get('/deadlines', (req, res) => {
    const user = requireUser(req);
    res.json({ items: all(db, 'SELECT * FROM deadlines WHERE org_id = ? ORDER BY due_date DESC LIMIT 100', user.org_id) });
  });

  router.post(
    '/deadlines',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin', 'lawyer', 'assistant']);
      if (!isIsoDate(req.body.start_date)) throw new AgentError('VALIDATION_ERROR', 'Indique una fecha de inicio válida.', 400);
      const days = Number(req.body.days);
      if (!Number.isInteger(days) || days < 1 || days > 365) throw new AgentError('VALIDATION_ERROR', 'Los días deben estar entre 1 y 365.', 400);
      const rule = str(req.body.rule, 300);
      if (rule.length < 3) throw new AgentError('VALIDATION_ERROR', 'Indique la regla aplicada.', 400);
      const caseId = req.body.case_id ? str(req.body.case_id, 64) : null;
      if (caseId && !one(db, 'SELECT id FROM cases WHERE id = ? AND org_id = ?', caseId, user.org_id)) {
        throw new AgentError('NOT_FOUND', 'El expediente indicado no existe.', 404);
      }
      const computed = TOOLS['deadline.compute'](
        { db, orgId: user.org_id, userId: user.id, agent: { tools_allowed: ['deadline.compute'] }, input: {}, steps: [] },
        { start_date: req.body.start_date, days, business_days: Boolean(req.body.business_days), rule }
      );
      const id = uid('dl');
      run(
        db,
        `INSERT INTO deadlines (id, org_id, case_id, rule, rule_version, start_date, days, business_days, holidays_json, due_date, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        user.org_id,
        caseId,
        rule,
        computed.rule_version,
        req.body.start_date,
        days,
        computed.business_days ? 1 : 0,
        JSON.stringify(computed.holidays_applied),
        computed.due_date,
        user.id,
        nowIso()
      );
      audit(db, { orgId: user.org_id, userId: user.id, action: 'plazo.calculado', entity: 'deadline', entityId: id, meta: { due_date: computed.due_date }, ip: clientIp(req) });
      res.status(201).json({ ...one(db, 'SELECT * FROM deadlines WHERE id = ?', id), holidays_applied: computed.holidays_applied, note: computed.note });
    })
  );

  router.delete(
    '/deadlines/:id',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin', 'lawyer']);
      const deadline = one(db, 'SELECT * FROM deadlines WHERE id = ? AND org_id = ?', req.params.id, user.org_id);
      if (!deadline) throw new AgentError('NOT_FOUND', 'Plazo no encontrado.', 404);
      run(db, 'DELETE FROM deadlines WHERE id = ?', deadline.id);
      audit(db, { orgId: user.org_id, userId: user.id, action: 'plazo.eliminado', entity: 'deadline', entityId: deadline.id, ip: clientIp(req) });
      res.json({ ok: true });
    })
  );

  /* ---------------- Revisiones ---------------- */

  router.get('/reviews', (req, res) => {
    const user = requireUser(req);
    res.json({
      pending: pendingReviews(db, user.org_id),
      decided: all(
        db,
        `SELECT r.*, a.agent_id, u.name AS decided_by_name
         FROM reviews r JOIN agent_runs a ON a.id = r.run_id LEFT JOIN users u ON u.id = r.decided_by
         WHERE r.org_id = ? AND r.status != 'pendiente' ORDER BY r.decided_at DESC LIMIT 20`,
        user.org_id
      ),
    });
  });

  router.post(
    '/reviews/:id/decide',
    wrap((req, res) => {
      const user = requireUser(req);
      const review = decideReview({
        db,
        orgId: user.org_id,
        user,
        reviewId: req.params.id,
        decision: req.body.decision,
        note: str(req.body.note, 1000),
        ip: clientIp(req),
      });
      res.json(review);
    })
  );

  /* ---------------- Auditoría y métricas ---------------- */

  router.get('/audit', (req, res) => {
    const user = requireUser(req);
    const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 200);
    res.json({
      items: all(
        db,
        `SELECT a.*, u.name AS user_name FROM audit_events a LEFT JOIN users u ON u.id = a.user_id
         WHERE a.org_id = ? ORDER BY a.created_at DESC LIMIT ?`,
        user.org_id,
        limit
      ),
    });
  });

  router.get('/analytics', (req, res) => {
    const user = requireUser(req);
    const orgId = user.org_id;
    const counts = one(
      db,
      `SELECT
        (SELECT COUNT(*) FROM cases WHERE org_id = ?) AS cases,
        (SELECT COUNT(*) FROM documents WHERE org_id = ?) AS documents,
        (SELECT COUNT(*) FROM sources WHERE org_id = ?) AS sources,
        (SELECT COUNT(*) FROM agent_runs WHERE org_id = ?) AS runs,
        (SELECT COUNT(*) FROM agent_runs WHERE org_id = ? AND status = 'error') AS failed_runs,
        (SELECT COUNT(*) FROM reviews WHERE org_id = ? AND status = 'pendiente') AS pending_reviews,
        (SELECT COUNT(*) FROM tasks WHERE org_id = ? AND status != 'completada') AS open_tasks,
        (SELECT COUNT(*) FROM tasks WHERE org_id = ? AND status != 'completada' AND due_date < date('now')) AS overdue_tasks,
        (SELECT COUNT(*) FROM intake WHERE org_id = ? AND status = 'nuevo') AS new_leads`,
      orgId,
      orgId,
      orgId,
      orgId,
      orgId,
      orgId,
      orgId,
      orgId,
      orgId
    );
    const byAgent = all(
      db,
      `SELECT agent_id, COUNT(*) AS total, SUM(CASE WHEN status = 'completado' THEN 1 ELSE 0 END) AS ok
       FROM agent_runs WHERE org_id = ? GROUP BY agent_id ORDER BY total DESC LIMIT 10`,
      orgId
    );
    const byMatter = all(db, 'SELECT COALESCE(matter, "sin materia") AS matter, COUNT(*) AS total FROM cases WHERE org_id = ? GROUP BY matter', orgId);
    const recentRuns = all(
      db,
      `SELECT id, agent_id, status, started_at, duration_ms FROM agent_runs WHERE org_id = ? ORDER BY started_at DESC LIMIT 10`,
      orgId
    );
    const statuses = AGENTS.map((agent) => agentStatus(db, agent));
    res.json({
      counts,
      by_agent: byAgent,
      by_matter: byMatter,
      recent_runs: recentRuns,
      agents: {
        total: AGENTS.length,
        verified: statuses.filter((s) => s.status === 'operativo_verificado').length,
        partial: statuses.filter((s) => s.status === 'parcial').length,
        blocked: statuses.filter((s) => s.status === 'bloqueado_por_dependencia_externa').length,
      },
    });
  });

  /* ---------------- Organización ---------------- */

  router.get('/org', (req, res) => {
    const user = requireUser(req);
    res.json({
      org: one(db, 'SELECT id, name, slug, created_at FROM organizations WHERE id = ?', user.org_id),
      members: all(db, 'SELECT id, name, email, role, active, created_at, last_login_at FROM users WHERE org_id = ? ORDER BY created_at', user.org_id),
      holidays: all(db, 'SELECT * FROM holidays WHERE org_id = ? ORDER BY date', user.org_id),
      leads: ['owner', 'admin'].includes(user.role)
        ? all(db, 'SELECT * FROM intake WHERE org_id = ? ORDER BY created_at DESC LIMIT 50', user.org_id)
        : [],
    });
  });

  router.post(
    '/org/members',
    wrap((req, res) => {
      const user = requireUser(req);
      const member = createMember({
        db,
        orgId: user.org_id,
        actor: user,
        name: req.body.name,
        email: req.body.email,
        password: req.body.password,
        role: req.body.role,
        ip: clientIp(req),
      });
      res.status(201).json(member);
    })
  );

  router.patch(
    '/org/members/:id',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin']);
      const member = one(db, 'SELECT * FROM users WHERE id = ? AND org_id = ?', req.params.id, user.org_id);
      if (!member) throw new AgentError('NOT_FOUND', 'Usuario no encontrado.', 404);
      if (member.id === user.id && req.body.role && req.body.role !== member.role) {
        throw new AgentError('CONFLICT', 'No puede cambiar su propio rol.', 409);
      }
      const updates = [];
      const params = [];
      if (req.body.role && ['owner', 'admin', 'lawyer', 'assistant', 'viewer'].includes(req.body.role)) {
        if (member.role === 'owner' && req.body.role !== 'owner') {
          const owners = one(db, "SELECT COUNT(*) AS n FROM users WHERE org_id = ? AND role = 'owner' AND active = 1", user.org_id);
          if (owners.n <= 1) throw new AgentError('CONFLICT', 'Debe existir al menos un titular activo.', 409);
        }
        updates.push('role = ?');
        params.push(req.body.role);
      }
      if (req.body.active !== undefined) {
        updates.push('active = ?');
        params.push(req.body.active ? 1 : 0);
      }
      if (updates.length === 0) throw new AgentError('VALIDATION_ERROR', 'No hay cambios para aplicar.', 400);
      params.push(member.id);
      run(db, `UPDATE users SET ${updates.join(', ')} WHERE id = ?`, ...params);
      audit(db, { orgId: user.org_id, userId: user.id, action: 'usuario.actualizado', entity: 'user', entityId: member.id, ip: clientIp(req) });
      res.json(publicUser(one(db, 'SELECT * FROM users WHERE id = ?', member.id)));
    })
  );

  router.post(
    '/org/holidays',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin']);
      if (!isIsoDate(req.body.date)) throw new AgentError('VALIDATION_ERROR', 'Fecha inválida.', 400);
      const name = str(req.body.name, 120);
      if (name.length < 3) throw new AgentError('VALIDATION_ERROR', 'Indique el nombre del feriado.', 400);
      if (one(db, 'SELECT id FROM holidays WHERE org_id = ? AND date = ?', user.org_id, req.body.date)) {
        throw new AgentError('CONFLICT', 'Ese feriado ya está registrado.', 409);
      }
      const id = uid('hol');
      run(db, 'INSERT INTO holidays (id, org_id, date, name) VALUES (?, ?, ?, ?)', id, user.org_id, req.body.date, name);
      audit(db, { orgId: user.org_id, userId: user.id, action: 'feriado.creado', entity: 'holiday', entityId: id, ip: clientIp(req) });
      res.status(201).json(one(db, 'SELECT * FROM holidays WHERE id = ?', id));
    })
  );

  router.delete(
    '/org/holidays/:id',
    wrap((req, res) => {
      const user = requireUser(req);
      requireRole(user, ['owner', 'admin']);
      const holiday = one(db, 'SELECT * FROM holidays WHERE id = ? AND org_id = ?', req.params.id, user.org_id);
      if (!holiday) throw new AgentError('NOT_FOUND', 'Feriado no encontrado.', 404);
      run(db, 'DELETE FROM holidays WHERE id = ?', holiday.id);
      res.json({ ok: true });
    })
  );

  router.use((req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Ruta no encontrada.' } });
  });

  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof AgentError) {
      return res.status(error.status || 400).json({ error: { code: error.code, message: error.message } });
    }
    console.error('[api] error no controlado:', error.message);
    res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Error interno controlado.' } });
  });

  return router;
}

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { audit, getDb, one, openDb, run } from '../db.js';
import { AGENTS, CATALOG_VERSION } from './catalog.js';
import { decideReview, runAgent } from './runtime.js';
import { AgentError, callTool } from './tools.js';
import { nowIso, uid } from '../util.js';

const FIXTURE_LAW = {
  id: 'src_fixture_ley',
  title: 'FIXTURE Ley 1234/2020 (datos de prueba, no normativa real)',
  doc_type: 'ley',
  organ: 'Organización de prueba',
  number: '1234/2020',
  article: '5',
  url: 'https://example.invalid/fixture-ley-1234-2020',
  published_at: '2020-01-01',
  checked_at: '2026-12-17',
  validity: 'vigente',
  text:
    'Artículo 5.- Texto de prueba: la parte debe cumplir la obligación asumida y responder por el daño causado. ' +
    'Artículo 6.- Texto de prueba: el plazo para contestar se cuenta en días hábiles.',
};

const FIXTURE_SENTENCIA = {
  id: 'src_fixture_sentencia',
  title: 'FIXTURE Sentencia N° 45/2024 sobre Ley 1234/2020 (datos de prueba)',
  doc_type: 'sentencia',
  organ: 'Tribunal de prueba',
  number: '45/2024',
  article: null,
  url: 'https://example.invalid/fixture-sentencia-45-2024',
  published_at: '2024-06-01',
  checked_at: '2026-12-17',
  validity: 'vigente',
  text: 'Extracto de prueba: la sentencia interpreta el artículo 5 de la Ley 1234/2020 y confirma la obligación de resarcir el daño.',
};

const FIXTURE_DOC_TEXT =
  'CONTRATO DE LOCACIÓN DE PRUEBA. Entre las partes, el 12/03/2026 se acordó un canon de Gs. 3.000.000 mensuales. ' +
  'Expediente 123/2026. El locatario pagará dentro de 10 días. Correo cliente@ejemplo.com. Teléfono 0981 000 000. ' +
  'Se invoca el artículo 5 de la Ley 1234/2020. La parte pretende el pago del saldo adeudado.';

function seedFixture(db) {
  const now = nowIso();
  run(db, 'INSERT INTO organizations (id, name, slug, created_at) VALUES (?, ?, ?, ?)', 'org_a', 'Organización A', 'org-a', now);
  run(db, 'INSERT INTO organizations (id, name, slug, created_at) VALUES (?, ?, ?, ?)', 'org_b', 'Organización B', 'org-b', now);
  run(
    db,
    `INSERT INTO users (id, org_id, email, name, role, password_hash, password_salt, created_at, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    'user_owner',
    'org_a',
    'owner@test.invalid',
    'Titular A',
    'owner',
    'x',
    'y',
    now
  );
  run(
    db,
    `INSERT INTO users (id, org_id, email, name, role, password_hash, password_salt, created_at, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    'user_admin',
    'org_a',
    'admin@test.invalid',
    'Admin A',
    'admin',
    'x',
    'y',
    now
  );
  run(
    db,
    `INSERT INTO users (id, org_id, email, name, role, password_hash, password_salt, created_at, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    'user_viewer',
    'org_a',
    'viewer@test.invalid',
    'Consulta A',
    'viewer',
    'x',
    'y',
    now
  );
  run(
    db,
    `INSERT INTO users (id, org_id, email, name, role, password_hash, password_salt, created_at, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    'user_b',
    'org_b',
    'owner@org-b.invalid',
    'Titular B',
    'owner',
    'x',
    'y',
    now
  );

  for (const source of [FIXTURE_LAW, FIXTURE_SENTENCIA]) {
    run(
      db,
      `INSERT INTO sources (id, org_id, title, doc_type, organ, number, article, url, published_at, checked_at, validity, text, sha256, created_by, created_at)
       VALUES (?, 'org_a', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'hash', 'user_owner', ?)`,
      source.id,
      source.title,
      source.doc_type,
      source.organ,
      source.number,
      source.article,
      source.url,
      source.published_at,
      source.checked_at,
      source.validity,
      source.text,
      now
    );
  }

  run(
    db,
    `INSERT INTO cases (id, org_id, code, title, matter, court, client, status, notes, created_by, created_at, updated_at)
     VALUES ('case_fixture', 'org_a', 'TEST-001', 'Caso de prueba de aceptación', 'procesal civil', 'Juzgado de prueba', 'Cliente de prueba', 'abierto', 'Fixture', 'user_owner', ?, ?)`,
    now,
    now
  );
  run(
    db,
    `INSERT INTO documents (id, org_id, case_id, name, mime, size, sha256, text, pages, status, uploaded_by, created_at)
     VALUES ('doc_fixture', 'org_a', 'case_fixture', 'contrato-de-prueba.txt', 'text/plain', ?, 'hash', ?, 1, 'texto_extraido', 'user_owner', ?)`,
    FIXTURE_DOC_TEXT.length,
    FIXTURE_DOC_TEXT,
    now
  );
  run(
    db,
    `INSERT INTO tasks (id, org_id, case_id, title, detail, due_date, priority, status, assigned_to, created_by, created_at, updated_at)
     VALUES ('task_fixture', 'org_a', 'case_fixture', 'Tarea de prueba', 'Fixture', '2026-03-20', 'media', 'pendiente', 'user_owner', 'user_owner', ?, ?)`,
    now,
    now
  );
  run(
    db,
    `INSERT INTO deadlines (id, org_id, case_id, rule, rule_version, start_date, days, business_days, holidays_json, due_date, created_by, created_at)
     VALUES ('dl_fixture', 'org_a', 'case_fixture', 'Plazo de prueba', 'py-calendario-2026.1', '2026-03-02', 5, 1, '[]', '2026-03-09', 'user_owner', ?)`,
    now
  );
  run(db, `INSERT INTO holidays (id, org_id, date, name) VALUES ('hol_fixture', 'org_a', '2026-03-09', 'Feriado de prueba')`);
  audit(db, { orgId: 'org_a', userId: 'user_owner', action: 'fixture.creado', entity: 'test', entityId: 'fixture' });
}

function resolveInput(input) {
  const resolved = {};
  for (const [key, value] of Object.entries(input || {})) {
    if (value === '@case') resolved[key] = 'case_fixture';
    else if (value === '@document') resolved[key] = 'doc_fixture';
    else if (value === '@source') resolved[key] = 'src_fixture_ley';
    else resolved[key] = value;
  }
  return resolved;
}

function sourceTestInput(agent) {
  const base = resolveInput(agent.test_input);
  const citationText = 'Conforme al artículo 5 de la Ley 1234/2020, la parte debe cumplir la obligación asumida.';
  switch (agent.handler) {
    case 'legislation':
      return { query: 'Ley 1234/2020', number: '1234/2020', article: '5' };
    case 'jurisprudence':
      return { query: 'Ley 1234/2020', matter: 'civil' };
    case 'precedent':
      return { ...base, query: 'Ley 1234/2020 obligación daño' };
    case 'interpret':
      return { ...base, source_id: 'src_fixture_ley', article: '5' };
    case 'citation':
    case 'verify_sources':
    case 'hallucination':
    case 'quality':
      return { text: citationText };
    case 'validator':
      return { ...base, text: citationText };
    case 'draft':
      return { ...base, facts: `${base.facts} Se invoca el artículo 5 de la Ley 1234/2020.` };
    case 'case_analysis':
    case 'doc_intelligence':
      return { ...base, query: 'Ley 1234/2020 artículo 5' };
    case 'research':
    case 'court_rules':
      return { ...base, query: 'Ley 1234/2020 artículo 5 obligación' };
    default:
      return base;
  }
}

function invalidInput(agent) {
  const required = agent.input_schema.required || [];
  if (required.length) {
    const input = { ...resolveInput(agent.test_input) };
    delete input[required[0]];
    return input;
  }
  if (agent.input_schema.properties.limit) return { limit: 'no-numero' };
  return { campo_no_permitido: true };
}

async function expectError(fn, code) {
  try {
    await fn();
    return { passed: false, detail: `Se esperaba el error ${code} y la operación fue aceptada.` };
  } catch (error) {
    if (error.code === code) return { passed: true, detail: `Error controlado ${code}.` };
    return { passed: false, detail: `Se esperaba ${code}, se obtuvo ${error.code || error.message}.` };
  }
}

async function testAgent(db, agent, owner, admin, viewer, dbPath) {
  const results = [];
  const input = resolveInput(agent.test_input);

  // 1 · funcional positiva
  let positive = null;
  try {
    positive = await runAgent({ db, orgId: 'org_a', user: owner, agent, input, caseId: input.case_id || null });
    const ok = positive.ok && positive.output && positive.output.summary && Array.isArray(positive.output.citations);
    results.push({ name: 'funcional_positiva', passed: Boolean(ok), detail: ok ? `Salida válida (${positive.duration_ms} ms).` : 'Salida vacía o incompleta.' });
  } catch (error) {
    results.push({ name: 'funcional_positiva', passed: false, detail: `Falló: ${error.code || ''} ${error.message}` });
  }

  // 2 · negativa
  const negative = await expectError(
    () => runAgent({ db, orgId: 'org_a', user: owner, agent, input: invalidInput(agent) }),
    'VALIDATION_ERROR'
  );
  results.push({ name: 'negativa', ...negative });

  // 3 · límites
  const limited = { ...agent, limits: { ...agent.limits, max_input_chars: 10 } };
  const limitResult = await expectError(() => runAgent({ db, orgId: 'org_a', user: owner, agent: limited, input }), 'LIMIT_EXCEEDED');
  results.push({ name: 'limites', ...limitResult });

  // 4 · fuente
  if (agent.acceptance_tests.includes('fuente')) {
    try {
      const sourceRun = await runAgent({ db, orgId: 'org_a', user: owner, agent, input: sourceTestInput(agent) });
      const verified = (sourceRun.output.citations || []).some((c) => c.status === 'verificada');
      results.push({
        name: 'fuente',
        passed: verified,
        detail: verified ? 'La cita se vinculó con la fuente de prueba.' : 'No se vinculó ninguna cita con la fuente de prueba.',
      });
    } catch (error) {
      results.push({ name: 'fuente', passed: false, detail: `Falló: ${error.code || ''} ${error.message}` });
    }
  }

  // 5 · permisos
  const permission = await expectError(() => runAgent({ db, orgId: 'org_a', user: viewer, agent, input }), 'PERMISSION_DENIED');
  results.push({ name: 'permisos', ...permission });

  // 6 · aislamiento
  try {
    const ctxB = {
      db,
      orgId: 'org_b',
      userId: 'user_b',
      agent: { tools_allowed: ['corpus.search', 'case.read'] },
      input: {},
      steps: [],
    };
    const sourcesB = callTool(ctxB, 'corpus.search', { query: 'Ley 1234/2020', limit: 8 });
    let caseBlocked = false;
    try {
      callTool(ctxB, 'case.read', { case_id: 'case_fixture' });
    } catch (error) {
      caseBlocked = error.code === 'NOT_FOUND';
    }
    const ok = sourcesB.length === 0 && caseBlocked;
    results.push({
      name: 'aislamiento',
      passed: ok,
      detail: ok ? 'La organización B no ve fuentes ni expedientes de A.' : 'Se detectó fuga entre organizaciones.',
    });
  } catch (error) {
    results.push({ name: 'aislamiento', passed: false, detail: `Falló: ${error.message}` });
  }

  // 7 · persistencia
  try {
    const fresh = openDb(dbPath);
    const row = positive?.runId ? one(fresh, 'SELECT output_json, status FROM agent_runs WHERE id = ?', positive.runId) : null;
    fresh.close();
    const ok = Boolean(row && row.output_json && row.status === 'completado');
    results.push({ name: 'persistencia', passed: ok, detail: ok ? 'La ejecución y su salida sobreviven a una nueva conexión.' : 'No se recuperó la ejecución persistida.' });
  } catch (error) {
    results.push({ name: 'persistencia', passed: false, detail: `Falló: ${error.message}` });
  }

  // 8 · fallo controlado (herramienta fuera de la lista blanca)
  const failure = await expectError(
    () =>
      callTool(
        { db, orgId: 'org_a', userId: 'user_owner', agent: { tools_allowed: ['corpus.search'] }, input: {}, steps: [] },
        'audit.query',
        { limit: 1 }
      ),
    'TOOL_NOT_ALLOWED'
  );
  results.push({ name: 'fallo', ...failure });

  // 9 · revisión humana
  if (agent.acceptance_tests.includes('revision_humana')) {
    try {
      const reviewRun = await runAgent({ db, orgId: 'org_a', user: owner, agent, input });
      const review = reviewRun.review ? one(db, 'SELECT * FROM reviews WHERE id = ?', reviewRun.review.id) : null;
      const viewerBlocked = await expectError(
        () => decideReview({ db, orgId: 'org_a', user: viewer, reviewId: review.id, decision: 'aprobado' }),
        'PERMISSION_DENIED'
      );
      const decided = decideReview({ db, orgId: 'org_a', user: admin, reviewId: review.id, decision: 'aprobado', note: 'Prueba de aceptación' });
      const duplicate = await expectError(
        () => decideReview({ db, orgId: 'org_a', user: admin, reviewId: review.id, decision: 'aprobado' }),
        'CONFLICT'
      );
      const ok = Boolean(review) && viewerBlocked.passed && decided.status === 'aprobado' && duplicate.passed;
      results.push({
        name: 'revision_humana',
        passed: ok,
        detail: ok ? 'La revisión pendiente exige un rol autorizado y no admite doble decisión.' : 'La revisión humana no aplicó los controles esperados.',
      });
    } catch (error) {
      results.push({ name: 'revision_humana', passed: false, detail: `Falló: ${error.code || ''} ${error.message}` });
    }
  }

  return results;
}

export async function runSelfTest({ persistTo = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexia-selftest-'));
  const dbPath = path.join(dir, 'test.sqlite');
  const db = openDb(dbPath);
  seedFixture(db);
  const owner = one(db, 'SELECT * FROM users WHERE id = ?', 'user_owner');
  const admin = one(db, 'SELECT * FROM users WHERE id = ?', 'user_admin');
  const viewer = one(db, 'SELECT * FROM users WHERE id = ?', 'user_viewer');
  const agents = [];
  for (const agent of AGENTS) {
    const results = await testAgent(db, agent, owner, admin, viewer, dbPath);
    const passed = results.filter((r) => r.passed).length;
    agents.push({
      agent_id: agent.agent_id,
      agent_version: agent.agent_version,
      passed,
      total: results.length,
      results,
      forced_status: agent.forced_status || null,
    });
  }
  const ranAt = nowIso();
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });

  const summary = {
    ran_at: ranAt,
    catalog_version: CATALOG_VERSION,
    agents: agents.length,
    verified: agents.filter((a) => !a.forced_status && a.passed === a.total).length,
    partial: agents.filter((a) => !a.forced_status && a.passed > 0 && a.passed < a.total).length,
    failed: agents.filter((a) => !a.forced_status && a.passed === 0).length,
    blocked: agents.filter((a) => a.forced_status === 'bloqueado_por_dependencia_externa').length,
    limited: agents.filter((a) => a.forced_status === 'parcial').length,
  };

  const target = persistTo || getDb();
  for (const result of agents) {
    run(
      target,
      'INSERT INTO agent_tests (id, agent_id, agent_version, passed, total, results_json, ran_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      uid('test'),
      result.agent_id,
      result.agent_version,
      result.passed,
      result.total,
      JSON.stringify(result.results),
      ranAt
    );
  }
  return { ...summary, matrix: agents };
}

export function ensureSelfTest(db, { force = false } = {}) {
  const latest = one(db, 'SELECT ran_at FROM agent_tests ORDER BY ran_at DESC LIMIT 1');
  const versionRow = one(db, "SELECT value FROM meta WHERE key = 'selftest_version'");
  if (!force && latest && versionRow && versionRow.value === CATALOG_VERSION) return false;
  runSelfTest({ persistTo: db })
    .then(() => {
      run(db, "INSERT INTO meta (key, value) VALUES ('selftest_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", CATALOG_VERSION);
      console.log(`[selftest] ${AGENTS.length} agentes evaluados.`);
    })
    .catch((error) => {
      console.error('[selftest] error:', error.message);
    });
  return true;
}

export { FIXTURE_LAW, FIXTURE_SENTENCIA, FIXTURE_DOC_TEXT };

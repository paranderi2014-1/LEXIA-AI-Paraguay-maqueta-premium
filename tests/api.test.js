import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Database } from 'bun:sqlite';
import { openDb } from '../src/db.js';
import { createApp } from '../src/app.js';
import { runSelfTest } from '../src/agents/selftest.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lexia-api-test-'));
const dbPath = path.join(dir, 'app.sqlite');
process.env.DATA_DIR = dir;

let db;
let server;
let base;
let ownerCookie;
let viewerCookie;
let orgBCookie;

function cookieFrom(response) {
  const raw = response.headers.get('set-cookie');
  return raw ? raw.split(';')[0] : null;
}

async function req(pathname, { method = 'GET', body, cookie } = {}) {
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers: {
      ...(body ? { 'content-type': 'application/json' } : {}),
      'x-lexia-client': 'app',
      ...(cookie ? { cookie } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: response.status, data, cookie: cookieFrom(response), headers: response.headers };
}

beforeAll(async () => {
  db = openDb(dbPath);
  const app = createApp({ db, seed: true, selftest: false, publicOrgSlug: 'lexia' });
  server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

afterAll(() => {
  server?.close();
  db?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('salud y páginas', () => {
  test('health responde con la base de datos disponible', async () => {
    const { status, data } = await req('/api/health');
    expect(status).toBe(200);
    expect(data.ok).toBe(true);
  });

  test('la portada y el espacio de trabajo se sirven', async () => {
    const home = await req('/');
    expect(home.status).toBe(200);
    expect(String(home.data)).toContain('LEXIA AI');
    const appPage = await req('/app');
    expect(appPage.status).toBe(200);
    expect(String(appPage.data)).toContain('app.js');
  });
});

describe('defensa de mutaciones', () => {
  test('rechaza mutaciones sin la cabecera del cliente', async () => {
    const response = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'x@y.invalid', password: '1234567890' }),
    });
    expect(response.status).toBe(403);
  });

  test('rechaza mutaciones que no son JSON', async () => {
    const response = await fetch(`${base}/api/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain', 'x-lexia-client': 'app' },
      body: 'hola',
    });
    expect(response.status).toBe(415);
  });
});

describe('cuentas y aislamiento', () => {
  test('registra la organización A y crea su sesión', async () => {
    const { status, data, cookie } = await req('/api/auth/register', {
      method: 'POST',
      body: { orgName: 'Estudio A', name: 'Titular A', email: 'owner-a@test.invalid', password: 'Password-A-2026' },
    });
    expect(status).toBe(201);
    expect(data.user.role).toBe('owner');
    expect(cookie).toContain('lexia_session=');
    ownerCookie = cookie;
  });

  test('registra la organización B', async () => {
    const { status, cookie } = await req('/api/auth/register', {
      method: 'POST',
      body: { orgName: 'Estudio B', name: 'Titular B', email: 'owner-b@test.invalid', password: 'Password-B-2026' },
    });
    expect(status).toBe(201);
    orgBCookie = cookie;
  });

  test('A crea un expediente y B no puede leerlo ni listarlo', async () => {
    const created = await req('/api/cases', {
      method: 'POST',
      cookie: ownerCookie,
      body: { code: 'A-001', title: 'Caso privado de A', matter: 'civil' },
    });
    expect(created.status).toBe(201);
    const caseId = created.data.id;

    const crossRead = await req(`/api/cases/${caseId}`, { cookie: orgBCookie });
    expect(crossRead.status).toBe(404);

    const listB = await req('/api/cases', { cookie: orgBCookie });
    expect(listB.data.items.length).toBe(0);
  });

  test('un rol de solo lectura no ejecuta agentes ni elimina expedientes', async () => {
    const member = await req('/api/org/members', {
      method: 'POST',
      cookie: ownerCookie,
      body: { name: 'Consulta A', email: 'viewer-a@test.invalid', password: 'Password-Viewer-2026', role: 'viewer' },
    });
    expect(member.status).toBe(201);
    const login = await req('/api/auth/login', {
      method: 'POST',
      body: { email: 'viewer-a@test.invalid', password: 'Password-Viewer-2026' },
    });
    expect(login.status).toBe(200);
    viewerCookie = login.cookie;

    const run = await req('/api/agents/legal-research/run', {
      method: 'POST',
      cookie: viewerCookie,
      body: { input: { query: 'consulta de prueba' } },
    });
    expect(run.status).toBe(403);

    const cases = await req('/api/cases', { cookie: viewerCookie });
    const remove = await req(`/api/cases/${cases.data.items[0].id}`, { method: 'DELETE', cookie: viewerCookie });
    expect(remove.status).toBe(403);
  });
});

describe('corpus, agentes y verificación de citas', () => {
  let sourceId;

  test('carga una fuente de prueba con vigencia y fecha de verificación', async () => {
    const { status, data } = await req('/api/sources', {
      method: 'POST',
      cookie: ownerCookie,
      body: {
        title: 'FIXTURE Ley 1234/2020 (datos de prueba)',
        doc_type: 'ley',
        number: '1234/2020',
        article: '5',
        validity: 'vigente',
        checked_at: '2026-12-17',
        text: 'Artículo 5.- Texto de prueba: la parte debe cumplir la obligación asumida y responder por el daño causado.',
      },
    });
    expect(status).toBe(201);
    sourceId = data.id;
  });

  test('el agente de investigación cita la fuente y la marca verificada', async () => {
    const { status, data } = await req('/api/agents/legal-research/run', {
      method: 'POST',
      cookie: ownerCookie,
      body: { input: { query: 'Ley 1234/2020 artículo 5 obligación', matter: 'civil' } },
    });
    expect(status).toBe(200);
    expect(data.output.citations.length).toBeGreaterThan(0);
    expect(data.output.citations[0].status).toBe('verificada');
    expect(data.output.citations[0].source_id).toBe(sourceId);
  });

  test('una entrada inválida se rechaza con error de validación', async () => {
    const { status, data } = await req('/api/agents/legal-research/run', {
      method: 'POST',
      cookie: ownerCookie,
      body: { input: { query: '' } },
    });
    expect(status).toBe(400);
    expect(data.error.code).toBe('VALIDATION_ERROR');
  });

  test('una cita inexistente queda como no verificada', async () => {
    const { status, data } = await req('/api/agents/legal-source-verification/run', {
      method: 'POST',
      cookie: ownerCookie,
      body: { input: { text: 'La Ley 9999/2099 establece una obligación inexistente en el corpus.' } },
    });
    expect(status).toBe(200);
    expect(data.output.citations.every((c) => c.status !== 'verificada')).toBe(true);
  });

  test('B no ve las fuentes de A', async () => {
    const list = await req('/api/sources', { cookie: orgBCookie });
    expect(list.data.items.length).toBe(0);
  });
});

describe('orquestador y revisión humana', () => {
  test('una consulta de riesgo ejecuta el plan y crea revisión', async () => {
    const { status, data } = await req('/api/orchestrator/run', {
      method: 'POST',
      cookie: ownerCookie,
      body: { query: 'Necesito contestar una demanda laboral urgente; invoco la Ley 1234/2020 artículo 5' },
    });
    expect(status).toBe(200);
    expect(data.runs.length).toBeGreaterThan(3);
    expect(data.verification.total).toBeGreaterThan(0);
    expect(data.review).toBeTruthy();

    const reviews = await req('/api/reviews', { cookie: ownerCookie });
    const pending = reviews.data.pending.find((r) => r.id === data.review.id);
    expect(pending).toBeTruthy();

    const approve = await req(`/api/reviews/${data.review.id}/decide`, {
      method: 'POST',
      cookie: ownerCookie,
      body: { decision: 'aprobado', note: 'Revisado en prueba de integración' },
    });
    expect(approve.status).toBe(200);
    expect(approve.data.status).toBe('aprobado');

    const again = await req(`/api/reviews/${data.review.id}/decide`, {
      method: 'POST',
      cookie: ownerCookie,
      body: { decision: 'aprobado' },
    });
    expect(again.status).toBe(409);
  });

  test('el historial conserva la consulta', async () => {
    const { status, data } = await req('/api/orchestrator/history', { cookie: ownerCookie });
    expect(status).toBe(200);
    expect(data.items.length).toBeGreaterThan(0);
    expect(data.items[0].query).toContain('demanda laboral');
  });
});

describe('plazos y persistencia', () => {
  test('calcula días hábiles con feriados registrados', async () => {
    const holiday = await req('/api/org/holidays', {
      method: 'POST',
      cookie: ownerCookie,
      body: { date: '2026-03-09', name: 'Feriado de prueba' },
    });
    expect(holiday.status).toBe(201);
    const { status, data } = await req('/api/deadlines', {
      method: 'POST',
      cookie: ownerCookie,
      body: { start_date: '2026-03-02', days: 5, business_days: true, rule: 'Traslado de la demanda' },
    });
    expect(status).toBe(201);
    expect(data.due_date).toBe('2026-03-10');
  });

  test('los datos sobreviven a una nueva conexión', async () => {
    const fresh = new Database(dbPath);
    const cases = fresh.query('SELECT COUNT(*) AS n FROM cases').get();
    const runs = fresh.query('SELECT COUNT(*) AS n FROM agent_runs').get();
    const audits = fresh.query('SELECT COUNT(*) AS n FROM audit_events').get();
    fresh.close();
    expect(cases.n).toBeGreaterThan(0);
    expect(runs.n).toBeGreaterThan(0);
    expect(audits.n).toBeGreaterThan(0);
  });
});

describe('documentos, tareas y formulario público', () => {
  test('carga un documento y lo resume con un agente', async () => {
    const doc = await req('/api/documents', {
      method: 'POST',
      cookie: ownerCookie,
      body: {
        name: 'contrato.txt',
        text: 'CONTRATO DE LOCACIÓN. El locatario pagará Gs. 3.000.000 mensuales. Plazo: 24 meses. Rescisión con 30 días de aviso.',
      },
    });
    expect(doc.status).toBe(201);
    const summary = await req('/api/agents/document-summarization/run', {
      method: 'POST',
      cookie: ownerCookie,
      body: { input: { document_id: doc.data.id, max_sentences: 3 } },
    });
    expect(summary.status).toBe(200);
    expect(summary.data.output.summary.length).toBeGreaterThan(10);
  });

  test('crea una tarea y la completa', async () => {
    const created = await req('/api/tasks', {
      method: 'POST',
      cookie: ownerCookie,
      body: { title: 'Revisar expediente', due_date: '2026-03-20', priority: 'alta' },
    });
    expect(created.status).toBe(201);
    const updated = await req(`/api/tasks/${created.data.id}`, {
      method: 'PATCH',
      cookie: ownerCookie,
      body: { status: 'completada' },
    });
    expect(updated.data.status).toBe('completada');
  });

  test('el formulario público registra la consulta en el espacio receptor', async () => {
    const { status, data } = await req('/api/public/intake', {
      method: 'POST',
      body: { name: 'Persona Interesada', email: 'interesada@test.invalid', message: 'Necesito asesoramiento sobre un contrato.' },
    });
    expect(status).toBe(201);
    expect(data.ok).toBe(true);
    const org = await req('/api/org', { cookie: ownerCookie });
    expect(Array.isArray(org.data.leads)).toBe(true);
  });

  test('la auditoría registra las acciones sensibles', async () => {
    const { status, data } = await req('/api/audit?limit=100', { cookie: ownerCookie });
    expect(status).toBe(200);
    const actions = data.items.map((e) => e.action);
    expect(actions).toContain('agente.ejecutado');
    expect(actions).toContain('expediente.creado');
    expect(actions).toContain('revision.aprobado');
  });
});

describe('pruebas de aceptación del catálogo', () => {
  test('los 54 agentes superan su matriz o quedan bloqueados con causa', async () => {
    const result = await runSelfTest({ persistTo: db });
    expect(result.agents).toBe(54);
    expect(result.failed).toBe(0);
    expect(result.verified + result.blocked + result.limited).toBe(54);
    expect(result.blocked).toBe(3);
    expect(result.limited).toBe(1);
    expect(result.verified).toBeGreaterThanOrEqual(50);
  }, 120000);
});

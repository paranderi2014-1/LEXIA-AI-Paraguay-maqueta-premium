import { Database } from 'bun:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { nowIso, uid } from './util.js';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT UNIQUE NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL REFERENCES organizations(id),
  email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, role TEXT NOT NULL,
  password_hash TEXT NOT NULL, password_salt TEXT NOT NULL,
  created_at TEXT NOT NULL, last_login_at TEXT, active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, last_seen_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, code TEXT NOT NULL, title TEXT NOT NULL,
  matter TEXT, court TEXT, client TEXT, status TEXT NOT NULL DEFAULT 'abierto', notes TEXT,
  created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(org_id, code)
);
CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, case_id TEXT, name TEXT NOT NULL, mime TEXT,
  size INTEGER NOT NULL DEFAULT 0, sha256 TEXT, text TEXT NOT NULL, pages INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'texto_extraido', uploaded_by TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, title TEXT NOT NULL, doc_type TEXT NOT NULL,
  organ TEXT, number TEXT, article TEXT, url TEXT, published_at TEXT, checked_at TEXT,
  validity TEXT NOT NULL DEFAULT 'no_verificada', text TEXT NOT NULL, sha256 TEXT NOT NULL,
  created_by TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS agent_runs (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, agent_id TEXT NOT NULL, agent_version TEXT NOT NULL,
  user_id TEXT NOT NULL, case_id TEXT, input_json TEXT NOT NULL, output_json TEXT,
  status TEXT NOT NULL, error_code TEXT, error_message TEXT, approval_required INTEGER NOT NULL DEFAULT 0,
  started_at TEXT NOT NULL, finished_at TEXT, duration_ms INTEGER
);
CREATE TABLE IF NOT EXISTS run_steps (
  id TEXT PRIMARY KEY, run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  step_no INTEGER NOT NULL, tool TEXT NOT NULL, input_json TEXT, output_json TEXT,
  ok INTEGER NOT NULL, ms INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pendiente', requested_by TEXT NOT NULL, decided_by TEXT,
  decided_at TEXT, note TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, case_id TEXT, title TEXT NOT NULL, detail TEXT,
  due_date TEXT, priority TEXT NOT NULL DEFAULT 'media', status TEXT NOT NULL DEFAULT 'pendiente',
  assigned_to TEXT, created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS deadlines (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, case_id TEXT, rule TEXT NOT NULL, rule_version TEXT NOT NULL,
  start_date TEXT NOT NULL, days INTEGER NOT NULL, business_days INTEGER NOT NULL,
  holidays_json TEXT, due_date TEXT NOT NULL, created_by TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_events (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, user_id TEXT, action TEXT NOT NULL, entity TEXT,
  entity_id TEXT, meta_json TEXT, ip TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS agent_tests (
  id TEXT PRIMARY KEY, agent_id TEXT NOT NULL, agent_version TEXT NOT NULL, passed INTEGER NOT NULL,
  total INTEGER NOT NULL, results_json TEXT NOT NULL, ran_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS orchestrations (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, user_id TEXT NOT NULL, query TEXT NOT NULL, matter TEXT,
  risk TEXT NOT NULL, case_id TEXT, plan_json TEXT NOT NULL, result_json TEXT NOT NULL, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS intake (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT,
  message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'nuevo', created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS holidays (
  id TEXT PRIMARY KEY, org_id TEXT NOT NULL, date TEXT NOT NULL, name TEXT NOT NULL, UNIQUE(org_id, date)
);
CREATE INDEX IF NOT EXISTS idx_users_org ON users(org_id);
CREATE INDEX IF NOT EXISTS idx_cases_org ON cases(org_id);
CREATE INDEX IF NOT EXISTS idx_documents_org ON documents(org_id);
CREATE INDEX IF NOT EXISTS idx_documents_case ON documents(case_id);
CREATE INDEX IF NOT EXISTS idx_sources_org ON sources(org_id);
CREATE INDEX IF NOT EXISTS idx_runs_org ON agent_runs(org_id);
CREATE INDEX IF NOT EXISTS idx_reviews_org ON reviews(org_id);
CREATE INDEX IF NOT EXISTS idx_tasks_org ON tasks(org_id);
CREATE INDEX IF NOT EXISTS idx_audit_org ON audit_events(org_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_orchestrations_org ON orchestrations(org_id);
CREATE INDEX IF NOT EXISTS idx_agent_tests_agent ON agent_tests(agent_id, ran_at);
`;

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file, { create: true });
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  db.exec(SCHEMA);
  return db;
}

let singleton = null;

export function getDb() {
  if (singleton) return singleton;
  const dir = process.env.DATA_DIR || path.join(process.cwd(), '.data');
  singleton = openDb(path.join(dir, 'lexia.sqlite'));
  return singleton;
}

export function all(db, sql, ...params) {
  return db.query(sql).all(...params);
}

export function one(db, sql, ...params) {
  return db.query(sql).get(...params) || null;
}

export function run(db, sql, ...params) {
  return db.prepare(sql).run(...params);
}

export function audit(db, { orgId, userId = null, action, entity = null, entityId = null, meta = null, ip = null }) {
  const id = uid('aud');
  run(
    db,
    `INSERT INTO audit_events (id, org_id, user_id, action, entity, entity_id, meta_json, ip, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    orgId,
    userId,
    action,
    entity,
    entityId,
    meta ? JSON.stringify(meta) : null,
    ip,
    nowIso()
  );
  return id;
}

export function getMeta(db, key) {
  const row = one(db, 'SELECT value FROM meta WHERE key = ?', key);
  return row ? row.value : null;
}

export function setMeta(db, key, value) {
  run(db, 'INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, String(value));
}

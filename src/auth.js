import { audit, one, run } from './db.js';
import { hashPassword, hashToken, newSessionToken, verifyPassword } from './security.js';
import { isEmail, nowIso, uid } from './util.js';
import { AgentError } from './agents/tools.js';

const SESSION_DAYS = 7;

function slugify(db, name) {
  const base = String(name)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40) || 'espacio';
  let slug = base;
  let i = 1;
  while (one(db, 'SELECT id FROM organizations WHERE slug = ?', slug)) {
    i += 1;
    slug = `${base}-${i}`;
  }
  return slug;
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 10) {
    throw new AgentError('VALIDATION_ERROR', 'La contraseña debe tener al menos 10 caracteres.', 400);
  }
}

export function register({ db, orgName, name, email, password, ip = null }) {
  const cleanOrg = String(orgName || '').trim();
  const cleanName = String(name || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (cleanOrg.length < 2) throw new AgentError('VALIDATION_ERROR', 'El nombre del despacho es obligatorio.', 400);
  if (cleanName.length < 2) throw new AgentError('VALIDATION_ERROR', 'El nombre de la persona es obligatorio.', 400);
  if (!isEmail(cleanEmail)) throw new AgentError('VALIDATION_ERROR', 'El correo electrónico no es válido.', 400);
  validatePassword(password);
  if (one(db, 'SELECT id FROM users WHERE email = ?', cleanEmail)) {
    throw new AgentError('CONFLICT', 'Ya existe una cuenta con ese correo electrónico.', 409);
  }
  const now = nowIso();
  const orgId = uid('org');
  const userId = uid('usr');
  const { salt, hash } = hashPassword(password);
  db.transaction(() => {
    run(db, 'INSERT INTO organizations (id, name, slug, created_at) VALUES (?, ?, ?, ?)', orgId, cleanOrg, slugify(db, cleanOrg), now);
    run(
      db,
      `INSERT INTO users (id, org_id, email, name, role, password_hash, password_salt, created_at, active)
       VALUES (?, ?, ?, ?, 'owner', ?, ?, ?, 1)`,
      userId,
      orgId,
      cleanEmail,
      cleanName,
      hash,
      salt,
      now
    );
  })();
  audit(db, { orgId, userId, action: 'organizacion.creada', entity: 'organization', entityId: orgId, meta: { name: cleanOrg }, ip });
  audit(db, { orgId, userId, action: 'sesion.registro', entity: 'user', entityId: userId, ip });
  const session = createSession(db, userId);
  return { user: publicUser(one(db, 'SELECT * FROM users WHERE id = ?', userId)), org: one(db, 'SELECT * FROM organizations WHERE id = ?', orgId), ...session };
}

export function login({ db, email, password, ip = null }) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const user = one(db, 'SELECT * FROM users WHERE email = ?', cleanEmail);
  if (!user || !user.active || !verifyPassword(password, user.password_salt, user.password_hash)) {
    throw new AgentError('INVALID_CREDENTIALS', 'Correo o contraseña incorrectos.', 401);
  }
  run(db, 'UPDATE users SET last_login_at = ? WHERE id = ?', nowIso(), user.id);
  audit(db, { orgId: user.org_id, userId: user.id, action: 'sesion.inicio', entity: 'user', entityId: user.id, ip });
  const session = createSession(db, user.id);
  return { user: publicUser(user), org: one(db, 'SELECT * FROM organizations WHERE id = ?', user.org_id), ...session };
}

export function createSession(db, userId) {
  const token = newSessionToken();
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  run(
    db,
    'INSERT INTO sessions (id, user_id, token_hash, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?)',
    uid('sess'),
    userId,
    hashToken(token),
    now.toISOString(),
    expires.toISOString(),
    now.toISOString()
  );
  return { token, expires_at: expires.toISOString() };
}

export function getSessionUser(db, token) {
  if (!token) return null;
  const row = one(
    db,
    `SELECT s.id AS session_id, s.expires_at, s.last_seen_at, u.*, o.name AS org_name, o.slug AS org_slug
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     JOIN organizations o ON o.id = u.org_id
     WHERE s.token_hash = ?`,
    hashToken(token)
  );
  if (!row || !row.active) return null;
  if (new Date(row.expires_at).getTime() < Date.now()) {
    run(db, 'DELETE FROM sessions WHERE id = ?', row.session_id);
    return null;
  }
  const lastSeen = new Date(row.last_seen_at).getTime();
  if (Date.now() - lastSeen > 5 * 60 * 1000) {
    run(db, 'UPDATE sessions SET last_seen_at = ? WHERE id = ?', nowIso(), row.session_id);
  }
  return {
    id: row.id,
    org_id: row.org_id,
    email: row.email,
    name: row.name,
    role: row.role,
    org_name: row.org_name,
    org_slug: row.org_slug,
    session_id: row.session_id,
  };
}

export function logout(db, token, user, ip = null) {
  if (!token) return;
  run(db, 'DELETE FROM sessions WHERE token_hash = ?', hashToken(token));
  if (user) audit(db, { orgId: user.org_id, userId: user.id, action: 'sesion.cierre', entity: 'user', entityId: user.id, ip });
}

export function changePassword({ db, user, currentPassword, nextPassword, ip = null }) {
  const row = one(db, 'SELECT * FROM users WHERE id = ?', user.id);
  if (!row || !verifyPassword(currentPassword, row.password_salt, row.password_hash)) {
    throw new AgentError('INVALID_CREDENTIALS', 'La contraseña actual no coincide.', 401);
  }
  validatePassword(nextPassword);
  const { salt, hash } = hashPassword(nextPassword);
  run(db, 'UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?', hash, salt, user.id);
  run(db, 'DELETE FROM sessions WHERE user_id = ? AND id != ?', user.id, user.session_id);
  audit(db, { orgId: user.org_id, userId: user.id, action: 'usuario.password', entity: 'user', entityId: user.id, ip });
}

export function publicUser(user) {
  if (!user) return null;
  return { id: user.id, org_id: user.org_id, email: user.email, name: user.name, role: user.role };
}

export function createMember({ db, orgId, actor, name, email, password, role, ip = null }) {
  if (!['owner', 'admin'].includes(actor.role)) throw new AgentError('PERMISSION_DENIED', 'Solo administradores pueden crear usuarios.', 403);
  if (!['admin', 'lawyer', 'assistant', 'viewer'].includes(role)) throw new AgentError('VALIDATION_ERROR', 'Rol inválido.', 400);
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!isEmail(cleanEmail)) throw new AgentError('VALIDATION_ERROR', 'El correo electrónico no es válido.', 400);
  if (one(db, 'SELECT id FROM users WHERE email = ?', cleanEmail)) throw new AgentError('CONFLICT', 'Ese correo ya está registrado.', 409);
  validatePassword(password);
  const { salt, hash } = hashPassword(password);
  const id = uid('usr');
  run(
    db,
    `INSERT INTO users (id, org_id, email, name, role, password_hash, password_salt, created_at, active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
    id,
    orgId,
    cleanEmail,
    String(name || '').trim() || cleanEmail,
    role,
    hash,
    salt,
    nowIso()
  );
  audit(db, { orgId, userId: actor.id, action: 'usuario.creado', entity: 'user', entityId: id, meta: { role }, ip });
  return publicUser(one(db, 'SELECT * FROM users WHERE id = ?', id));
}

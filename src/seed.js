import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { one, run } from './db.js';
import { hashPassword } from './security.js';
import { nowIso, uid } from './util.js';

const PUBLIC_HOLIDAYS_2026 = [
  ['2026-01-01', 'Año Nuevo'],
  ['2026-03-01', 'Día de los Héroes'],
  ['2026-05-01', 'Día del Trabajador'],
  ['2026-05-14', 'Independencia Nacional'],
  ['2026-05-15', 'Independencia Nacional (segundo día)'],
  ['2026-06-12', 'Paz del Chaco'],
  ['2026-08-15', 'Fundación de Asunción'],
  ['2026-09-29', 'Batalla de Boquerón'],
  ['2026-12-08', 'Virgen de Caacupé'],
  ['2026-12-25', 'Navidad'],
];

export function ensureSeed(db, { publicOrgSlug = process.env.PUBLIC_ORG_SLUG || 'lexia', demoEmail = process.env.DEMO_EMAIL || 'demo@lexia.py' } = {}) {
  let org = one(db, 'SELECT * FROM organizations WHERE slug = ?', publicOrgSlug);
  if (org) return org;
  const now = nowIso();
  const orgId = uid('org');
  const userId = uid('usr');
  const password = process.env.DEMO_PASSWORD || crypto.randomBytes(12).toString('base64url');
  const { salt, hash } = hashPassword(password);
  db.transaction(() => {
    run(db, 'INSERT INTO organizations (id, name, slug, created_at) VALUES (?, ?, ?, ?)', orgId, 'LEXIA AI Paraguay', publicOrgSlug, now);
    run(
      db,
      `INSERT INTO users (id, org_id, email, name, role, password_hash, password_salt, created_at, active)
       VALUES (?, ?, ?, ?, 'owner', ?, ?, ?, 1)`,
      userId,
      orgId,
      demoEmail.toLowerCase(),
      'Cuenta de demostración',
      hash,
      salt,
      now
    );
    for (const [date, name] of PUBLIC_HOLIDAYS_2026) {
      run(db, 'INSERT OR IGNORE INTO holidays (id, org_id, date, name) VALUES (?, ?, ?, ?)', uid('hol'), orgId, date, name);
    }
  })();
  const dataDir = process.env.DATA_DIR || path.join(process.cwd(), '.data');
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    const file = path.join(dataDir, 'demo-account.txt');
    fs.writeFileSync(
      file,
      `Cuenta de demostración de LEXIA AI Paraguay\nCorreo: ${demoEmail.toLowerCase()}\nContraseña: ${password}\nCreada: ${now}\nCambie esta contraseña o cree su propio espacio desde /app.\n`,
      { mode: 0o600 }
    );
    console.log(`[seed] Espacio público creado. Credenciales de demostración en ${file}`);
  } catch (error) {
    console.warn('[seed] No se pudo escribir el archivo de credenciales:', error.message);
  }
  return one(db, 'SELECT * FROM organizations WHERE id = ?', orgId);
}

export { PUBLIC_HOLIDAYS_2026 };

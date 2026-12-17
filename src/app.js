import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb } from './db.js';
import { createApiRouter } from './api.js';
import { SECURITY_HEADERS } from './security.js';
import { ensureSeed } from './seed.js';
import { ensureSelfTest } from './agents/selftest.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const siteDir = path.join(__dirname, '..', 'site');
const docDir = path.join(__dirname, '..', 'doc');

export function createApp({ db = getDb(), publicOrgSlug = process.env.PUBLIC_ORG_SLUG || 'lexia', seed = true, selftest = true } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    for (const [key, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(key, value);
    next();
  });

  app.use(express.json({ limit: '1mb' }));
  app.use('/api', createApiRouter({ db, publicOrgSlug }));

  app.get('/app', (req, res) => res.sendFile(path.join(siteDir, 'app.html')));
  app.get('/', (req, res) => res.sendFile(path.join(siteDir, 'index.html')));

  app.use('/doc', express.static(docDir));
  app.use(express.static(siteDir, { extensions: ['html'] }));

  app.use((req, res, next) => {
    if (req.method !== 'GET') return res.status(404).end();
    if (req.path.startsWith('/app')) return res.sendFile(path.join(siteDir, 'app.html'));
    res.sendFile(path.join(siteDir, 'index.html'));
  });

  if (seed) ensureSeed(db, { publicOrgSlug });
  if (selftest) ensureSelfTest(db);

  return app;
}

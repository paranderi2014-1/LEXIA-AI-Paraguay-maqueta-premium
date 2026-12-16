import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

const siteDir = path.join(__dirname, 'site');
const docDir = path.join(__dirname, 'doc');

app.use(express.static(siteDir));
app.use('/doc', express.static(docDir));

app.use((req, res) => {
  if (req.method !== 'GET') {
    return res.status(404).end();
  }
  res.sendFile(path.join(siteDir, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`LEXIA AI Paraguay server listening on http://${HOST}:${PORT}`);
});

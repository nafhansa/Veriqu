// Adaptor Node: jalankan dengan `node server.js` (butuh Node 18+). Kunci mitra dibaca dari variabel lingkungan.
import http from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { buatHandler } from './src/handler.js';

// .env lokal opsional (tidak di-commit); di platform deploy pakai secret.
if (existsSync(new URL('./.env', import.meta.url))) {
  for (const baris of readFileSync(new URL('./.env', import.meta.url), 'utf8').split('\n')) {
    const m = baris.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !(m[1] in process.env)) process.env[m[1]] = m[2];
  }
}

const handle = buatHandler(process.env);
const port = Number(process.env.PORT || 8787);
http.createServer(async (req, res) => {
  const resp = await handle(new Request(`http://${req.headers.host || 'localhost'}${req.url}`, { method: req.method }));
  res.writeHead(resp.status, Object.fromEntries(resp.headers));
  res.end(Buffer.from(await resp.arrayBuffer()));
}).listen(port, () => console.log(JSON.stringify({ layanan: 'veriqu-integrasi', port })));

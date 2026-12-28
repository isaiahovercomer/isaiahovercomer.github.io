// 週報表本機預覽伺服器：靜態檔＋ /api/report/*、/api/auth/*（D1 以 node:sqlite 模擬，資料只在記憶體）
// 用法：node tests/report-dev-server.mjs [port]　→ http://127.0.0.1:8799/report/
//       開 /__login 會以站長身分登入（只存在於這個本機伺服器）
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { onRequest as reportApi } from '../functions/api/report/[[path]].js';
import { onRequest as authApi } from '../functions/api/auth/[[path]].js';
import { makeEnv, login } from './report-mock.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.argv[2] || 8799);
const env = makeEnv();
const owner = await login(env, { email: 'isaiah.overcomer@gmail.com', name: '站長（本機）' });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    if (url.pathname === '/__login') {
      res.writeHead(302, { 'Set-Cookie': `${owner.cookie}; Path=/; HttpOnly`, Location: '/report/' });
      return res.end();
    }
    if (url.pathname.startsWith('/api/')) {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const request = new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
      const handler = url.pathname.startsWith('/api/report') ? reportApi : url.pathname.startsWith('/api/auth') ? authApi : null;
      const out = handler ? await handler({ request, env, waitUntil() {} }) : new Response('{"error":"not_found"}', { status: 404 });
      res.writeHead(out.status, Object.fromEntries(out.headers));
      return res.end(Buffer.from(await out.arrayBuffer()));
    }
    let file = path.join(root, decodeURIComponent(url.pathname));
    if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    const st = await stat(file).catch(() => null);
    if (st && st.isDirectory()) {
      if (!url.pathname.endsWith('/')) { res.writeHead(308, { Location: url.pathname + '/' + url.search }); return res.end(); }
      file = path.join(file, 'index.html');
    }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('not found');
  }
}).listen(port, '127.0.0.1', () => console.log(`report dev server: http://127.0.0.1:${port}/report/`));

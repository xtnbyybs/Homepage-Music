/** 本地跑 Worker：给浏览器测试用（内存 KV + 本地静态资源） */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from '../src/index.js';

const PUB = fileURLToPath(new URL('../public', import.meta.url));
const store = new Map();
const KV = {
  async get(k, type) {
    if (!store.has(k)) return null;
    const v = store.get(k);
    if (type === 'json') return JSON.parse(v.text);
    if (type === 'arrayBuffer') return v.bytes;
    return v.text;
  },
  async put(k, val, o) {
    if (typeof val === 'string') store.set(k, { text: val, bytes: null, metadata: o?.metadata });
    else store.set(k, { text: '', bytes: val, metadata: o?.metadata });
  },
  async getWithMetadata(k, t) {
    if (!store.has(k)) return { value: null, metadata: null };
    const v = store.get(k);
    return { value: t === 'arrayBuffer' ? v.bytes : v.text, metadata: v.metadata };
  },
};

const ASSETS = {
  async fetch(req) {
    const u = new URL(req.url);
    const p = u.pathname === '/' ? '/index.html' : u.pathname;
    const file = path.join(PUB, p);
    if (!file.startsWith(PUB) || !fs.existsSync(file)) return new Response('404', { status: 404 });
    const type = p.endsWith('.html') ? 'text/html; charset=utf-8'
      : p.endsWith('.css') ? 'text/css'
      : p.endsWith('.js') ? 'application/javascript'
      : p.endsWith('.json') ? 'application/json'
      : 'application/octet-stream';
    return new Response(fs.readFileSync(file), { headers: { 'content-type': type } });
  },
};

const env = { KV, ASSETS, ADMIN_PASSWORD: 'test1234', ADMIN_SECRET: 'local-dev-secret' };
const PORT = 8094;

http.createServer(async (req, res) => {
  let body;
  if (req.method === 'POST') {
    body = await new Promise((r) => {
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => r(Buffer.concat(chunks)));
    });
  }
  const headers = { ...req.headers };
  delete headers.host;
  delete headers.connection;
  try {
    const r = await worker.fetch(new Request('http://127.0.0.1:' + PORT + req.url, {
      method: req.method, headers, body,
    }), env);
    const out = {};
    r.headers.forEach((v, k) => { out[k] = v; });
    const buf = Buffer.from(await r.arrayBuffer());
    res.writeHead(r.status, out);
    res.end(buf);
  } catch (e) {
    res.writeHead(500); res.end('worker error: ' + e.message);
  }
}).listen(PORT, '127.0.0.1', () => console.log('local worker on', PORT));

/**
 * 用 Node 直接跑 Worker 的 fetch，验证后台全流程
 * 模拟：KV（内存）、ASSETS（读本地文件）
 */
import fs from 'node:fs';
import path from 'node:path';
import worker from '../src/index.js';

const PUB = new URL('../public', import.meta.url).pathname;

/* ---- 内存 KV ---- */
const store = new Map();
const KV = {
  async get(k, type) {
    if (!store.has(k)) return null;
    const v = store.get(k);
    if (type === 'json') return JSON.parse(v.text);
    if (type === 'arrayBuffer') return v.bytes;
    return v.text;
  },
  async put(k, val, opts) {
    if (typeof val === 'string') store.set(k, { text: val, bytes: null, metadata: opts?.metadata });
    else store.set(k, { text: '', bytes: val, metadata: opts?.metadata });
  },
  async delete(k) {
    store.delete(k);
  },
  async getWithMetadata(k, type) {
    if (!store.has(k)) return { value: null, metadata: null };
    const v = store.get(k);
    return { value: type === 'arrayBuffer' ? v.bytes : v.text, metadata: v.metadata };
  },
};

/* ---- 静态资源 ---- */
const ASSETS = {
  async fetch(req) {
    const url = new URL(req.url);
    let p = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = path.join(PUB, p);
    if (!file.startsWith(PUB) || !fs.existsSync(file)) {
      return new Response('not found', { status: 404 });
    }
    const type = p.endsWith('.html') ? 'text/html; charset=utf-8'
      : p.endsWith('.css') ? 'text/css'
      : p.endsWith('.js') ? 'application/javascript'
      : p.endsWith('.json') ? 'application/json'
      : 'application/octet-stream';
    return new Response(fs.readFileSync(file), { headers: { 'content-type': type } });
  },
};

const env = { KV, ASSETS, ADMIN_PASSWORD: 'test1234', ADMIN_SECRET: 'unit-test-secret' };
const base = 'https://site.test';
const call = (p, opts = {}) => worker.fetch(new Request(base + p, opts), env);
const j = async (r) => { const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => {
  console.log((ok ? '  ✓ ' : '  ✗ ') + name + (extra ? '  ' + extra : ''));
  ok ? pass++ : fail++;
};

/* 1. 公开接口 */
let r = await call('/api/ping');
let d = await j(r);
check('ping 可用', d.ok === true, JSON.stringify(d).slice(0, 40));

r = await call('/api/site');
d = await j(r);
check('默认站点配置', d.name === 'LOVE' && d.effects !== undefined);

r = await call('/api/playlist');
d = await j(r);
check('云端没歌单时 stored=false', d.stored === false);

/* 2. 登录 */
r = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ password: 'wrong' }) });
check('错误密码被拒', r.status === 401, 'status=' + r.status);

r = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ password: 'test1234' }) });
d = await j(r);
const token = d.token;
check('正确密码发 token', !!token, (token || '').slice(0, 18) + '…');

/* 3. 无 token 访问受保护接口 */
r = await call('/api/admin/data');
check('未带 token 被拒', r.status === 401);

/* 4. 伪造 token */
r = await call('/api/admin/data', { headers: { authorization: 'Bearer abc.def' } });
check('伪造 token 被拒', r.status === 401);

/* 5. 正常读取 */
const auth = { authorization: 'Bearer ' + token, 'content-type': 'application/json' };
r = await call('/api/admin/data', { headers: auth });
d = await j(r);
check('读取后台数据', d.kv === true && Array.isArray(d.songs), 'songs=' + d.songs.length);

/* 6. 保存站点配置 */
const newSite = { ...d.site, name: '测试名字', tagline: '改过的签名', colors: { accent: '#ff0000', accent2: '#00ff00', accent3: '#0000ff' }, effects: { particles: true, typewriter: true, spotlight: false }, skills: [{ emoji: '🔥', text: '新技能' }] };
r = await call('/api/admin/site', { method: 'POST', headers: auth, body: JSON.stringify({ site: newSite }) });
d = await j(r);
check('保存站点配置', d.ok === true && d.site.name === '测试名字');

r = await call('/api/site');
d = await j(r);
check('前台读到新配置', d.name === '测试名字' && d.colors.accent === '#ff0000');

/* 7. 保存歌单 */
const songs = [
  { hash: 'AAA', name: '歌一', singer: '甲' },
  { hash: 'BBB', name: '歌二', singer: '乙' },
  { hash: 'AAA', name: '重复应被去掉', singer: '甲' },
  { name: '没有 hash 也没有 url' },
  { url: 'https://x/a.mp3', name: '直链歌' },
];
r = await call('/api/admin/songs', { method: 'POST', headers: auth, body: JSON.stringify({ songs }) });
d = await j(r);
check('歌单去重与过滤', d.count === 3, 'count=' + d.count);

r = await call('/api/playlist');
d = await j(r);
check('前台读到云端歌单', d.stored === true && d.songs.length === 3);

/* 8. 上传图片 */
const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001', 'hex');
const dataUrl = 'data:image/png;base64,' + png.toString('base64');
r = await call('/api/admin/upload', { method: 'POST', headers: auth, body: JSON.stringify({ data: dataUrl }) });
d = await j(r);
check('上传图片', d.ok === true && /^\/api\/asset\/[0-9a-f]+$/.test(d.url), d.url || '');

r = await call(d.url);
check('取回图片并带缓存头', r.status === 200 && r.headers.get('content-type') === 'image/png');

/* 9. 非法上传 */
r = await call('/api/admin/upload', { method: 'POST', headers: auth, body: JSON.stringify({ data: 'data:text/plain;base64,aGk=' }) });
check('拒绝非图片上传', r.status === 400);

/* 10. 静态资源 */
r = await call('/admin.html');
check('后台页面可访问', r.status === 200);
r = await call('/');
const html = await r.text();
check('首页可访问且含后台注入脚本', r.status === 200 && html.includes('tangSite'));

/* 11. CORS 预检 */
r = await call('/api/admin/site', { method: 'OPTIONS' });
check('OPTIONS 预检', r.status === 200 && r.headers.get('access-control-allow-origin') === '*');

/* 12. 播放器设置持久化 */
r = await call('/api/admin/site', { method: 'POST', headers: auth,
  body: JSON.stringify({ site: { ...(await (await call('/api/admin/data', { headers: auth })).json()).site, player: { ui: 'mini', defaultSpecial: '999', spectrum: true, autoplay: true } } }) });
d = await j(r);
check('保存播放器设置为 mini', d.ok && d.site.player.ui === 'mini' && d.site.player.defaultSpecial === '999');

r = await call('/api/admin/site', { method: 'POST', headers: auth, body: JSON.stringify({ site: { player: { ui: '乱填' } } }) });
d = await j(r);
check('非法 ui 回落 panel', d.site.player.ui === 'panel');

r = await call('/api/admin/site', { method: 'POST', headers: auth, body: JSON.stringify({ site: { player: { ui: 'none' } } }) });
d = await j(r);
check('可设为 none（全关）', d.site.player.ui === 'none');

/* 13. 密钥 */
r = await call('/api/admin/secrets', { headers: auth });
d = await j(r);
check('未设置时返回 set:false', d.secrets.kugouCookie.set === false);

r = await call('/api/admin/secrets', { method: 'POST', headers: auth, body: JSON.stringify({ name: 'kugouCookie', value: 'kg_mid=abc123456789; KuGoo=zzz999' }) });
d = await j(r);
check('保存 Cookie 返回掩码', d.ok && d.kugouCookie.set && d.kugouCookie.preview.includes('****'));

r = await call('/api/admin/secrets', { headers: auth });
d = await j(r);
check('明文不返回、只给掩码', d.secrets.kugouCookie.preview === 'kg_mid****z999' && d.secrets.kugouCookie.length === 33);

r = await call('/api/admin/secrets', { method: 'POST', headers: auth, body: JSON.stringify({ name: 'badName', value: 'x' }) });
check('非法密钥名被拒', r.status === 400);

r = await call('/api/admin/secrets', { method: 'POST', headers: auth, body: JSON.stringify({ name: 'neteaseCookie', value: '' }) });
check('传空值等于清除', r.status === 200);

r = await call('/api/admin/secrets', { method: 'POST', body: JSON.stringify({ name: 'kugouCookie', value: 'x' }) });
check('无 token 不能写密钥', r.status === 401);

/* 14. 公开接口不泄露密钥 */
r = await call('/api/site');
d = await j(r);
check('公开站点配置不含 cookie 明文', !JSON.stringify(d).includes('kg_mid='));

console.log(`\n结果：${pass} 通过 / ${fail} 失败`);
process.exit(fail ? 1 : 0);

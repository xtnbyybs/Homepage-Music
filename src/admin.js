/**
 * 后台接口
 * 公开：GET /api/site、GET /api/playlist、GET /api/asset/:id
 * 登录：POST /api/admin/login
 * 受保护：GET /api/admin/data、POST /api/admin/site、POST /api/admin/songs、POST /api/admin/upload
 */

import { issueToken, checkPassword, requireAuth, json } from './auth.js';
import {
  getSite, putSite, getSongs, putSongs, putAsset, getAsset, kvReady,
  getSecret, putSecret, maskSecret, SECRET_NAMES,
} from './store.js';
import { normalizeSongs } from './site.js';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization',
};

const j = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS },
  });

async function body(req) {
  try {
    return await req.json();
  } catch (e) {
    return {};
  }
}

/** 从 data:image/...;base64,xxx 里解出二进制 */
function parseDataUrl(s) {
  if (typeof s !== 'string') return null;
  const m = /^data:(image\/(?:png|jpeg|webp|gif|svg\+xml));base64,([A-Za-z0-9+/=]+)$/.exec(s);
  if (!m) return null;
  const bin = atob(m[2]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, type: m[1] };
}

export async function handleAdmin(request, env, path) {
  const method = request.method;

  /* ── 登录 ── */
  if (path === '/admin/login' && method === 'POST') {
    if (!env.ADMIN_PASSWORD) {
      return j({ error: 'no_password', hint: '先设置 ADMIN_PASSWORD：npx wrangler secret put ADMIN_PASSWORD' }, 500);
    }
    const b = await body(request);
    if (!(await checkPassword(String(b.password || ''), env))) {
      return j({ error: 'bad_password', hint: '密码不对' }, 401);
    }
    const token = await issueToken(env);
    return j({ ok: true, token, kv: kvReady(env) });
  }

  /* ── 登录态检查 ── */
  if (path === '/admin/session') {
    return requireAuth(request, env, () => j({ ok: true, kv: kvReady(env) }));
  }

  /* ── 一次拉全部 ── */
  if (path === '/admin/data' && method === 'GET') {
    return requireAuth(request, env, async () => {
      const [site, songs] = await Promise.all([getSite(env), getSongs(env)]);
      const sec = {};
      for (const n of SECRET_NAMES) sec[n] = maskSecret(await getSecret(env, n));
      sec._env = { kugouCookie: env.KUGOU_COOKIE ? 'set' : 'empty' };
      return j({
        site, songs: songs || [], stored: songs !== null,
        kv: kvReady(env), secrets: sec,
      });
    });
  }

  /* ── 保存站点配置 ── */
  if (path === '/admin/site' && method === 'POST') {
    return requireAuth(request, env, async () => {
      if (!kvReady(env)) return j({ error: 'no_kv', hint: '没有绑定 KV，无法保存' }, 500);
      const b = await body(request);
      const saved = await putSite(env, b.site || b);
      return j({ ok: true, site: saved });
    });
  }

  /* ── 保存歌单 ── */
  if (path === '/admin/songs' && method === 'POST') {
    return requireAuth(request, env, async () => {
      if (!kvReady(env)) return j({ error: 'no_kv', hint: '没有绑定 KV，无法保存' }, 500);
      const b = await body(request);
      const songs = await putSongs(env, b.songs);
      return j({ ok: true, count: songs.length, songs });
    });
  }

  /* ── 上传图片（头像等） ── */
  if (path === '/admin/upload' && method === 'POST') {
    return requireAuth(request, env, async () => {
      if (!kvReady(env)) return j({ error: 'no_kv' }, 500);
      const b = await body(request);
      const parsed = parseDataUrl(b.data);
      if (!parsed) return j({ error: 'bad_image', hint: '只收 png/jpeg/webp/gif/svg 的 base64' }, 400);
      if (parsed.bytes.length > 600 * 1024) {
        return j({ error: 'too_large', hint: '图片超过 600KB，压缩后再传' }, 413);
      }
      const res = await putAsset(env, parsed.bytes, parsed.type);
      return j({ ok: true, ...res });
    });
  }

  /* ── 密钥：只返回掩码，永不回明文 ── */
  if (path === '/admin/secrets') {
    return requireAuth(request, env, async () => {
      if (method === 'GET') {
        const out = {};
        for (const n of SECRET_NAMES) {
          out[n] = maskSecret(await getSecret(env, n));
        }
        // 也说明 Worker 环境变量里有没有
        out._env = {
          kugouCookie: env.KUGOU_COOKIE ? 'set' : 'empty',
        };
        return j({ secrets: out });
      }
      if (method === 'POST') {
        if (!kvReady(env)) return j({ error: 'no_kv' }, 500);
        const b = await body(request);
        const name = String(b.name || '');
        if (!SECRET_NAMES.includes(name)) return j({ error: 'bad_name' }, 400);
        const ok = await putSecret(env, name, b.value);
        if (!ok) return j({ error: 'bad_name' }, 400);
        return j({ ok: true, [name]: maskSecret(await getSecret(env, name)) });
      }
      return j({ error: 'method' }, 405);
    });
  }

  return j({ error: 'not_found', path }, 404);
}

/** 公开接口（站点 / 歌单 / 图片） */
export async function handlePublic(request, env, path) {
  if (path === '/site') {
    const site = await getSite(env);
    return j(site);
  }

  if (path === '/playlist') {
    const songs = await getSongs(env);
    if (songs === null) {
      // 后台没存过 → 告诉前端去读静态 playlist.json
      return j({ stored: false, songs: [] });
    }
    return j({ stored: true, songs });
  }

  if (path.startsWith('/asset/')) {
    if (request.method !== 'GET') return j({ error: 'method' }, 405);
    const id = path.slice('/asset/'.length);
    if (!/^[0-9a-f]{8,32}$/.test(id)) return j({ error: 'bad_id' }, 400);
    const a = await getAsset(env, id);
    if (!a) return j({ error: 'not_found' }, 404);
    return new Response(a.bytes, {
      headers: {
        'content-type': a.type,
        'cache-control': 'public, max-age=31536000, immutable',
        'access-control-allow-origin': '*',
      },
    });
  }

  return null;
}

export { normalizeSongs };

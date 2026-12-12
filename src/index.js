/**
 * 汤 · LOVE —— 站点 + 酷狗代理 + 后台
 * ══════════════════════════════════════════════════════════════
 * 公开
 *   /api/ping                     自检
 *   /api/site                     站点配置（后台改的文案/头像/配色/特效）
 *   /api/playlist                 歌单（后台存过就返回，否则 stored:false）
 *   /api/asset/:id                后台传的图片
 *   /api/search /api/song /api/lyric /api/special /api/me   酷狗代理
 * 后台（需登录）
 *   POST /api/admin/login         { password } → { token }
 *   GET  /api/admin/data          { site, songs, stored }
 *   POST /api/admin/site          { site }
 *   POST /api/admin/songs         { songs }
 *   POST /api/admin/upload        { data: 'data:image/...;base64,...' }
 * 其他
 *   *                             静态资源（public/），/admin.html 就是后台页面
 * ══════════════════════════════════════════════════════════════
 */

import { handleKugou } from './kugou.js';
import { searchNetease, resolveNetease } from './netease.js';
import { handleAdmin, handlePublic } from './admin.js';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization',
};

const CORSJ = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
  'access-control-allow-origin': '*',
};
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: CORSJ });

/** 搜酷狗（复用 handleKugou，包一层拿到 JSON） */
async function searchKugou(kw, n, qs, env) {
  const q = new URLSearchParams(qs);
  q.set('kw', kw);
  q.set('n', String(n));
  const r = await handleKugou('/search', q, env || {});
  const d = await r.json();
  return (d.list || []).map((s) => ({
    source: 'kugou',
    id: s.hash,
    hash: s.hash,
    name: s.name,
    singer: s.singer,
    album: s.album,
    dur: s.dur,
    // 酷狗 pay_type：0=免费，2/3=付费/会员
    playable: (s.pay ?? 0) === 0,
    fee: s.pay ?? 0,
    cover: '',
  }));
}

/** 验证一首歌是否真能拿到地址（并发跑，最多 MAX 条） */
async function verifyOne(item, env) {
  try {
    if (item.source === 'netease') {
      const r = await resolveNetease(item.id, env);
      return !r.locked;
    }
    const q = new URLSearchParams({ hash: item.hash });
    const r = await handleKugou('/song', q, env || {});
    const d = await r.json();
    return !!d.url;
  } catch (e) {
    return false;
  }
}

/** 聚合搜索 */
async function searchMulti(kw, n, src, qs, env) {
  const want = (src || 'all').toLowerCase();
  const tasks = [];
  if (want === 'all' || want === 'kugou') {
    tasks.push(searchKugou(kw, n, qs, env).catch(() => []));
  }
  const dbg = qs.get('debug') === '1';
  const errs = {};
  if (want === 'all' || want === 'netease') {
    tasks.push(
      searchNetease(kw, n, env).catch((e) => {
        errs.netease = { msg: (e && e.message) || String(e), stage: (e && e.stage) || '', status: (e && e.status) || 0 };
        return [];
      })
    );
  }

  const groups = await Promise.all(tasks);
  let list = [].concat.apply([], groups);

  // 同歌名+歌手去重，可播的优先
  const seen = new Map();
  for (const s of list) {
    const key = (s.name || '').replace(/\s/g, '').slice(0, 20) + '|' +
                (s.singer || '').replace(/\s/g, '').slice(0, 10);
    const prev = seen.get(key);
    if (!prev || (!prev.playable && s.playable)) seen.set(key, s);
  }
  list = Array.from(seen.values());

  // 搜索返回的付费标记不可靠（酷狗常把付费曲标成 pay_type=0），
  // 必须逐条实测：playable = true 已验证可播 / false 受限 / null 未验证
  list.forEach((x) => { x.guess = x.playable; x.playable = null; });

  const MAX = 15;
  const BATCH = 5;
  const todo = list.slice(0, MAX);
  for (let i = 0; i < todo.length; i += BATCH) {
    const chunk = todo.slice(i, i + BATCH);
    const flags = await Promise.all(chunk.map((x) => verifyOne(x, env)));
    chunk.forEach((x, j) => { x.playable = flags[j]; x.verified = true; });
  }

  // 排序：可播 → 未验证 → 受限
  const rank = (x) => (x.playable === true ? 0 : x.playable === null ? 1 : 2);
  list.sort((a, b) => rank(a) - rank(b));

  const out = {
    list,
    counts: {
      total: list.length,
      playable: list.filter((x) => x.playable === true).length,
      blocked: list.filter((x) => x.playable === false).length,
      unknown: list.filter((x) => x.playable === null).length,
      kugou: list.filter((x) => x.source === 'kugou').length,
      netease: list.filter((x) => x.source === 'netease').length,
    },
  };
  if (dbg && Object.keys(errs).length) out.errors = errs;
  if (dbg) {
    try {
      out.raw = await searchNetease(kw, 2, env, true);
    } catch (e) {
      out.rawError = (e && e.message) || String(e);
    }
  }
  return json(out);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, { headers: CORS });
    }

    if (path === '/api' || path.startsWith('/api/')) {
      const sub = path.slice(4) || '/';
      try {
        if (sub.startsWith('/admin')) return await handleAdmin(request, env, sub);

        const pub = await handlePublic(request, env, sub);
        if (pub) return pub;

        // ── 多源搜索：/api/search?kw=&source=all|kugou|netease ──
        if (sub === '/search') {
          const kw = (url.searchParams.get('kw') || '').trim();
          const n = Math.min(Number(url.searchParams.get('n')) || 20, 50);
          const src = url.searchParams.get('source') || 'all';
          if (!kw) return json({ error: 'kw required' }, 400);
          return await searchMulti(kw, n, src, url.searchParams, env);
        }

        // ── 播放地址：/api/song?source=netease&id=xxx ──
        if (sub === '/song' && url.searchParams.get('source') === 'netease') {
          const id = (url.searchParams.get('id') || '').trim();
          if (!id) return json({ error: 'id required' }, 400);
          const r = await resolveNetease(id, env);
          return json({
            source: 'netease',
            id,
            url: r.url,
            locked: !!r.locked,
            reason: r.reason || '',
          });
        }

        return await handleKugou(sub, url.searchParams, env);
      } catch (e) {
        return new Response(
          JSON.stringify({ error: 'upstream_error', message: String((e && e.message) || e) }),
          { status: 502, headers: { 'content-type': 'application/json; charset=utf-8', ...CORS } }
        );
      }
    }

    if (env.ASSETS) return env.ASSETS.fetch(request);

    return new Response(
      '<!doctype html><meta charset="utf-8"><body style="font-family:system-ui;padding:40px;' +
        'background:#0b0d14;color:#e9edf5;line-height:1.9">' +
        '<h2>接口已就绪，但没找到静态资源</h2>' +
        '<p>请在 wrangler.toml 里配置 <code>[assets] directory = "./public"</code> 后重新部署。</p>' +
        '<p>自检：<a style="color:#8a8bff" href="/api/ping">/api/ping</a></p></body>',
      { headers: { 'content-type': 'text/html; charset=utf-8' } }
    );
  },
};

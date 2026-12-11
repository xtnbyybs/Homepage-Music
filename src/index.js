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
import { handleAdmin, handlePublic } from './admin.js';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization',
};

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

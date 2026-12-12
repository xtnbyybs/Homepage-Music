/**
 * 网易云音乐源
 * 只做两件事：搜索、拿播放地址
 *
 * 能播的范围和酷狗一样受版权限制：
 *   fee=0  完全免费
 *   fee=8  免费（标准音质）
 *   fee=1  会员专享 → 拿不到地址
 *
 * 直链没有防盗链，浏览器可以直接播，支持 Range 拖动。
 */

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const BASE_COOKIE = 'appver=2.0.2; os=pc';

/** 从 env 或 KV 取后台配置的网易云 Cookie */
async function cookieOf(env) {
  let ck = env && env.NETEASE_COOKIE ? env.NETEASE_COOKIE : '';
  if (!ck && env && env.KV) {
    try { ck = (await env.KV.get('secret:neteaseCookie')) || ''; } catch (e) {}
  }
  return ck ? BASE_COOKIE + '; ' + ck : BASE_COOKIE;
}

function headFor(cookie) {
  return { 'user-agent': UA, referer: 'https://music.163.com/', cookie };
}

const j = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

/** 搜索 */
export async function searchNetease(kw, n = 20, env, wantRaw = false) {
  // cloudsearch/pc 比 /web 稳定，且带专辑封面（al.picUrl）
  const url =
    'https://music.163.com/api/cloudsearch/pc' +
    `?s=${encodeURIComponent(kw)}&type=1&limit=${n}&offset=0`;

  let r;
  try {
    r = await fetch(url, { headers: headFor(await cookieOf(env)), cf: { cacheTtl: 120 } });
  } catch (e) {
    const err = new Error('fetch_failed: ' + ((e && e.message) || e));
    err.stage = 'fetch';
    throw err;
  }
  if (!r.ok) {
    const body = await r.text().catch(() => '');
    const err = new Error('http_' + r.status + ' ' + body.slice(0, 120));
    err.stage = 'status';
    err.status = r.status;
    throw err;
  }

  let d;
  try {
    d = await r.json();
  } catch (e) {
    const text = await r.text().catch(() => '');
    const err = new Error('bad_json: ' + text.slice(0, 120));
    err.stage = 'json';
    throw err;
  }
  const songs = d?.result?.songs || [];

  if (wantRaw) {
    return {
      raw: JSON.stringify(d).slice(0, 400),
      keys: Object.keys(d || {}),
      code: d && d.code,
      list: songs.map((s) => ({ id: s.id, name: s.name, fee: s.fee })),
    };
  }

  return songs.map((s) => {
    const fee = s.fee ?? 0;
    const ar = s.ar || s.artists || [];
    const al = s.al || s.album || {};
    const cover = (al.picUrl || ar[0]?.img1v1Url || '').replace(/^http:/, 'https:');
    return {
      source: 'netease',
      id: String(s.id),
      name: s.name || '',
      singer: ar.map((a) => a.name).filter(Boolean).join('、'),
      album: al.name || '',
      dur: s.dt || s.duration || 0,
      // fee 1 = 会员专享；0 和 8 通常是免费
      playable: fee !== 1,
      fee,
      cover,
    };
  });
}

/** 拿播放地址：探测 outer/url 跳到真实 CDN 还是 404 */
export async function resolveNetease(id, env) {
  const url = `https://music.163.com/song/media/outer/url?id=${encodeURIComponent(id)}.mp3`;

  const r = await fetch(url, {
    headers: headFor(await cookieOf(env)),
    redirect: 'manual',
    cf: { cacheTtl: 0 },
  });

  // 302/301 → 看 Location 是不是 404
  const loc = r.headers.get('location') || '';

  if (!loc) {
    // 有些情况下直接 200 返回音频流（少见）
    if (r.ok) return { url, locked: false, direct: true };
    return { url: '', locked: true, reason: 'no_location' };
  }

  if (/\/404/.test(loc) || /error/.test(loc)) {
    return { url: '', locked: true, reason: 'copyright' };
  }

  return { url: loc.replace(/^http:/, 'https:'), locked: false };
}

export { j as jsonResponse };

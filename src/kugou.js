/**
 * 酷狗接口代理（路由前缀 /api 已剥离）
 */
const UA_MOBILE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 ' +
  '(KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1';
const UA_PC =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,OPTIONS',
  'access-control-allow-headers': '*',
  'access-control-max-age': '86400',
};

const jk = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...CORS },
  });

/** 带 Cookie 转发；个别接口 https 证书异常时自动退回 http */
async function kget(url, { ua = UA_MOBILE, referer = 'https://m.kugou.com/', cookie = '' } = {}) {
  const headers = { 'user-agent': ua, referer };
  if (cookie) headers.cookie = cookie;
  let res = await fetch(url, { headers, cf: { cacheTtl: 60 } });
  if (!res.ok && url.startsWith('https://')) {
    res = await fetch(url.replace('https://', 'http://'), { headers, cf: { cacheTtl: 60 } });
  }
  if (!res.ok) throw new Error('upstream ' + res.status);
  return res.json();
}

const fixImg = (u) => (!u ? '' : u.replace('{size}', '240').replace(/^http:\/\//, 'https://'));

/** 酷狗接口逻辑，path 已剥掉 /api 前缀 */
export async function handleKugou(path, q, env) {
  // Cookie 优先取 Worker 环境变量，其次取后台存进 KV 的
  let cookie = env.KUGOU_COOKIE || '';
  if (!cookie && env.KV) {
    try { cookie = (await env.KV.get('secret:kugouCookie')) || ''; } catch (e) {}
  }

  if (path === '/ping') {
    return jk({
      ok: true,
      cookie: cookie ? 'set' : 'empty',
      routes: ['/api/search', '/api/song', '/api/lyric', '/api/special', '/api/me'],
    });
  }

  /* 搜索 */
  if (path === '/search') {
    const kw = (q.get('kw') || '').trim();
    const n = Math.min(Number(q.get('n')) || 20, 50);
    if (!kw) return jk({ error: 'kw required' }, 400);

    const d = await kget(
      `https://songsearch.kugou.com/song_search_v2?keyword=${encodeURIComponent(kw)}` +
        `&page=1&pagesize=${n}&userid=0&platform=WebFilter&filter=2&iscorrection=1&privilege_filter=0`,
      { ua: UA_PC, referer: 'https://www.kugou.com/' }
    );
    return jk({
      list: (d?.data?.lists || []).map((i) => ({
        hash: i.FileHash,
        name: i.SongName,
        singer: i.SingerName,
        album: i.AlbumName,
        dur: (i.Duration || 0) * 1000,
        pay: i.PayType ?? 0,
      })),
    });
  }

  /* 播放地址 */
  if (path === '/song') {
    const hash = (q.get('hash') || '').trim();
    if (!hash) return jk({ error: 'hash required' }, 400);

    const d = await kget(
      `https://m.kugou.com/app/i/getSongInfo.php?cmd=playInfo&hash=${encodeURIComponent(hash)}`,
      { cookie }
    );
    const playUrl = d?.url || '';
    return jk({
      hash,
      name: d?.songName || '',
      singer: d?.author_name || '',
      album: d?.album_name || '',
      cover: fixImg(d?.imgUrl || ''),
      url: playUrl,
      dur: (d?.timeLength || 0) * 1000,
      kbps: d?.bitRate || 0,
      locked: !playUrl,
      errcode: d?.errcode ?? null,
    });
  }

  /* 歌词 */
  if (path === '/lyric') {
    const hash = (q.get('hash') || '').trim();
    const dur = Number(q.get('dur')) || 0;
    if (!hash) return jk({ error: 'hash required' }, 400);

    const c = await kget(
      `https://krcs.kugou.com/search?ver=1&man=yes&client=mobi&keyword=&duration=${dur}&hash=${encodeURIComponent(hash)}`,
      { cookie }
    );
    const cand = (c?.candidates || [])[0];
    if (!cand) return jk({ lrc: '' });

    const l = await kget(
      `https://lyrics.kugou.com/download?ver=1&client=pc&id=${cand.id}` +
        `&accesskey=${encodeURIComponent(cand.accesskey)}&fmt=lrc&charset=utf8`,
      { cookie }
    );
    let lrc = '';
    try {
      // base64 -> utf-8（不用 escape，Workers 里更稳）
      const bin = atob(l?.content || '');
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      lrc = new TextDecoder('utf-8').decode(bytes);
    } catch (e) {}
    return jk({ lrc, id: cand.id });
  }

  /* 公开歌单 */
  if (path === '/special') {
    const id = (q.get('id') || '').trim();
    if (!id) return jk({ error: 'id required' }, 400);

    const s = await kget(
      `http://mobilecdn.kugou.com/api/v3/special/song?format=json&specialid=${id}` +
        `&page=${Number(q.get('page')) || 1}&pagesize=100&version=8000`
    );
    return jk({
      list: (s?.data?.info || []).map((i) => {
        const [singer, name] = String(i.filename || '').split(' - ');
        return {
          hash: i.hash,
          name: name || i.songname || i.filename,
          singer: singer || '',
          album: i.remark || '',
          dur: i.timelen || 0,
          pay: i.pay_type ?? 0,
        };
      }),
      total: s?.data?.total ?? 0,
    });
  }

  /* 账号收藏 */
  if (path === '/me') {
    if (!cookie) return jk({ error: 'no_cookie', hint: '在 Worker 变量里配置 KUGOU_COOKIE' }, 401);

    const tries = [
      'https://mobiles.kugou.com/api/v5/user/collect?page=1&pagesize=100&type=0&plat=2&version=8000',
      'https://mobiles.kugou.com/api/v5/user/playlist?page=1&pagesize=100&plat=2&version=8000',
    ];
    for (const u of tries) {
      try {
        const d = await kget(u, { cookie });
        const arr = d?.data?.info || d?.data?.list || d?.data || [];
        if (Array.isArray(arr) && arr.length) {
          return jk({
            list: arr.map((i) => ({
              hash: i.hash || i.FileHash,
              name: i.filename || i.songname || i.name,
              singer: i.singername || i.author_name || '',
              dur: i.timelen || 0,
              pay: i.pay_type ?? 0,
            })),
          });
        }
      } catch (e) {}
    }
    return jk(
      {
        error: 'collect_failed',
        hint:
          '账号收藏接口需要有效登录 Cookie（含 KuGoo token）。仍失败就改用公开歌单：' +
          'App 里把收藏分享成歌单，用 /api/special?id=歌单ID 读取。',
      },
      502
    );
  }

  return jk({ error: 'not_found', path }, 404);
}


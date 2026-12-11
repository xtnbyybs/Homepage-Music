/* ══════════════════════════════════════════════════════════════
   酷狗「我的收藏」导出器
   --------------------------------------------------------------
   用法：
   1. 电脑浏览器打开 https://www.kugou.com 并登录
   2. F12 → Console（控制台）
   3. 把本文件全部内容粘贴进去，回车
   4. 按提示点开「我的音乐 → 我喜欢的音乐」，脚本会自己抓住请求
   5. 自动下载 kugou-collect.json，改名 playlist.json 丢到站点目录即可

   原理：请求必须在 kugou.com 同源页面里发，才能带上你的登录 Cookie。
         脚本同时挂载 fetch / XHR 钩子 + 候选接口直连，两条路哪条通走哪条。
   注意：Cookie 不会离开你的浏览器，也不会上传任何地方。
   ══════════════════════════════════════════════════════════════ */
(async () => {
  const CANDIDATES = [
    '/yy/index.php?r=user/playlist&page=1&pagesize=300',
    '/yy/index.php?r=collect/list&page=1&pagesize=300',
    '/yy/index.php?r=user/collect&page=1&pagesize=300',
    '/yy/index.php?r=user/like&page=1&pagesize=300',
    '//mobiles.kugou.com/api/v5/user/collect?page=1&pagesize=300&plat=2&version=8000',
    '//mobiles.kugou.com/api/v5/user/playlist?page=1&pagesize=300&plat=2&version=8000',
  ];

  const log = (...a) => console.log('%c[收藏导出]', 'color:#45d8e0;font-weight:700', ...a);

  /* ── 1. 从任意 JSON 里把歌曲数组挖出来 ── */
  function dig(json) {
    let found = null;
    const isSong = (x) =>
      x && typeof x === 'object' &&
      (x.hash || x.Hash || x.filehash || x.FileHash || x.HQFileHash) &&
      (x.filename || x.songname || x.SongName || x.name);
    const walk = (o, d) => {
      if (found || !o || typeof o !== 'object' || d > 8) return;
      if (Array.isArray(o)) {
        const hits = o.filter(isSong);
        if (hits.length >= 2) { found = hits; return; }
        o.forEach((x) => walk(x, d + 1));
        return;
      }
      Object.keys(o).forEach((k) => walk(o[k], d + 1));
    };
    walk(json, 0);
    return found;
  }

  /* ── 2. 统一字段 ── */
  function norm(list) {
    const seen = new Set();
    return list.map((s) => {
      let singer = s.singer || s.singername || s.author_name || s.SingerName || '';
      let name = s.filename || s.songname || s.SongName || s.name || '';
      if (!singer && name.includes(' - ')) {
        const p = name.split(' - ');
        singer = p[0];
        name = p.slice(1).join(' - ');
      }
      return {
        hash: s.hash || s.Hash || s.filehash || s.FileHash || s.HQFileHash,
        name: String(name).trim(),
        singer: String(singer).trim(),
        album: s.album_name || s.AlbumName || s.remark || '',
        dur: s.timelen || s.timeLength || s.Duration || 0,
      };
    }).filter((s) => {
      if (!s.hash || seen.has(s.hash)) return false;
      seen.add(s.hash);
      return true;
    });
  }

  /* ── 3. 下载 ── */
  function save(songs, from) {
    const out = { source: from, exported_at: new Date().toISOString(), songs };
    const blob = new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'kugou-collect.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    log(`完成：${songs.length} 首，已下载 kugou-collect.json`, '来自', from);
    console.log('前 5 首：', songs.slice(0, 5));
    console.log('%c下一步：把文件改名 playlist.json 放到站点根目录；' +
      '想播会员歌，就把 hash 列表交给 Worker（见 MUSIC.md）', 'color:#8a8bff');
  }

  /* ── 4. 挂钩子：页面自己发的请求也截下来 ── */
  const bag = [];
  const tryAll = (text, url) => {
    try {
      const j = typeof text === 'string' ? JSON.parse(text) : text;
      const list = dig(j);
      if (list && list.length) { bag.push({ url, songs: norm(list) }); return true; }
    } catch (e) {}
    return false;
  };

  const rawFetch = window.fetch;
  window.fetch = async function (...args) {
    const r = await rawFetch.apply(this, args);
    try {
      const url = (r.url || String(args[0])).toString();
      if (/kugou/.test(url)) {
        const clone = r.clone();
        clone.text().then((t) => tryAll(t, url)).catch(() => {});
      }
    } catch (e) {}
    return r;
  };

  const rawOpen = XMLHttpRequest.prototype.open;
  const rawSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (m, u, ...rest) {
    this.__u = u;
    return rawOpen.call(this, m, u, ...rest);
  };
  XMLHttpRequest.prototype.send = function (...args) {
    this.addEventListener('load', () => {
      try {
        if (/kugou/.test(String(this.__u))) tryAll(this.responseText, String(this.__u));
      } catch (e) {}
    });
    return rawSend.apply(this, args);
  };

  /* ── 5. 先直接试候选接口 ── */
  log('① 正在尝试直连接口…');
  for (const c of CANDIDATES) {
    try {
      const r = await rawFetch(c, { credentials: 'include' });
      const t = await r.text();
      if (t && !/Access Deny|404 Not Found/.test(t.slice(0, 200))) {
        if (tryAll(t, c)) { log('直连成功：', c); break; }
      }
    } catch (e) {}
  }
  if (bag.length) return save(bag[0].songs, bag[0].url);

  /* ── 6. 嗅探模式 ── */
  log('② 直连没拿到，进入嗅探模式（25 秒）');
  log('%c现在请点开左侧「我的音乐 → 我喜欢的音乐」，或点任意一个收藏歌单',
    'color:#ff7ab6;font-weight:700');
  log('脚本会自动抓住页面请求，抓到就收工。');

  const t0 = Date.now();
  await new Promise((resolve) => {
    const timer = setInterval(() => {
      if (bag.length) { clearInterval(timer); resolve(); }
      else if (Date.now() - t0 > 25000) { clearInterval(timer); resolve(); }
    }, 400);
  });

  if (bag.length) return save(bag[0].songs, bag[0].url);

  log('没抓到。三个排查方向：');
  log('1) 确认已登录（右上角有头像）');
  log('2) F12 → Network → 过滤 collect，点开「我喜欢的音乐」，看有没有请求发出');
  log('3) 实在不行就用公开歌单法：把收藏转成歌单分享，用 /special 读（MUSIC.md 第四节）');
})();

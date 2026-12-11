/* ═══════════════════════════════════════════════════════════
   vue-mini-player 适配层
   - 原包只认 { id, name, src, img }，这里把我们的歌单转过去
   - src 支持「直链」或「hash + 代理接口」按需解析
   - 顺带修掉原包的三个坑（见文件末尾注释）
   ═══════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var core = null;
  var opts = { apiBase: '', volume: 0.8, resolve: null };
  var seq = 0;
  var hashOf = {};      // id -> hash
  var pending = {};     // id -> Promise

  function api(p) { return opts.apiBase.replace(/\/+$/, '') + p; }

  /* 取播放地址：有直链用直链，否则问代理 */
  function ensureUrl(id) {
    var song = core.SongIdMap[id];
    if (!song) return Promise.resolve();
    if (song.src) return Promise.resolve();
    if (pending[id]) return pending[id];

    var hash = hashOf[id] || song.hash;
    if (!hash) return Promise.resolve();

    if (opts.resolve) {                       // 交给外部解析（index.html 里复用已有逻辑）
      pending[id] = Promise.resolve(opts.resolve(hash)).then(function (res) {
        var url = typeof res === 'string' ? res : (res && res.url);
        if (!url) throw new Error('no url');
        song.src = url;
        if (res && res.cover) song.img = res.cover;
        if (res && res.dur) song.duration = res.dur;
      }).catch(function () {
        console.warn('[mini-player] 解析失败:', song.name, '(版权受限或代理不可用)');
        song.name = song.name.replace(/(\s*·\s*受限)?$/, ' · 受限');
        throw new Error('locked');
      });
      return pending[id];
    }

    if (!opts.apiBase) return Promise.resolve();

    pending[id] = fetch(api('/song?hash=' + encodeURIComponent(hash)))
      .then(function (r) { return r.json(); })
      .then(function (d) {
        if (!d.url) throw new Error('locked');
        song.src = d.url;
        if (d.cover) song.img = d.cover;   // 拿到真封面就替换掉占位
        if (d.dur) song.duration = d.dur;
      })
      .catch(function (e) {
        song.name = song.name.replace(/(\s*·\s*受限)?$/, ' · 受限');
        throw e;
      });
    return pending[id];
  }

  /* 没有封面时给一张渐变占位（原包会去要 ./src/assets/icon.jpg，404 后空白） */
  function fallbackCover(name) {
    var h = 0;
    for (var i = 0; i < (name || '').length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
    var svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120">' +
      '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">' +
      '<stop offset="0" stop-color="hsl(' + h + ',72%,62%)"/>' +
      '<stop offset="1" stop-color="hsl(' + ((h + 60) % 360) + ',70%,48%)"/>' +
      '</linearGradient></defs>' +
      '<rect width="120" height="120" fill="url(#g)"/>' +
      '<circle cx="60" cy="60" r="18" fill="rgba(255,255,255,.28)"/>' +
      '<circle cx="60" cy="60" r="5" fill="#fff"/>' +
      '</svg>';
    // 注意：原包模板是 `url(${img})`，没加引号，img 里出现裸 ) 会截断 CSS。
    // 所以这里用 base64，而不是 encodeURIComponent（后者不转义括号）。
    return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
  }

  /* 把队列灌进 mini-player */
  function attach(queue, o) {
    opts = Object.assign(opts, o || {});
    core = global._PlayerCore;
    if (!core) { console.error('[mini-player] 找不到 _PlayerCore，脚本顺序对吗？'); return null; }

    // 音量（原包默认 0.1）
    core.e.volume = typeof opts.volume === 'number' ? opts.volume : 0.8;

    var list = (queue || []).map(function (s) {
      var id = ++seq;
      if (s.hash) hashOf[id] = s.hash;
      return {
        id: id,
        name: s.name || '未知歌曲',
        src: s.url || '',
        img: s.cover || fallbackCover(s.name),
        hash: s.hash || ''
      };
    });
    core.AppendSongList(list);

    /* 覆盖 PlaySelectSong：先确保拿到地址再播 */
    var origPlay = core.PlaySelectSong.bind(core);
    core.PlaySelectSong = function (id) {
      return ensureUrl(id).then(function () {
        return origPlay(id);
      }).catch(function () {
        // 受限曲：1.2 秒后自动跳下一首，别卡死
        setTimeout(function () {
          if (opts.autoSkip !== false) core.NextSong();
        }, 1200);
      });
    };

    return core;
  }

  /* 同步播放状态给页面（可选） */
  function onState(cb) {
    if (!core) return;
    ['play', 'pause', 'ended', 'loadedmetadata'].forEach(function (ev) {
      core.e.addEventListener(ev, function () {
        var id = core.CurrentSongId;
        cb({ event: ev, id: id, song: core.SongIdMap[id], playing: core.IsPlaying });
      });
    });
  }

  global.MiniPlayer = { attach: attach, onState: onState, core: function () { return core; } };
})(window);

/* ─────────────────────────────────────────────────────────
   原包实测发现的三个坑（都在这里处理掉了）：
   1) 缺 petite-vue：bundle 里直接调 PetiteVue.reactive / createApp，
      必须先引入 petite-vue.iife.js，否则 ReferenceError 白屏。
   2) 音量写死 this.e.volume = .1，不调等于没声音。
   3) Play() 里是 e.play() 直接播放，没有 ready 等待；
      曲目 src 为空时会抛 Uncaught (in promise) DOMException。
      这里统一改成「先解析地址，再播放」。
   ───────────────────────────────────────────────────────── */

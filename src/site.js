/**
 * 站点配置的默认值 + 归一化
 * 后台保存时走 normalizeSite，避免脏字段把前端搞崩
 */

export const DEFAULT_SITE = {
  name: 'LOVE',
  greeting: 'Nice to meet you',
  eyebrow: '我是 LOVE',
  tagline: '一个喜欢写代码的设计师，但又不会写',
  bio: '平时喜欢捣鼓各种新技术，全靠 AI。',
  avatar: 'https://q1.qlogo.cn/g?b=qq&nk=2111803140&s=640',
  qq: '',
  colors: { accent: '#8a8bff', accent2: '#45d8e0', accent3: '#ff7ab6' },
  effects: {
    splash: false,       // 开屏动画（默认关，后台可开）
    clickFx: true,       // 点击迸发小光点
    tilt: true,          // 头像 3D 跟随鼠标
    particles: false,
    typewriter: false,
    spotlight: true,
  },
  // 播放器设置（后台「播放器」页签可改）
  player: {
    ui: 'panel',            // panel = 全屏播放器；mini = 悬浮迷你条；none = 不启用
    spectrum: false,
    defaultSpecial: '118804',
    autoplay: false,
  },
  // 以下三组只留一条示例，fork 的人自己加
  socials: [
    { kind: 'github', label: 'GitHub', url: 'https://github.com/yourname', primary: true },
  ],
  projects: [
    {
      title: '示例项目',
      desc: '一句话介绍这个项目，后台可以改。',
      url: '#',
      tags: ['标签'],
    },
  ],
  skills: [
    { emoji: '✨', text: '技能' },
  ],
  updatedAt: 0,
};

const str = (v, max, fallback = '') => {
  if (typeof v !== 'string') return fallback;
  const s = v.trim().slice(0, max);
  return s || fallback;
};

const arr = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

/** 支持的社交平台 */
export const SOCIAL_KINDS = [
  'github', 'twitter', 'bilibili', 'weibo', 'xiaohongshu', 'douyin',
  'telegram', 'qq', 'wechat', 'mail', 'netease', 'zhihu', 'link',
];

export function normalizeSite(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_SITE;
  const c = r.colors || {};
  const e = r.effects || {};
  const pl = r.player || {};

  return {
    name: str(r.name, 40, d.name),
    greeting: str(r.greeting, 40, d.greeting),
    eyebrow: str(r.eyebrow, 60, d.eyebrow),
    tagline: str(r.tagline, 120, d.tagline),
    bio: str(r.bio, 300, d.bio),
    avatar: str(r.avatar, 2048, d.avatar),
    qq: str(r.qq, 300, ''),
    colors: {
      accent: str(c.accent, 20, d.colors.accent),
      accent2: str(c.accent2, 20, d.colors.accent2),
      accent3: str(c.accent3, 20, d.colors.accent3),
    },
    effects: {
      splash: e.splash !== false,
      clickFx: e.clickFx !== false,
      tilt: e.tilt !== false,
      particles: !!e.particles,
      typewriter: !!e.typewriter,
      spotlight: e.spotlight !== false,
    },
    player: {
      ui: ['panel', 'mini', 'none'].indexOf(pl.ui) > -1 ? pl.ui : d.player.ui,
      spectrum: !!pl.spectrum,
      defaultSpecial: str(pl.defaultSpecial, 20, d.player.defaultSpecial).replace(/\D/g, '') || d.player.defaultSpecial,
      autoplay: !!pl.autoplay,
    },
    socials: arr(r.socials, 8).map((s) => ({
      kind: SOCIAL_KINDS.indexOf(s && s.kind) > -1 ? s.kind : 'link',
      label: str(s && s.label, 30, '链接'),
      url: str(s && s.url, 300, '#'),
      primary: !!(s && s.primary),
    })),
    projects: arr(r.projects, 12).map((p) => ({
      title: str(p && p.title, 60, '未命名'),
      desc: str(p && p.desc, 300, ''),
      url: str(p && p.url, 300, '#'),
      tags: arr(p && p.tags, 8).map((t) => str(t, 20)).filter(Boolean),
    })),
    skills: arr(r.skills, 20).map((s) => ({
      emoji: str(s && s.emoji, 8, '✨'),
      text: str(s && s.text, 20, '技能'),
    })),
    updatedAt: Date.now(),
  };
}

/** 歌单条目归一化（后台可能塞进来乱七八糟的东西） */
export function normalizeSongs(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const s of list.slice(0, 500)) {
    if (!s || typeof s !== 'object') continue;
    const hash = str(s.hash, 64, '');
    const id = str(s.id, 64, '');
    const url = str(s.url, 500, '');
    if (!hash && !url && !id) continue;
    const source = ['kugou', 'netease'].indexOf(s.source) > -1 ? s.source : (url ? '' : 'kugou');
    const key = (source || 'local') + ':' + (hash || id || url);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      source,
      id,
      hash,
      name: str(s.name, 120, '未知歌曲'),
      singer: str(s.singer, 80, ''),
      album: str(s.album, 120, ''),
      cover: str(s.cover, 500, ''),
      url,
      dur: Math.max(0, Math.min(Number(s.dur) || 0, 3 * 3600 * 1000)),
    });
  }
  return out;
}

<div align="center">

# 汤 · LOVE

个人主页 · 音乐播放器 · 后台管理

一个 Worker 同时托管页面和接口，同源、无跨域、不需要 Pages

[![部署](https://img.shields.io/badge/部署-Cloudflare%20Workers-f38020?logo=cloudflare)](docs/部署流程.md)
[![许可](https://img.shields.io/badge/许可-MIT-3da639)](LICENSE)
[![测试](https://img.shields.io/badge/测试-28%20项%20通过-3da639)](tools/test-worker.mjs)

[快速开始](#快速开始) · [功能](#功能) · [文档](#文档) · [贡献](CONTRIBUTING.md)

</div>

---

## 这是什么

一个可以直接用的个人主页：极光背景、深浅主题、手机适配，带一个能搜歌、能放歌、能滚歌词的播放器，还有一个能改文案、换头像、调配色的后台。

部署在 Cloudflare 免费额度内，不需要服务器和数据库。

## 功能

**主页**

- 极光光斑背景、深浅双主题、响应式布局
- 头像（可点换）、渐变标题环、社交按钮、项目卡片、技能标签
- **开屏动画**：光核旋转 + 进度条，加载完淡出
- **点击彩蛋**：点空白处迸发光点；头像跟随鼠标轻微 3D 倾斜
- 滚动进场动画，全部特效尊重 `prefers-reduced-motion`

**播放器**（后台可切）

- 全屏播放器：播放条 + 面板、滚动歌词（点词跳转）、分享卡、睡眠定时、锁屏/耳机线控
- 悬浮迷你条：可拖拽，轻量
- 可完全关闭，只当展示站

**音乐**

- 酷狗 + 网易云双源搜索，可播的排前面，会员曲标灰
- 歌单 ID 批量导入、排序、删除
- **本地音源兜底**：接口挂了或歌曲受限，按歌名自动匹配 `public/audio/` 里的同名文件
- 音频压缩脚本：15 首 152 MB → 29 MB
- 收藏导出工具：在 kugou.com 控制台跑，把收藏变成歌单

**后台** `/admin.html`

| 页签 | 能改 |
| --- | --- |
| 音乐 | 搜索加歌、批量导入、排序、删除、导入导出 JSON |
| 播放器 | 三选一、默认歌单、频谱、自动播放、两个音源 Cookie |
| 外观 | 头像、配色，六个特效开关（开屏/点击/倾斜/粒子/打字机/柔光） |
| 内容 | 名字、标题、简介、QQ 群、项目、技能、社交按钮 |

改完点保存，前台刷新即生效，**不用重新部署**。

**技术**

- 单 Worker + 静态资源绑定，同源
- KV 存配置与歌单
- 后台 HMAC token 鉴权；Cookie 存 KV 且只回掩码
- 28 项接口测试

> `wrangler.toml` 里的 KV id 是作者自己的。**fork 后必须换成你的**，
> 见 [部署流程](docs/部署流程.md) 第 2 步。

## 快速开始

```bash
git clone https://github.com/xtnbyybs/Homepage-Music.git
cd Homepage-Music
npm install
npx wrangler login
npx wrangler kv namespace create KV        # 把 id 填进 wrangler.toml
npx wrangler secret put ADMIN_PASSWORD
npx wrangler secret put ADMIN_SECRET
npx wrangler deploy
```

详细步骤（含纯浏览器操作，不用命令行）见 **[部署流程](docs/部署流程.md)**。

## 连 Git 自动部署

1. 建 KV，把 ID 填进 `wrangler.toml`
2. Workers 和 Pages → Create → **Workers** → Import a repository → 选本仓库
3. Build command `npm ci`，Deploy command `npx wrangler deploy`，Root 留空
4. Settings 加 `ADMIN_PASSWORD`、`ADMIN_SECRET`（类型 Secret）→ Redeploy

之后每次 push 自动上线。仓库里还有 `.github/workflows/deploy.yml`，想用 Actions 就加 token secret（**注意两者别同时开**）。

## 本地开发

```bash
cp .dev.vars.example .dev.vars    # 填上密码
npm run dev                       # http://localhost:8787
npm test                          # 28 项
```

## 目录

```
src/
  index.js     路由入口
  kugou.js     酷狗代理
  netease.js   网易云源
  admin.js     后台接口
  auth.js      密码校验 + token 签名
  store.js     KV 读写
  site.js      字段归一化
public/
  index.html   主页
  admin.html   后台
  audio/       本地音源（兜底）
  music/       可选悬浮播放器
tools/         压缩、导出、本地调试、测试
docs/          部署 / 音乐 / Git
```

`public/` 里的东西公开可下载，密钥和脚本别往里放。

## 文档

- [部署流程](docs/部署流程.md) — 9 篇，从注册到排错
- [音乐系统](docs/MUSIC.md) — 双音源、本地兜底、Cookie、压缩
- [Git 上传](docs/GIT.md) — 推送、连仓库、安全自查
- [更新日志](CHANGELOG.md) · [贡献](CONTRIBUTING.md) · [安全](SECURITY.md)

## 费用

Workers 每天 10 万请求、KV 每天 10 万读 / 1000 写、静态资源不限流量。个人站用不到 1%，全在免费额度内，不需要绑卡。

## 已知限制

- 会员/付费曲两个平台都拿不到地址，要靠 Cookie 或本地文件
- 酷狗直链有有效期，刷新重新解析
- iOS Safari 后台播放受系统限制
- Cookie 几周会过期，需要重取

## 许可

[MIT](LICENSE)

## 致谢

悬浮播放器来自 [QingXia-Ela/vue-mini-player](https://github.com/QingXia-Ela/vue-mini-player)，原包缺依赖和若干 bug，仓库里是修过的版本。

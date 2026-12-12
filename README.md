<div align="center">

# 汤 · LOVE

个人主页 · 音乐播放器 · 后台管理

部署到 Cloudflare Workers：一个 Worker 同时托管页面和接口，同源、无跨域、不用 Pages。

</div>

---

## 特性

- **主页**：极光背景、深浅主题、响应式布局，手机端适配
- **音乐**：酷狗搜索 / 歌单导入 / 滚动歌词 / 锁屏控制 / 睡眠定时 / 分享卡
- **后台**：`/admin.html`，改文案、换头像、调配色、开关特效、增删歌曲
- **存储**：Cloudflare KV，改动即时生效，不用重新部署
- **单 Worker**：页面 + 接口 + 后台全在一个 Worker 里，走 Static Assets，不需要 Pages
- **双音源**：酷狗 + 网易云聚合搜索，可播的排前面，不可播的标灰
- **本地音源兜底**：接口挂了、歌曲有版权限制时，自动切到 `public/audio/` 里的同款 mp3（带压缩脚本，152MB → 29MB）
- **零依赖**：不需要框架、不需要数据库、不需要服务器

## 部署

完整步骤见 **[docs/部署流程.md](docs/部署流程.md)**，这里是要点。

### 1. Fork 或导入本仓库

```bash
git clone https://github.com/你的用户名/tang-love.git
cd tang-love
```

### 2. 建 KV 并填 id

```bash
npm install
npx wrangler login
npx wrangler kv namespace create KV
```

把输出的 `id` 填进 `wrangler.toml` 的 `[[kv_namespaces]]`。

### 3. 设密码

```bash
npx wrangler secret put ADMIN_PASSWORD    # 后台登录密码，自己定
npx wrangler secret put ADMIN_SECRET      # 随机长串，给 token 签名
```

### 4. 部署

```bash
npx wrangler deploy
```

打开它给的 `https://tang-love.xxx.workers.dev`，进 `/admin.html` 登录后台。

## 连 Git 自动部署

推上去之后，让 Cloudflare 跟着仓库走（**只建一个 Worker，不用 Pages**）：

1. 先建 KV：**Workers & Pages** → **KV** 标签 → **Create namespace** → 名字 `tang-love`，
   把 ID 填进 `wrangler.toml`
2. **Workers & Pages** → **Create** → **Workers** 标签 → **Import a repository** → 选这个仓库
3. 构建配置：
   - Build command: `npm ci`
   - Deploy command: `npx wrangler deploy`
4. **Settings → Variables and Secrets** 加 `ADMIN_PASSWORD`、`ADMIN_SECRET`
5. **Settings → Bindings** 加 KV 绑定，变量名 `KV`，选你建的 namespace

之后每次 push 都会自动构建部署。

仓库里也带了 `.github/workflows/deploy.yml`，想用 GitHub Actions 的话在仓库
**Settings → Secrets** 加 `CLOUDFLARE_API_TOKEN` 和 `CLOUDFLARE_ACCOUNT_ID` 就会自动生效。

> Token 到 [API Tokens](https://dash.cloudflare.com/profile/api-tokens) 用
> **Edit Cloudflare Workers** 模板创建。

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
  music/       播放器（含可选的悬浮 mini 条）
tools/         本地调试与测试
docs/          部署、音乐、导出收藏
```

## 本地开发

```bash
cp .dev.vars.example .dev.vars    # 填上密码
npm run dev                       # http://localhost:8787
npm test                          # 18 项接口测试
```

## 后台能改什么

| 页签 | 内容 |
| --- | --- |
| 音乐 | 搜歌添加、歌单 ID 批量导入、排序、删除、导入导出 |
| 外观 | 头像、三色配色、粒子背景 / 打字机 / 光标柔光 |
| 内容 | 名字、标题、简介、项目卡片、技能、社交按钮 |

## 选择播放器

后台 `/admin.html` → **播放器** 页签直接选，改完保存即时生效：

- 全屏播放器（默认）：歌词 / 分享卡 / 睡眠定时 / 锁屏控制
- 悬浮迷你条：可拖拽，轻量
- 全部关闭：纯展示站

同一页还能填酷狗 / 网易云 Cookie（存 KV，前端看不到明文）。

## 费用

Workers 每天 10 万请求、KV 每天 10 万读 / 1000 写，个人站用不到 1%，都在免费额度内。

## 说明

- 音乐来自酷狗公开接口，付费曲需要 `KUGOU_COOKIE`（见 [docs/MUSIC.md](docs/MUSIC.md)）
- 也可以往 `public/playlist.json` 写自己的 mp3 直链，完全脱离接口

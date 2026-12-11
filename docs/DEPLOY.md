# 部署到 Cloudflare

目录结构（已经配好，不用改）：

```
deploy/
├── wrangler.toml       Workers 配置（name / main / assets / KV）
├── package.json        只为了装 wrangler
├── src/
│   ├── index.js        路由总入口
│   ├── kugou.js        酷狗接口代理
│   ├── admin.js        后台接口
│   ├── auth.js         密码校验 + token 签名
│   ├── store.js        KV 存储（配置/歌单/图片）
│   └── site.js         字段归一化
└── public/
    ├── index.html      前台
    ├── admin.html      后台（/admin.html）
    └── playlist.json   默认歌单（后台存过就优先用云端的）
```

页面和接口同源（`/api/*`），所以 `index.html` 里的 `apiBase: 'auto'` **不用改**，
部署完直接能搜歌、播歌、显示歌词。

---

## 方式 A：一条命令（推荐）

需要 Node.js 18+。

```bash
cd deploy
npm install                       # 只装 wrangler
npx wrangler login                # 浏览器点一下授权

# 1) 建一个 KV 用来存歌单和配置，把输出的 id 填进 wrangler.toml
npx wrangler kv namespace create KV

# 2) 设置后台密码（自己定，至少 8 位）
npx wrangler secret put ADMIN_PASSWORD

# 3) token 签名密钥（随便一串长随机，比如 openssl rand -hex 32 的结果）
npx wrangler secret put ADMIN_SECRET

# 4) 部署
npx wrangler deploy
```

回车后你会看到：

```
Uploaded tang-love (1.2 sec)
Deployed tang-love triggers
  https://tang-love.<你的子域>.workers.dev
```

打开这个地址就是完整站点，`https://<地址>/api/ping` 能看到 `{"ok":true}`。

### 想播会员歌，再加一步 Cookie

```bash
npx wrangler secret put KUGOU_COOKIE
# 粘贴：kg_mid=xxx; KuGoo=yyy
```

（`kg_mid` 和 `KuGoo` 从浏览器登录 kugou.com 后，F12 → Application → Cookies 里复制）

### 本地先预览

```bash
npx wrangler dev          # http://localhost:8787
```

---

## 后台能改什么

部署完打开 `https://你的地址/admin.html`，用你设置的 `ADMIN_PASSWORD` 登录。

| 页签 | 能做的事 |
| --- | --- |
| **音乐** | 搜酷狗加歌、贴歌单 ID 一次导入、上移下移排序、删单曲、清空、导入导出 JSON |
| **外观** | 换头像（自动压到 512px 存 KV）、三处配色、粒子背景 / 标题打字机 / 光标柔光 |
| **内容** | 名字、小标题、大标题、简介、QQ 群链接、项目卡片增删改、技能标签、社交按钮 |

保存后**前台刷新即生效**，不用重新部署。
文案会缓存在浏览器 localStorage 里，所以第二次打开不会闪。

### 安全说明

- 密码只存在 Worker Secret 里，不会出现在任何前端代码
- 登录后发的 token 是 HMAC-SHA256 签名，有效期 7 天，改不了密码也伪造不了
- 所有写接口都要 token；KV 里的图片走 `/api/asset/<hash>`，只读
- 建议：密码别用纯数字；`ADMIN_SECRET` 换成长随机串；后台路径可以改成你自己的（改文件名 + 在 `wrangler.toml` 加一条规则）

### 数据存在哪

两个 KV key + 若干图片：

```
site:config     站点配置（文案/配色/特效/社交/项目/技能）
site:songs      歌单数组
asset:<hash>    头像等图片（≤600KB，按内容哈希命名，重复上传不占额度）
```

免费额度：KV 每天 10 万次读、1000 次写，个人站完全够用。

---

## 方式 B：不装命令行，拖拽上传

拆成两个 Cloudflare 产品，各点几下：

### 1) 页面 → Cloudflare Pages

1. 把 `deploy/public/` 整个目录压成 zip
2. 打开 <https://dash.cloudflare.com> → **Workers & Pages** → **Create** → **Pages** → **Upload assets**
3. 起个名字（比如 `tang-love`），把 zip 拖进去 → Deploy
4. 得到 `https://tang-love.pages.dev`

### 2) 接口 → Workers

1. **Create** → **Worker** → 起名 `tang-love-api` → Deploy
2. **Edit code**，把 `src/index.js` 整个粘进去（覆盖默认代码）→ Deploy
3. 得到 `https://tang-love-api.<子域>.workers.dev`
4. 打开 `https://tang-love-api.<子域>.workers.dev/api/ping` 确认返回 `{"ok":true}`

### 3) 把两者接起来

改页面里的 `apiBase`（在 Pages 项目里重新上传 index.html）：

```js
// index.html 第 1382 行
apiBase: 'https://tang-love-api.<你的子域>.workers.dev',
```

Worker 已经带了 `Access-Control-Allow-Origin: *`，跨域没问题。

---

## 方式 C：连 GitHub 自动部署

适合想改完 push 一下就自动上线：

1. 把 `deploy/` 目录推到 GitHub 仓库
2. Cloudflare Dashboard → **Workers & Pages** → **Create** → **Import a repository**
3. 选仓库，Build command 留空，Deploy command 填 `npx wrangler deploy`
4. 之后每次 push 自动发布

---

## 绑定自己的域名

Worker 部署后在 Dashboard → 你的 Worker → **Settings → Domains & Routes → Add custom domain**，
填 `915161.xyz` 或 `www.915161.xyz`，按提示改 DNS 即可（域名已经托管在 Cloudflare 的话一条 CNAME 都不用手动加）。

---

## 验证清单

| 检查 | 期望 |
| --- | --- |
| `https://地址/` | 页面正常，播放条出现 |
| `https://地址/api/ping` | `{"ok":true,"cookie":"empty"}` |
| `https://地址/api/special?id=118804` | 返回一堆歌 |
| 页面上点「音乐」 | 面板打开，列表有歌 |
| 点某首歌 | 有声音（免费曲），标题和声音对得上 |

---

## 常见问题

**页面 404 / 只有接口没有页面**
`wrangler.toml` 里的 `[assets] directory = "./public"` 没生效，确认 `public/` 和 `src/` 同级。

**接口 502**
酷狗那边超时或改版。先访问 `/api/ping`，再用 `/api/song?hash=任意hash` 单测。
Cloudflare 免费版有请求数限制，正常个人站够用。

**所有歌都提示「受限」**
免费版权曲目本来就少，全曲库要 `KUGOU_COOKIE`。或者用 `playlist.json` 放自己的 mp3。

**改了 index.html 但线上没变**
重新 `npx wrangler deploy`；如果套了自定义域名，等 1 分钟 CDN 失效。

**本地 `file://` 打开读不到歌单**
浏览器不允许，用 `npx wrangler dev` 或 `python3 -m http.server`。

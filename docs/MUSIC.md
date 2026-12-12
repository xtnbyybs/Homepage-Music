# 音乐模块使用说明

播放器已经换成自己写的，第三方 iframe（myhkw / netease-mini-player）已经拿掉。
现在音乐有两种来源：**走代理读酷狗** 或 **本地直链**。

---

## 一、先说清楚：为什么不能「网页直接调酷狗账号」

三件事拦在前面，跟代码写得好不好无关：

| 障碍 | 说明 |
| --- | --- |
| **跨域（CORS）** | 酷狗所有接口都不给 `Access-Control-Allow-Origin`，浏览器里 `fetch` 直接失败 |
| **签名 / 风控** | `wwwapi.kugou.com/play/songinfo` 需要 `signature` + `kg_mid`，参数一错就回 `err_code 30020` |
| **Cookie 不能放前端** | 想播你账号里的会员歌，必须带你的登录 Cookie；写进 HTML 等于公开送人 |

所以正确姿势是：**浏览器 → 你自己的代理 → 酷狗**。Cookie 只存在代理那边。
下面的 Worker 就是这个代理，正文 200 行，不用服务器。

---

## 二、路线 A：部署代理（推荐，能搜歌 + 播你的收藏）

1. 打开 <https://dash.cloudflare.com> → **Workers & Pages** → **Create** → **Workers** 标签 → **Create Worker**
2. 把 `music/worker.js` 全部内容粘进去 → **Deploy**
3. 记下地址，例如 `https://kugou.xxxx.workers.dev`
4. （想播会员歌才需要）**Settings → Variables and Secrets** 加一个变量：

   ```
   KUGOU_COOKIE = kg_mid=xxxx; KuGoo=yyyy; ...
   ```

   **怎么拿 Cookie**：电脑浏览器登录 `kugou.com` → F12 → Application/存储 → Cookies → `https://www.kugou.com`
   → 复制 `kg_mid` 和 `KuGoo` 两行，按 `名字=值; 名字=值` 拼起来。
   Cookie 会过期，失效了重新拿一次。
5. 打开 `index.html`，找到这一行（约第 1360 行）：

   ```js
   var MUSIC_CONFIG = {
     apiBase: '',     // ← 把 Worker 地址填这里
   ```

   填成 `apiBase: 'https://kugou.xxxx.workers.dev',`，刷新即可。

### 验证代理是否活着

浏览器直接打开 `https://你的地址/ping`，返回 `{"ok":true,"cookie":"set"}` 就对。

---

## 三、路线 B：不部署代理，用本地歌单

`playlist.json` 里手写直链，页面直接播（音频不受跨域限制）：

```json
{
  "songs": [
    { "name": "歌名", "singer": "歌手", "url": "https://example.com/a.mp3" },
    { "name": "另一首", "singer": "某人", "url": "./audio/b.mp3" }
  ]
}
```

把 mp3 丢进同目录的 `audio/` 文件夹也行。
**注意**：`file://` 直接双击打开时浏览器禁止读 json，需要起个本地服务（见文末）。

---

## 四、把「我的收藏」变成能读的歌单

账号收藏接口（`/me`）需要有效 Cookie，且酷狗经常改，成功不保证。
**更稳的办法是把收藏转成公开歌单**，不需要登录态：

1. 酷狗 App → 我的 → 我喜欢的音乐 → 全选 → 收藏到 → 新建歌单
2. 打开这个歌单 → 分享 → 复制链接，链接里那串数字就是歌单 ID
   （形如 `https://www.kugou.com/yy/special/single/118804.html` → ID = `118804`）
3. 在 `MUSIC_CONFIG` 里把 `defaultSpecial: '118804'` 换成你的 ID

页面加载顺序：`playlist.json` → `/me`（账号收藏）→ `/special`（默认歌单），前一个没数据才走下一个。

---

## 四之二、直接读取「我的收藏」（不用转歌单）

`export-collect.js` 是给这件事写的工具。**它必须在 kugou.com 页面里运行**，
因为收藏接口只认同源请求带来的登录 Cookie —— 换个域名、换个服务器都拿不到。

```
1. 电脑浏览器打开 https://www.kugou.com 并登录
2. F12 → Console
3. 粘贴 music/export-collect.js 全部内容，回车
4. 按提示点开「我的音乐 → 我喜欢的音乐」
5. 自动下载 kugou-collect.json（前 5 首会打印在控制台核对）
6. 改名 playlist.json，放到站点根目录
```

脚本做了三件事：
- 先直连 6 个候选接口（网页版 / 移动端各一组）
- 同时挂载 `fetch` / `XMLHttpRequest` 钩子 —— 你点开收藏页时，页面自己发的请求会被截获并解析
- 从任意 JSON 里递归挖出「带 hash 的歌曲数组」，自动去重、统一字段

所以**接口路径改了也不影响**，它靠响应体结构而不是固定 URL。
Cookie 只在你浏览器里用，脚本不外发任何数据。

导出后能播什么：**免费曲直接播**；会员曲仍要 Worker 带 Cookie 解析地址
（脚本只负责拿列表，不走你账号去解析音频）。

### 电脑上装了酷狗客户端的话，还有更硬的一条

收藏存在本地 SQLite 里，离线可读，不涉及接口：

```
Windows: %APPDATA%\KuGou\User\<你的账号>\   （找 collect / playlist 相关 .db）
macOS:   ~/Library/Containers/com.kugou.../Data/Library/Application Support/KuGou/
```

用 `sqlite3 xxx.db ".tables"` 看表，歌曲表里一般有 `FileName / Singer / FileHash`。
这条路要求你会命令行，但完全不依赖酷狗接口，接口怎么改都不影响。

---

## 五、这次加的高阶玩法

| 功能 | 怎么用 |
| --- | --- |
| 底部常驻播放条 | 滚动到哪都能控制，封面有跳动的均衡器动画 |
| 全屏「正在播放」 | 点封面/歌名展开，桌面端是居中卡片 |
| 滚动歌词 | 自动居中高亮、上下渐隐，**点歌词跳转** |
| 锁屏 / 通知栏 / 耳机线控 | 用的是 Media Session API，手机锁屏能直接切歌、拖进度 |
| 快捷键 | `空格` 播放暂停 · `←/→` ±5 秒 · `↑/↓` 音量 · `M` 切模式 · `L` 开歌单 · `Esc` 收起 |
| 睡眠定时 | 右下角时钟图标，15/30/60 分钟循环切换 |
| 分享卡 | 一键生成 1080×1440 的「正在听」图片并下载 |
| 三种播放模式 | 列表循环 / 随机 / 单曲循环，会记住选择 |
| 记忆续播 | 记住上次听到的歌、音量、模式 |
| 自动跳过受限曲 | 连续 6 首拿不到地址会停下来提示，不会死循环 |
| 搜索加歌 | 面板「歌单」页顶部搜索，点结果直接插进队列播放 |

代码里还留了个控制台入口，F12 里可以直接玩：

```js
__ml.audio.currentTime = 60   // 跳到 1:00
__ml.play(3, {auto:true})     // 播队列第 4 首
__ml.queue()                  // 看当前队列
```

---

## 六、已知限制（说在前面）

- **会员 / 版权曲**：没有 Cookie 就一定拿不到地址，这是酷狗的限制，不是代码问题。
  默认歌单挑了免费曲多的公开歌单（古风纯音 `118804`），开箱就能听。
- **音频地址有时效**：`sharefs.kugou.com` 的直链几小时后会失效，所以只能实时解析、不能存。
- **真频谱**：想让光斑跟着鼓点跳，需要音频可跨域（`crossOrigin` + ACAO），
  酷狗 CDN 不给，所以现在用的是封面辉光的呼吸动画。
- **Cookie 会过期**：一般几周，失效后重新取一次。

---

## 七、本地调试

```bash
python3 music/devproxy.py          # 模拟 worker，监听 127.0.0.1:8099
python3 -m http.server 8098        # 页面（因为要读 json，不能 file:// 打开）
```

然后访问 `http://127.0.0.1:8098`，把 `apiBase` 设为 `http://127.0.0.1:8099` 即可真机联调。

---

## 八、两套播放器（`MUSIC_CONFIG.ui`）

| 值 | 效果 |
| --- | --- |
| `'panel'`（默认） | 自研播放器：底部播放条 + 全屏面板，带歌词 / 分享卡 / 睡眠定时 / 锁屏控制 |
| `'mini'` | 你上传的 vue-mini-player：右下角可拖拽悬浮条，切歌列表、拖拽吸附 |

切换只改一行：

```js
ui: 'mini',
```

`mini` 模式依赖 `music/mini-player/` 整个目录（已补齐原包缺失的 petite-vue 依赖、
修掉音量写死 0.1、src 空播放报错等问题），细节见 `music/mini-player/README.md`。

`mini` 模式下顶栏「音乐」按钮变成 播放/暂停，我的全屏播放器会自动隐藏。

---

## 九、本地音源兜底（接口挂了也能放）

接口不通、歌曲有版权限制、或者你压根不想依赖酷狗 —— 全部走本地音频。

### 原理

前端按顺序找地址：

```
点一首歌
  ├─ 有 url（本地歌单里直接给）           → 直接播
  ├─ 问 /api/song?hash=xxx
  │    ├─ 返回 url                        → 播接口的
  │    └─ 没返回 / 报错                    → 按歌名去 playlist.json 找同名本地文件
  └─ 接口 500 / 超时                       → 同上，找本地
```

匹配规则：忽略括号里的版本说明、空格、标点，再做互相包含判断。
所以接口里的「起风了」能命中本地的「起风了 (Live)」。

兜底命中时，播放条副标题会显示 **「歌手 · 本地音源」**。

### 目录怎么放

```
public/
├── audio/                     ← mp3 放这里
│   ├── 01-xin-zhi-huo.mp3
│   └── ...
└── playlist.json              ← 本地歌单（自动生成）
```

`playlist.json` 长这样：

```json
{
  "songs": [
    { "name": "起风了", "singer": "", "url": "/audio/04-qifengle.mp3", "dur": 325000 },
    { "name": "春泥", "singer": "余超颖", "url": "/audio/11-chun-ni.mp3", "dur": 240000 }
  ]
}
```

有 `url` 就不带 `hash`，这样播放器不会去问接口，直接用本地文件。

### 体积怎么控

原始 mp3 常常一首 10MB（320kbps + 内嵌封面）。压缩到能放进仓库和 Cloudflare：

```bash
pip install pypinyin imageio-ffmpeg
python3 tools/compress-audio.py <源目录> public/audio --bitrate 64
```

脚本干三件事：

1. **去掉内嵌封面**（很多文件一半体积是封面图）
2. **重编码到 64kbps**（4 分钟约 1.4MB）
3. **文件名转拼音**（避免 URL 里的中文问题），原名写进 `playlist.json`

实测：15 首 152MB → 29MB，压到 19%。

不同码率的取舍：

| 码率 | 4 分钟体积 | 15 首总计 | 听感 |
| --- | --- | --- | --- |
| 96k | 2.1MB | 43MB | 接近原版 |
| 64k（默认） | 1.4MB | 29MB | 背景音乐够用 |
| 48k | 1.05MB | 21MB | 能听出压缩感 |
| 48k 单声道 | 0.7MB | 15MB | 手机外放可以 |

### 体积上限参考

| 位置 | 限制 |
| --- | --- |
| GitHub 单文件 | 100 MB（超过要 LFS） |
| GitHub 仓库建议 | < 1 GB |
| Cloudflare 单个静态文件 | 25 MB |
| Cloudflare 静态文件总数 | 20,000 |
| 免费部署次数 | 每天 100 次 |

29MB 的音频放在静态资源里完全没问题。

---

## 十、双音源（酷狗 + 网易云）

单个平台的可播率有限，两份叠加明显好一些。

### 搜索时选源

后台「音乐」页签的搜索框右侧有下拉框：

```
全部源（默认）   ← 两边一起搜，可播的排前面
酷狗
网易云
```

也可以直接用接口：

```bash
/api/search?kw=起风了&source=all      # 默认
/api/search?kw=起风了&source=netease
/api/search?kw=起风了&source=kugou
```

返回里每条带两个关键字段：

| 字段 | 含义 |
| --- | --- |
| `source` | `kugou` 或 `netease` |
| `playable` | `true` 表示当前能拿到地址 |

`false` 的条目在界面上是半透明的，加了也能存，只是播放时会自动跳过。

### 播放

```
/api/song?hash=XXXX                    # 酷狗
/api/song?source=netease&id=XXXX       # 网易云
```

网易云的播放地址来自 `song/media/outer/url`，直链无防盗链、支持 Range 拖动。

### 两家的收费规则对照

| 平台 | 免费标记 | 付费标记 |
| --- | --- | --- |
| 酷狗 | `pay_type = 0` | `2` / `3` |
| 网易云 | `fee = 0` / `8` | `1`（会员专享） |

`fee=8` 是标准音质的免费曲，能播；`fee=1` 一定拿不到。所以搜索时按这两个字段预判可播性，把不能播的标灰。

### 实测可播率（搜「起风了」，各取 6 条）

| 源 | 命中 | 可播 |
| --- | --- | --- |
| 酷狗 | 6 | 2 |
| 网易云 | 6 | 4 |
| 全部 | 9（去重后） | 6 |

两家曲库互补：酷狗能拿到的是现场版，网易云能拿到的是原唱的低音质版。

### 优先顺序

点一首歌时：

```
酷狗可播 → 播它
  ↓ 拿不到
同歌名的本地文件
  ↓ 没有
自动跳下一首
```

网易云和酷狗一样，拿不到就落到本地 `public/audio/`。

### 加第三个源

`src/netease.js` 就 60 行，照抄改掉接口地址和字段映射，
然后在 `src/index.js` 的 `searchMulti` 里 push 一个新的 Promise 即可。

---

## 十一、后台配置播放器与密钥

打开 `/admin.html` 登录后，**播放器** 页签干三件事。

### 1. 选播放器（三选一）

| 选项 | 效果 |
| --- | --- |
| **全屏播放器** `panel` | 底部播放条 + 全屏面板，歌词滚动 / 分享卡 / 睡眠定时 / 锁屏控制 |
| **悬浮迷你条** `mini` | 右下角可拖拽小条，轻量；没有歌词和分享卡 |
| **全部关闭** `none` | 页面纯展示，不加载任何播放器，顶栏「音乐」按钮也隐藏 |

同时只能启用一个，选了就禁用另外两个。保存后前台刷新生效。

### 2. 播放行为

- **默认歌单 ID**：歌单为空时自动载入这张（酷狗公开歌单）
- **频谱动画**：需要音频支持跨域才能真跟随节奏，默认关
- **自动播放**：进页面就播。多数浏览器会拦截，被拦时点一下播放键

### 3. 音源 Cookie

两个输入框，分别存酷狗和网易云的登录 Cookie。

**安全设计**：

```
你粘贴 Cookie
   ↓
POST /api/admin/secrets （需要登录 token）
   ↓
存进 KV: secret:kugouCookie
   ↓
只返回掩码给你看：kg_mid****o999
   ↓
Worker 内部解析歌曲时自己带上，前端永远收不到明文
```

验证过：`/api/site` 公开接口返回的内容里搜不到 `kg_mid=`；
`/api/admin/secrets` 无 token 返回 401；乱填密钥名返回 400。

**优先级**：`Worker 环境变量 KUGOU_COOKIE` > `后台填的 KV`。
所以用 `wrangler secret put` 设过的话，后台留空也没事。

### 怎么拿 Cookie

1. 电脑浏览器登录 `kugou.com`（或 `music.163.com`）
2. F12 → **Application / 存储** → **Cookies** → 选中域名
3. 把需要的行拼成 `名字=值; 名字=值` 格式
4. 酷狗要 `kg_mid` 和 `KuGoo`；网易云要 `MUSIC_U`
5. 粘进后台 → 保存

Cookie 一般几周到几个月过期，播不了会员曲时回来重新贴一次。

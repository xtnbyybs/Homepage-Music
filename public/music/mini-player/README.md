# vue-mini-player 适配版

这个目录来自你上传的 `mini-player.zip`，内容是 [QingXia-Ela/vue-mini-player](https://github.com/QingXia-Ela/vue-mini-player) 的构建产物（`index.bundle.js` + `index.bundle.css`）。

## 原包直接引会白屏

bundle 里直接调了 `PetiteVue.reactive` / `PetiteVue.createApp`，但压缩包里**没有** petite-vue 依赖：

```
Uncaught ReferenceError: PetiteVue is not defined
```

所以这里是**补全版**：

```
petite-vue.iife.js   ← 补的依赖（0.4.1，16 KB）
index.bundle.js      ← 你的原包，未改动
index.bundle.css     ← 你的原包，未改动
integrate.js         ← 适配层（数据转换 + 修坑）
theme.css            ← 跟随站点主题 + 手机适配
demo.html            ← 打开就能跑的最小示例
```

## 我改了什么

| # | 原包的问题 | 处理方式 |
|---|---|---|
| 1 | 缺 petite-vue，白屏 | 本地补 `petite-vue.iife.js`，不依赖 CDN |
| 2 | 音量写死 `this.e.volume = .1` | `attach()` 时按配置覆盖（默认 0.8） |
| 3 | `Play()` 直接 `e.play()`，src 为空时抛未捕获异常 | 改成「先解析地址 → 再播放」，失败自动跳下一首 |
| 4 | 默认 `hidden`，只在右下角露一条边、hover 才展开 | `theme.css` 里常显，并隐藏多余的左右折叠箭头 |
| 5 | 无封面时去请求 `./src/assets/icon.jpg`（404 空白） | 生成 base64 渐变封面兜底；拿到真封面后自动替换 |
| 6 | `:style="background-image: url(${img})"` 没加引号，图片地址含 `)` 会截断 CSS | 兜底封面改用 base64，避免括号 |
| 7 | 手机端 400px 宽会溢出屏幕 | `<=520px` 时全宽贴底 |

## 怎么用

### 单独看效果

浏览器打开 `demo.html`（需要本地起服务，不能 `file://`）：

```bash
cd music/mini-player && python3 -m http.server 8097
# 打开 http://127.0.0.1:8097/demo.html
```

### 接进站点

`index.html` 第 1385 行附近：

```js
var MUSIC_CONFIG = {
  ui: 'mini',        // 'panel' = 全屏播放器（默认）｜'mini' = 这个悬浮条
  miniPath: 'music/mini-player/',
  apiBase: 'https://你的worker地址',
};
```

切到 `mini` 后：
- 站点底部常驻这个悬浮条，可拖拽
- 顶栏「音乐」按钮变成 播放/暂停
- 我写的全屏播放器自动隐藏（歌词、分享卡、睡眠定时跟着一起下线）

### 数据怎么喂给它

原包只认 `{ id, name, src, img }`，适配层负责把我们的歌单转过去：

```js
MiniPlayer.attach([
  { name: '白骨哀', singer: '昼夜', hash: '83FA2624...' },
  { name: '本地音频', url: './audio/a.mp3' }
], { apiBase: 'https://xxx.workers.dev', volume: 0.8 });
```

- 有 `url` → 直接播
- 只有 `hash` → 点播时调 `/song?hash=` 解析出地址再播（`src` 是懒加载的，不会一次请求 100 条）

## 两套播放器怎么选

| | 全屏播放器（我的） | vue-mini-player |
|---|---|---|
| 歌词滚动 | ✅ | ❌ |
| 分享卡 / 睡眠定时 | ✅ | ❌ |
| 锁屏控制（Media Session） | ✅ | ❌ |
| 拖拽悬浮 | ❌ | ✅ |
| 列表内直接删歌 | ❌ | ✅ |
| 播放模式 | 3 种 | 4 种（含单曲/随机/顺序/列表） |
| 代码量 | 自己的，随时改 | 第三方压缩产物，改动要重新打包 |

**建议**：日常用 `panel`（功能全），想低调一点、边看页面边听，就用 `mini`。
两者不能同时开，`ui` 只取一个值。

# 更新日志

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号用 [语义化版本](https://semver.org/lang/zh-CN/)。

## [1.0.0] - 2026-12-12

首个可用版本。

### 新增

- **开屏动画**：渐变光核 + 进度条，约 1.1 秒后淡出；后台可关
- **点击迸发光点**：点击页面空白处散出 7 颗彩色光点
- **头像 3D 跟随**：鼠标移动时头像轻微透视倾斜

- **主页**：极光背景、深浅双主题、响应式布局、滚动进场动画
- **播放器**
  - 全屏播放器：底部播放条 + 全屏面板、滚动歌词、分享卡、睡眠定时、Media Session 锁屏控制
  - 悬浮迷你条：基于 vue-mini-player，可拖拽
  - 可完全关闭
- **音乐**
  - 酷狗搜索 / 歌单导入 / 歌词解析
  - 网易云搜索 / 播放地址解析（双源聚合，可播的排前面）
  - 本地音源兜底：接口挂了按歌名自动匹配 `public/audio/` 里的文件
  - 音频批量压缩脚本（152 MB → 29 MB）
  - 收藏导出工具（在 kugou.com 控制台运行）
- **后台** `/admin.html`
  - 音乐：搜索加歌、歌单 ID 批量导入、排序、删除、导入导出 JSON
  - 播放器：三选一、默认歌单、频谱、自动播放、音源 Cookie
  - 外观：头像上传、三色配色、粒子背景 / 打字机 / 光标柔光
  - 内容：名字、标题、简介、QQ 群、项目卡片、技能标签、社交按钮
- **部署**：Cloudflare Workers + 静态资源绑定，页面与接口同源

### 修复

- 搜索结果点击被列表委托误触发，总是跳到队列第 0 首
- 默认歌单加载完成会覆盖用户刚加的队列，导致标题和声音对不上
- 受限曲目时上一首的声音还在继续播放
- vue-mini-player 原包缺 petite-vue 依赖导致白屏；音量写死 0.1；无封面时 404

### 安全

- 后台 HMAC token 鉴权，常数时间比较
- 音源 Cookie 存 KV，接口只回掩码
- 上传限制类型与体积

### 文档

- 部署流程拆成 9 篇详细指引（注册 / KV / 连接仓库 / 密码 / 验证 / 域名 / 维护 / 排错）
- MUSIC.md 共 11 章：双音源、本地兜底、Cookie、压缩工具、播放器对比
- GIT.md：上传、连仓库、安全自查
MDEOF
cat > .editorconfig <<'EOF'
root = true

[*]
charset = utf-8
end_of_line = lf
insert_final_newline = true
trim_trailing_whitespace = true
indent_style = space
indent_size = 2

[*.md]
trim_trailing_whitespace = false
indent_size = unset

[*.{yml,yaml}]
indent_size = 2

[*.py]
indent_size = 4

[*.toml]
indent_size = 2

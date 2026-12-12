# 贡献指南

感谢你愿意改进这个项目。下面几条规定让协作顺畅。

---

## 提交前先做这三件事

```bash
npm install
npm test          # 28 项接口测试，必须全绿
npm run dev       # 本地起服务，手动点一遍改动的功能
```

测试挂了不要提 PR。

---

## 报告问题

用 [Issue 模板](.github/ISSUE_TEMPLATE/bug_report.md)，里面会让你填三样：

1. **哪个地址出问题**（`/api/ping` / 主页 / 后台 / 某个接口）
2. **完整报错文字**（截图或复制，不要只说「打不开」）
3. **构建日志最后 20 行**（如果问题发生在构建阶段）

有这三样基本能定位到具体行。缺了就得来回问，慢。

---

## 提代码

### 流程

```bash
git clone https://github.com/xtnbyybs/Homepage-Music.git
cd Homepage-Music
git checkout -b fix/短描述
# 改代码
npm test
git commit -m "修复：xxx"
git push origin fix/短描述
```

然后在 GitHub 上开 Pull Request。

### 提交信息

用这个格式，中文英文都行：

```
类型：一句话说明

可选的多行补充
```

类型：

| 类型 | 用途 |
| --- | --- |
| `修复` / `fix` | 改 bug |
| `新增` / `feat` | 加功能 |
| `文档` / `docs` | 只改文档 |
| `重构` / `refactor` | 不改行为 |
| `样式` / `style` | 只改 CSS |
| `测试` / `test` | 加测试 |

### 代码风格

- **JS 不用分号**（跟现有代码一致）
- **缩进 2 空格**
- 字符串用单引号
- 函数名小驼峰，常量全大写
- 注释用中文，写「为什么」不是「做什么」

### 结构约定

| 目录 | 放什么 | 不要放 |
| --- | --- | --- |
| `src/` | Worker 后端代码 | 前端资源 |
| `public/` | 会被公开访问的文件 | 密钥、脚本、文档 |
| `tools/` | 本地开发脚本 | 线上依赖的代码 |
| `docs/` | 文档 | 可执行代码 |

**特别注意**：`public/` 里的东西任何人都能下载。密钥、Cookie、内部说明都不能放这里。

### 加音源

想接第三个音源，照 `src/netease.js` 抄一份：

1. 新建 `src/你的源.js`，导出 `searchXxx(kw, n, env)` 和 `resolveXxx(id, env)`
2. 在 `src/index.js` 的 `searchMulti` 里 push 一个 Promise
3. 在 `src/site.js` 的 `normalizeSongs` 里加上你的 source 名
4. 加测试

接口要能返回「可播 / 不可播」两种状态，别静默失败。

---

## 不要做的事

- 别提交 `.dev.vars`、`.env`、Cookie、Token
- `wrangler.toml` 里的 `id` 是作者自己的 KV，提 PR 时保持原值，别改成你的
- 别改 `public/audio/` 里的音频（那是站点内容，不是代码）
- 别为了过测试改测试
- 别在同一个 PR 里混三件不相关的事

---

## 许可

提交的代码默认按 [MIT](LICENSE) 授权。

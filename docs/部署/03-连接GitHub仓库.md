# 03 · 连接 GitHub 仓库并构建

这一步让 Cloudflare 读你的仓库并部署。做完之后，每次 `git push` 会自动重新部署。

---

## 第一步：开始创建

```
左侧菜单 → Workers 和 Pages
                        ↑ 点进去
页面顶部标签 → Workers
              ↑ 点这个（不是 Pages）
```

右上角有个 **创建** 按钮，点它。

出现两个选项：

```
[Workers]  [Pages]
```

选 **Workers**。

再往下，会有「从 Git 存储库导入」「使用 Hello World 模板」之类的选项，选 **从 Git 存储库导入**（Import a repository / Connect to Git）。

---

## 第二步：授权 GitHub

### 1. 点连接 GitHub

页面会显示一个 **Connect GitHub** / **连接 GitHub** 的按钮。

点了会跳到 GitHub 的授权页。

### 2. 授权范围（重要）

GitHub 页面会问「Cloudflare Workers 想访问哪些仓库」，给你两个单选：

```
( ) 所有存储库   All repositories
(●) 仅选择存储库  Only select repositories   ← 选这个
```

选第二个，然后在下拉里勾上 **`你的用户名/Homepage-Music`**。

点绿色的 **Install & Authorize** / **安装并授权**。

> 只勾一个仓库的好处：以后 Cloudflare 只能读这一个仓库，其他仓库动不到。

### 3. 回到 Cloudflare

授权完会自动跳回来，现在列表里能看到你的仓库了。

---

## 第三步：填构建配置

选中 `Homepage-Music`，点 **开始设置**（Begin setup）。

出现一个表单。**四个字段，逐字照下面填：**

| 字段 | 填什么 |
| --- | --- |
| **项目名称** / Project name | `tang-love` |
| **构建命令** / Build command | `npm ci` |
| **部署命令** / Deploy command | `npx wrangler deploy` |
| **根目录** / Root directory | **留空，什么都不填** |

### 关于项目名称

这个名字会变成你的域名前缀：

```
tang-love.xxxx.workers.dev
```

可以改成别的（只能用小写字母、数字、连字符）。**如果提示名字已被占用，换一个**，比如 `tang-love-2026`。

### 关于根目录（最容易错的一项）

**必须留空。** 因为 `wrangler.toml` 在仓库最外层。

填成 `deploy` 或者 `/` 都会让构建找不到配置文件，报 `Could not resolve "./src/index.js"`。

### 分支

页面可能让你选分支，选 **`main`**。

---

## 第四步：部署

点 **部署**（Deploy）。

页面开始跑构建，能看到实时日志。正常输出长这样：

```
Cloning repository...
Installing dependencies...
> npm ci
added 42 packages
> npx wrangler deploy
✨ Read 52 files from the assets directory ./public
Total Upload: 41.2 KiB / gzip: 11.7 KiB
Your Worker has access to the following bindings:
env.KV      KV Namespace
env.ASSETS  Assets
Uploaded tang-love
Deployed tang-love
```

**看到 `Read 52 files from the assets directory` 和 `env.KV`，说明对了。**

构建时间 1-2 分钟。完成后页面会显示一个 `https://tang-love.xxx.workers.dev` 地址。

### 这一步先别急着打开页面

现在还没设密码，能打开但后台用不了。先做 [04-设置后台密码.md](04-设置后台密码.md)。

---

## 构建失败了怎么读日志

失败时日志最后几行是红色的，直接决定怎么办：

| 日志里出现 | 原因 | 处理 |
| --- | --- | --- |
| `KV namespace ... not found` | `wrangler.toml` 的 ID 还是占位符或填错 | 回 [02-创建KV.md](02-创建KV.md) |
| `Could not resolve "./src/index.js"` | 根目录填错了 | 清空根目录重新部署 |
| `npm ci` 后跟 `Missing: xxx from lock file` | `package-lock.json` 和 `package.json` 不一致 | 见下 |
| `No wrangler.toml found` | 根目录不是仓库根 | 同上，清空 |
| `Authentication error` | 授权过期 | Settings → Build → 重新连接 GitHub |

### `npm ci` 版本不匹配怎么办

`npm ci` 要求 `package-lock.json` 和 `package.json` 严格对应。如果你手动改过 `package.json`，就会失败。

两种修法：

**改成 `npm install`**：Settings → 构建 → 把构建命令从 `npm ci` 改成 `npm install`。简单，但依赖版本不锁定。

**重新生成 lock**：本地执行 `npm install`，把新的 `package-lock.json` 提交上去。推荐这个。

---

## 第五步：确认绑定

构建成功后，进 Worker 页面 → **设置** → **绑定**（Bindings）。

应该能看到两行：

```
变量名        类型
KV            KV 命名空间
ASSETS        静态资源
```

**没有 `KV` 这一行** → `wrangler.toml` 出问题了，回第二步检查。
两个都有 → 继续下一步。


---

## 构建成功但报 `Failed to match Worker name`

完整报错：

```
▲ [WARNING] Failed to match Worker name. Your config file is using the Worker name
"xxx", but the CI system expected "yyy". Overriding using the CI provided Worker name.
```

**原因**：控制台里的项目名和 `wrangler.toml` 的 `name` 不一致。

**处理**：把 `wrangler.toml` 第 5 行的 `name` 改成和项目名一模一样，提交后重新部署。

---

## 构建报 `KV namespace 'REPLACE_WITH_YOUR_KV_ID' is not valid`（[code: 10042]）

**原因**：Cloudflare 导入项目时会扫描配置里的 KV 绑定，如果你的仓库版本刚好是占位符，
或者导入时跳过了资源选择，它就会拿占位符去部署。

**处理二选一**：

**A. 改仓库**（推荐）：确认 `wrangler.toml` 里的 `id` 是真值，提交推送，等自动构建。

**B. 控制台绑**：Worker → 设置 → 绑定 → 添加 → KV 命名空间 → 变量名填 `KV` → 选你的 namespace → 保存 → 重新部署。

绑完就不用管仓库里那行了，但建议还是把仓库改对，否则以后重新部署又踩一次。

---

## 完成后你的状态

- [x] Cloudflare 只授权了这一个仓库
- [x] 项目名、构建命令、部署命令都填了
- [x] 根目录留空
- [x] 构建日志里出现 `Read ... files` 和两个 binding
- [x] 拿到了 `workers.dev` 地址

---

## 常见问题

**页面没有「从 Git 存储库导入」**
新版界面把它藏在「创建 → Workers」下的第一屏。或者先建一个空 Worker，进去后 Settings 里找 Git 连接。

**授权完看不到仓库**
GitHub 那边可能只给了「所有存储库」而没勾具体的。回 GitHub → Settings → Applications → Cloudflare Workers → Configure → 重新勾选这个仓库。

**名字被占用**
换一个，比如加后缀 `tang-love-abc`。域名会跟着变。

**想改成 Pages**
这个项目是 Worker + 静态资源，不用 Pages。硬要用 Pages 得再开一个 Worker 做接口，还多一层跨域。

**构建成功但打开是空白**
看 [05-验证上线.md](05-验证上线.md) 的排查表，通常是静态资源没读到。

---

下一步 → [04-设置后台密码.md](04-设置后台密码.md)

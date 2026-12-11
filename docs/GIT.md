# 上传到 GitHub 并接 Cloudflare 自动部署

三条路线，按你手上有啥选。

---

## 路线 1：网页上传（零基础，10 分钟）

### 1.1 建仓库

1. 打开 <https://github.com/new>
2. Repository name 填 `tang-love`
3. 选 **Public**（或 Private，都行）
4. **不要**勾 "Add a README file"（我们有）
5. 点 **Create repository**

### 1.2 上传文件

在新仓库页面点 **uploading an existing file**，然后：

**关键：必须保留目录结构。**

- Windows：打开 `repo` 文件夹，全选里面**所有文件**（不是 repo 文件夹本身），拖进浏览器
- Mac：同上，注意 `.github` 这种点开头的文件夹默认隐藏，按 `Cmd+Shift+.` 显示

> 如果浏览器拖拽丢了 `.github` 目录，不影响部署，只是没有 GitHub Actions。
> 可以用路线 2 补上。

最后填提交信息，点 **Commit changes**。

### 1.3 检查

仓库首页应该看到：

```
.github/    src/    public/    tools/    docs/
.gitignore  README.md  LICENSE  package.json  wrangler.toml
```

如果 `src/` 或 `public/` 里是空的，说明拖拽时丢了子目录 —— 重新拖一次那两个文件夹。

---

## 路线 2：命令行（推荐，不会丢文件）

### 2.1 装 Git

Windows 到 <https://git-scm.com/downloads> 下载安装；Mac 一般自带。

```bash
git --version
```

### 2.2 创建仓库

先在 GitHub 上按 1.1 建好空仓库，然后：

```bash
cd repo
git init
git branch -M main

# 配置身份（第一次用 git 才需要）
git config user.name "你的名字"
git config user.email "你的邮箱"

git add .
git commit -m "初始提交：主页 + 播放器 + 后台"

# 换成你自己的仓库地址
git remote add origin https://github.com/你的用户名/tang-love.git
git push -u origin main
```

### 2.3 确认没上传密钥

```bash
git ls-files | grep -E "\.dev\.vars|\.env$"
```

应该**没有任何输出**。如果输出了，说明密钥进仓库了：

```bash
git rm --cached .dev.vars
git commit -m "移除密钥文件"
git push
```

然后**立刻去把密码改掉**。

---

## 路线 3：GitHub 上改（已有仓库）

在网页里点文件名 → 右上角铅笔图标 → 改 → Commit。适合小修小补。

---

# 接 Cloudflare 自动部署

推上 GitHub 之后，让 Cloudflare 每次 push 自动构建。

## 步骤 1：建 KV

**必须先做**，否则构建会失败。

1. [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages**
2. 上方切到 **KV** 标签 → **Create namespace**
3. 名字填 `tang-love` → **Add**
4. 记下 namespace **ID**（一串 32 位十六进制）

把这个 ID 填进仓库的 `wrangler.toml`：

```toml
[[kv_namespaces]]
binding = "KV"
id = "刚才那串 ID"
```

提交这次修改。

## 步骤 2：连接仓库

1. **Workers & Pages** → **Create**
2. 选 **Workers** 标签 → **Import a repository**（有时显示为 "Connect to Git"）
3. 首次使用要授权 GitHub：点 **Connect GitHub** → 选 **Only select repositories** → 勾 `tang-love` → **Install**
4. 回到页面，选中 `tang-love` 仓库 → **Begin setup**

## 步骤 3：构建配置

| 字段 | 填什么 |
| --- | --- |
| Project name | `tang-love`（这会成为你的域名前缀） |
| Build command | `npm ci` |
| Deploy command | `npx wrangler deploy` |
| Root directory | 留空（仓库根就是项目根） |
| Branch | `main` |

点 **Deploy**。第一次会跑 1-2 分钟。

> 如果构建报 `KV namespace not found`，说明步骤 1 的 id 没填或填错了。

## 步骤 4：加密码变量

部署成功后，进 Worker 的 **Settings**：

1. **Variables and Secrets** → **Add**
2. 加两条，类型都选 **Secret**：

| Name | Value |
| --- | --- |
| `ADMIN_PASSWORD` | 你的后台密码（8 位以上） |
| `ADMIN_SECRET` | 随机长串，比如 40 个字母数字 |

3. 保存后回 **Deployments** → 最新版本点 **⋯** → **Redeploy**（让变量生效）

## 步骤 5：验证

| 地址 | 期望 |
| --- | --- |
| `https://tang-love.xxx.workers.dev/` | 主页正常 |
| `https://tang-love.xxx.workers.dev/api/ping` | `{"ok":true,...}` |
| `https://tang-love.xxx.workers.dev/admin.html` | 后台登录框 |

## 之后怎么更新

```bash
# 改代码
git add .
git commit -m "改了什么"
git push
```

Cloudflare 自动收到通知 → 构建 → 上线。大约 1 分钟。

改文案、换歌、换头像不用推代码，直接进 `/admin.html` 改，点保存即时生效。

---

# 常见问题

## 构建失败：找不到 wrangler.toml

**Root directory** 填错了。留空，或者填 `.`（不要填 `deploy` 之类）。

## 构建失败：KV namespace not found

`wrangler.toml` 里的 `id` 还是占位符 `REPLACE_WITH_YOUR_KV_ID`，或填了错的。

## 部署成功但页面 404

`[assets]` 段里 `directory` 要指向 `./public`，且 `public/` 确实在仓库里。

## 后台报「没有设置密码」

步骤 4 的 `ADMIN_PASSWORD` 没加，或加了没 Redeploy。

## 每次 push 都重新构建，太频繁

Cloudflare 项目 → **Settings → Build** → 加 **Build watch paths**，只在改 `src/`、`public/` 时触发。只改 `docs/` 就不会重建。

## 想用 GitHub Actions 而不是 Cloudflare 自带构建

已经在 `.github/workflows/deploy.yml` 里写好了。需要：

1. 建 API Token：<https://dash.cloudflare.com/profile/api-tokens> → **Create Token** → 用 **Edit Cloudflare Workers** 模板
2. 仓库 **Settings → Secrets and variables → Actions** 加：
   - `CLOUDFLARE_API_TOKEN` = 那个 token
   - `CLOUDFLARE_ACCOUNT_ID` = 在 Cloudflare 控制台右侧栏能看到
3. 推一次代码就会跑

注意：两种方式同时开会导致重复部署，选一种就好。

## 私有仓库能用吗

能。Cloudflare 授权 GitHub 时可以只勾选这一个仓库。

---

# 仓库安全自查

推之前过一遍：

```
[ ] .dev.vars 和 .env 没有提交（git ls-files 检查）
[ ] wrangler.toml 里只有 KV id，没有密码
[ ] 后台密码没有写进 index.html 或 admin.html
[ ] 如果曾经误传过密钥，已在 Cloudflare 控制台删掉旧变量并重新生成
```

KV id 和 Account ID 不是秘密，公开仓库里出现没问题。
`ADMIN_PASSWORD`、`ADMIN_SECRET`、`KUGOU_COOKIE` 才是必须保密的。

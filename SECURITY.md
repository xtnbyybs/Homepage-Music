# 安全策略

## 报告安全问题

**不要开公开 Issue。**

发邮件到仓库 owner 的邮箱，或者用 GitHub 的
[私密漏洞报告](https://docs.github.com/zh/code-security/security-advisories/guidance-on-reporting-and-writing/privately-reporting-a-security-vulnerability)功能。

请在报告里写清：

1. 影响的地址或函数
2. 复现步骤
3. 实际影响（能读到什么、改到什么）
4. 你的修复建议（如果有）

一般 72 小时内回。验证后会在修复版本里致谢。

---

## 这个项目的安全边界

### 已经做了的

| 项 | 做法 |
| --- | --- |
| 后台鉴权 | 密码存 Worker Secret，登录签发 HMAC-SHA256 token，7 天过期 |
| Token 防伪 | 签名校验，常数时间比较避免时序泄漏 |
| 密钥隔离 | Cookie 存 KV，接口只返回掩码（`kg_mid****o999`），前端拿不到明文 |
| 输入过滤 | 歌单字段长度限制、类型校验、去重；上传只收图片且限 600 KB |
| 上传防滥用 | 按内容哈希命名，非法 MIME 拒绝 |
| CORS | 只对 `/api` 开放，静态资源不带通配 |

### 明确不管的

| 情况 | 说明 |
| --- | --- |
| Worker 免费额度耗尽 | 会限流，不是漏洞 |
| 你的 `ADMIN_PASSWORD` 太弱被猜中 | 设强密码是你的责任 |
| Cookie 泄露给你自己粘贴过的地方 | 别把 Cookie 发给不信任的服务 |
| 上游（酷狗/网易云）接口变化 | 不是安全漏洞，提普通 Issue |
| 用 `file://` 打开时的限制 | 浏览器行为，不是本项目问题 |

---

## 部署者自查

上线后过一遍：

```
[ ] ADMIN_PASSWORD 不是弱口令，且不是纯数字
[ ] ADMIN_SECRET 已设成长随机串（不是默认的 change-me）
[ ] 没有把 .dev.vars / .env 提交到公开仓库
[ ] wrangler.toml 里没有真实 Cookie
[ ] GitHub 授权只给了这一个仓库
[ ] 后台路径如果被扫到，密码能挡住
```

发现自己的部署被入侵：

1. 改 `ADMIN_PASSWORD` 和 `ADMIN_SECRET` → Redeploy（会踢掉所有已登录会话）
2. 检查 KV 里的 `site:config` 有没有被改成奇怪的内容
3. 检查 Deployments 有没有你没做过的部署
4. 撤销 GitHub 授权，重新连接

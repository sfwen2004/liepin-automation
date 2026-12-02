---
name: liepin-automation
description: "Use when controlling Liepin (猎聘) with AI/CDP: search jobs, upload/delete attachment resumes, apply, read chat receipts."
version: 1.1.0
license: MIT
platforms: [macos]
metadata:
  hermes:
    tags: [Liepin, 猎聘, CDP, Job-Search, Resume, Automation]
    related_skills: [job-application-pipeline]
---

# 猎聘 (Liepin) 自动化 — 搜索 / 上传简历 / 删除简历 / 投递回执

> 面向使用者的通俗中文介绍见 [README.zh-CN.md](README.zh-CN.md)。
> 本文是给 AI 看的完整操作手册。

用 AI 驱动 Chrome DevTools Protocol (CDP) 操作猎聘后台。核心能力：

1. **搜索岗位** — 按关键词拉取岗位卡片（职位/城市/薪资/经验/学历/公司/规模）
2. **上传附件简历** — 新建/替换 附件简历（文件名 ≤ 20 字符）
3. **删除附件简历** — 批量清理旧附件（在线简历不动）
4. **读投递回执** — 岗位页按钮 + IM 聊天记录交叉验证"是否真的投出去了"

> 本文与脚本已脱敏：不含任何姓名、账号、公司名、岗位 ID、加密 ID。

---

## 0. 一句话原理

猎聘有反爬（安全中心 + TCaptcha 滑块）。**可见 Chrome + 用户手工登录**能过，
headless / 裸 fetch 写操作会被拦。所有写操作都走 CDP，且优先复用站点自身
的 webpack API wrapper（带正确签名头）。

---

## 1. 准备

```bash
CHROME="<path-to>/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"  # macOS: hermes 自带的 chromium-1208 工具目录
"$CHROME" --remote-debugging-port=9333 --user-data-dir=/tmp/liepin-profile "https://www.liepin.com/"
```

用户在这个**可见窗口**里手工完成登录（短信码/扫码）。AI 不碰密码、不碰验证码。

确认就绪：

```bash
curl -s http://127.0.0.1:9333/json/version
```

端口用 `LIEPIN_CDP_PORT` 覆盖，默认 9333。

---

## 2. 搜索岗位

搜索页 URL 模式（`key` = URL 编码后的关键词）：

```
https://www.liepin.com/zhaopin/?key=<关键词>
```

岗位卡片链接形如 `https://www.liepin.com/job/<10位数字>.shtml`（后面跟着
一长串 `pgRef/skId/ckId` 追踪参数，**取 job id 时要用正则只留数字段**）。

卡片容器 class 是构建期哈希（如 `jobDetailBox`），**不要硬编码 class 名**，
用"向上找最近祖先 + 取 innerText"的方式抽字段：

```bash
node scripts/lp_search.mjs 某某岗位          # 输出结构化 JSON
node scripts/lp_search.mjs 某某岗位 --json     # 纯 JSON，便于管道处理
```

脚本输出字段：`id / url / title / area / salary / exp / edu / company / industry / scale`。

结构（实测）：

| 字段 | 抽取方式 |
|---|---|
| job id | `href` 正则 `\/job\/(\d+)\.shtml` |
| 职位名 | 卡片内 `<a>` 的 innerText 首段 |
| 城市 | 卡片文本中的 `【城市-区】` |
| 薪资 | `\d+-\d+k` 模式 |
| 经验 | `(\d+年以上|经验不限)` |
| 学历 | `(大专|本科|硕士|博士|统招本科)` |
| 公司 | 职位名之后的行 |
| 行业/规模 | `电子/半导体/集成电路` + `(\d+-\d+人|\d+人以上)` |

> 经验/学历/规模在卡片文本里连着排，靠正则切分比按 DOM 节点取稳。

---

## 3. 岗位页：判断能否投递 / 是否已投

```bash
node scripts/lp_job.mjs https://www.liepin.com/job/<id>.shtml
```

输出按钮状态：

- `已投递` + `继续聊` → 已投过。**猎聘没有"再投一次"按钮**，附件错了只能在
  "继续聊"里重发简历卡片。
- 只有 `聊一聊` / `继续聊` → 仅聊天入口，还没建投递记录。
- `投递` / `立即投递` → 可投递。

---

## 4. 上传附件简历

直达上传页（比点"去上传"按钮稳得多）：

```
https://c.liepin.com/resume/edit?editType=attachment&editId=
```

```bash
node scripts/lp_attachments.mjs upload /abs/path/短名.pdf
```

- file input `accept`: `.pdf,.doc,.docx,.jpg,.jpeg,.png`，≤ 20MB
- CDP: `DOM.getDocument` → `DOM.querySelector('input[type=file]')` →
  `DOM.setFileInputFiles`
- 上传后**必须等 ~15s 再重连回查**（页面会清空 input，target 可能掉线）
- **文件名 ≤ 20 字符**：用短名副本上传，正式交付文件不改名

**重要**：猎聘上传附件时默认授权平台把它解析进在线简历。
若用户要求"不动在线简历"，只做附件上传，**不要**触发 `sync-resume` 接口。

---

## 5. 删除附件简历

三条路径（按可靠性）：

### A. 站点自身的 webpack API wrapper（推荐）

前端 bundle `view-resume-edit.<hash>.js` 里有封装好的删除方法。裸调接口会被拒，
调页面里现成的 wrapper 则带正确签名头。

```js
const key = Object.keys(window).find(k => /webpackChunk/.test(k));
let req = null;
window[key].push([[Math.random()], {}, (x) => { req = x; }]);
const api = req(31656);          // 模块 ID，bundle 重新发布后会变
const res = await api.pe({ encryAttachmentId: '<id>' });
// res => { flag: 1, data: {}, ... }
```

删除后页面刷新 → **每删一份就重新连一次、重新建 target**。
删完回查列表确认为空。

### B. 直接调接口（常失败）

```
POST https://api-c.liepin.com/api/com.liepin.cresume.attachment.remove-attachment-resume
body: {"encryAttachmentId": "<id>"}
```

实测 JSON / `data` 包裹 / form-data / form-plain 四种格式全部返回：

```json
{"flag":0,"code":"-1400","msg":"出错了（400）！"}
```

**不要用裸 fetch**，走路径 A。

### C. UI 点击（最慢但最安全）

在 `https://c.liepin.com/resume/edit` 附件区找到条目 → 删除 → 确认。

```bash
node scripts/lp_attachments.mjs delete     # 循环删到空
node scripts/lp_attachments.mjs list       # 只列出当前附件
```

---

## 6. 读投递回执

IM 面板跑在**独立 renderer target**（`fe-im-pc`），不是 iframe 也不是 `window.open`，
`/json/list` 看不到。必须 browser 级 `Target.setAutoAttach` +
`waitForDebuggerOnStart`，并在 attach 回调里调 `Runtime.runIfWaitingForDebugger`
解暂停（否则页面永远空白）。

拦截 `com.liepin.im.c.chat.chat-list` 响应即可拿到：

- `data.list[].msgTime` — epoch **毫秒**（+08:00 转本地）
- `data.list[].payload` — JSON 字符串，内含 `bodies[].ext.extBody.bizData`
  - `attachmentResume.param` → `encodeAttachmentId`（映射回具体哪个附件）
  - `extType 203` = 简历卡片；`201` = 岗位卡片；`1` = 文本

```bash
node scripts/lp_chat_history.mjs https://www.liepin.com/job/<id>.shtml
```

**判定"已投递"要两处交叉**：岗位页按钮显示 `已投递`，且聊天记录里出现对应
`encodeAttachmentId` 的简历卡片。投递日期取平台时间戳，不取脚本运行时间。

---

## 7. 坑位表

| 现象 | 原因 | 对策 |
|---|---|---|
| 页面读出 `about:blank`、innerText 为空 | 连到了旧的空白 target | 用 `/json/new?<url>` 新建 target，**按 target id 连接**，不复用空白页 |
| 空白页堆积到几十个 | 导航失败残留 | 定期 `closeBlankTabs()`；**不要杀 Chrome 进程** |
| 新 target 永远空白 | auto-attach 把它暂停了 | attach 回调里发 `Runtime.runIfWaitingForDebugger` |
| `DOM.setFileInputFiles` 成功但列表空 | 没等上传完成 / target 掉了 | 等 15s，重连回查 |
| `input[type=file]` 查到 0 个 | 页面不对 | 用 `?editType=attachment&editId=` 直达 |
| fetch 删除返回 `-1400` | 缺站点签名 | 用 webpack wrapper |
| "行为异常 / 点击验证" | 反爬触发 | 用户手工过验证；或新开 tab 间歇恢复 |
| 跨域 iframe 读不到 | `Blocked a frame with origin "https://c.liepin.com"` | 不从 iframe 读；改为扫 webpack 配置模块 |
| 模块 ID 失效 | bundle 重新发布 | 从最新 bundle 重新定位 |
| 附件名超长被拒 | 平台限制 | ≤ 20 字符，短名副本 |

---

## 8. 记录纪律

- 只有拿到**用户明确确认**或**平台侧回执**才把投递记录改成"已投递"。
- 投递前先把邮件正文/开场白发给用户邮箱预览，等确认后再发。
- 短信验证码、token、加密 ID 一律不写进 skill、日志或提交内容。

---

## 9. 脚本

```
scripts/lpx.mjs             # CDP helper: newTab / connect / clickAt / attachBrowser
scripts/lp_search.mjs       # 关键词搜索 → 结构化岗位列表
scripts/lp_job.mjs          # 岗位页 → 标题 + 投递按钮状态
scripts/lp_attachments.mjs  # list / upload / delete 附件简历
scripts/lp_chat_history.mjs # 打开 IM 面板，dump 聊天与简历卡片
references/api.md           # 接口、payload 结构、DOM 说明
```

## 10. 安装为 Hermes skill

把 `liepin-automation/` 整个目录放进 `~/.hermes/skills/`（或 profile 的 `skills/`），
目录名须与 frontmatter 的 `name:` 一致。

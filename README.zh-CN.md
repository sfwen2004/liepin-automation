# liepin-automation —— 猎聘自动化技能（中文说明）

用 AI 通过 **Chrome DevTools Protocol (CDP)** 驱动真实可见的 Chrome 窗口操作猎聘网。
核心思路：**反爬靠"人"绕，不靠"技术"硬闯**——用户在一个可见的 Chrome 窗口里手工登录一次，
AI 之后的搜索、上传、删除、查回执全部走这个已登录的会话。

> 已脱敏：本仓库不含任何姓名、账号、公司名、岗位 ID、加密附件 ID 或聊天原文。
> 真实值一律在运行时由调用方传入。

---

## 能做什么

| 能力 | 脚本 | 说明 |
|---|---|---|
| 关键词搜岗位 → 结构化列表 | `scripts/lp_search.mjs` | 输出职位/城市/薪资/经验/学历/公司/规模/链接 |
| 读岗位页 → 元信息 + 投递按钮状态 | `scripts/lp_job.mjs` | 判断"可投递 / 已投递 / 可聊一聊" |
| 附件简历 增 / 删 / 查 | `scripts/lp_attachments.mjs` | 只动附件，**不碰在线简历** |
| IM 聊天回执 | `scripts/lp_chat_history.mjs` | 抓"附件简历"卡片，验证是否真的投出去了 |
| CDP 底层工具 | `scripts/lpx.mjs` | 新建标签页、连接、点击、跨进程 target 附着 |

---

## 快速开始

### 第 1 步：启动一个"看得见的" Chrome

```bash
# macOS：用 hermes 自带的 chromium-1208 工具目录
CHROME="<你的路径>/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"
"$CHROME" --remote-debugging-port=9333 --user-data-dir=/tmp/liepin-profile "https://www.liepin.com/"
```

然后**在这个窗口里手工登录猎聘**（短信验证码需要你自己输）。
登录态保存在 `--user-data-dir` 里，之后重启浏览器不用重复登录。

> 端口可用环境变量 `LIEPIN_CDP_PORT` 覆盖，默认 `9333`。

### 第 2 步：搜索岗位

```bash
node scripts/lp_search.mjs 某某岗位 --limit 10
node scripts/lp_search.mjs 某某岗位 --json      # 纯 JSON 输出，方便接管道
```

输出形如：

```
<jobId>  某某职位
     某市-某区  | 10-15k | 3-5年 | 本科
     - | - | 100-499人
     https://www.liepin.com/job/<jobId>.shtml
```

### 第 3 步：看某个岗位的投递状态

```bash
node scripts/lp_job.mjs <jobId>
```

会给出公司、城市、薪资、经验、学历、招聘人数，以及按钮状态：
`canApply`（可投递）/ `applied`（已投递）/ `canChat`（可聊一聊）。

### 第 4 步：附件简历增删查

```bash
node scripts/lp_attachments.mjs list
node scripts/lp_attachments.mjs upload /abs/path/short-name.pdf
node scripts/lp_attachments.mjs delete
```

> **两个坑（已在本技能中处理）**
> 1. 附件文件名不能超过 **20 个字符**——超了要先复制一份短名副本再传，原交付文件不要改名。
> 2. 删除接口**不能裸调**（裸 `fetch` 会被 `code:-1400` 拒绝），必须走站点自身的 webpack
>    API wrapper（`req(<moduleId>).pe({encryAttachmentId})`），它带正确的签名头。

### 第 5 步：验证投递回执

```bash
node scripts/lp_chat_history.mjs https://www.liepin.com/job/<jobId>.shtml
```

抓取"聊一聊"面板的聊天记录，识别 `extType` 为简历卡片的条目。
**这是唯一可信的"投出去了"证据**——岗位页按钮状态可能骗人。

---

## 目录结构

```
liepin-automation/
├── SKILL.md                 # 技能主文档（给 AI 读的完整操作手册）
├── README.md                # 英文说明
├── README.zh-CN.md          # 本文件：中文说明
├── scripts/
│   ├── lpx.mjs              # CDP 基础库：newTab / connect / click / attachBrowser
│   ├── lp_search.mjs        # 关键词搜索 → 结构化岗位列表
│   ├── lp_job.mjs           # 岗位页 → 元信息 + 投递按钮状态
│   ├── lp_attachments.mjs   # 附件简历 列表/上传/删除
│   └── lp_chat_history.mjs  # 打开 IM 面板，导出聊天记录与简历卡片
└── references/
    └── api.md               # 接口、payload 结构、DOM 观察笔记
```

---

## 安装为 Hermes 技能

把整个 `liepin-automation/` 目录复制到 `~/.hermes/skills/`（或某个 profile 的 `skills/` 目录），
**目录名必须和 `SKILL.md` 里的 `name:` 一致**（即 `liepin-automation`）。

---

## 设计原则与边界

1. **不碰在线简历**——只管理"附件简历"。在线简历完整度掉到 0% 会影响平台侧展示。
2. **不绕过验证码**——反爬靠用户手工登录一次解决，不做破解。
3. **优先复用站点自身 API wrapper**——裸请求会缺签名头被拒。
4. **接口是逆向观察，非官方契约**——`references/api.md` 里的端点随时可能变，
   当作"观察笔记"而非稳定接口文档，改版时请以 `browser` 工具实地观察为准。
5. **投递状态必须有平台侧证据**——没有回执就不要记为已投递。

---

## 隐私

本仓库所有示例均为占位符（`某某岗位`、`<jobId>`、`<encryAttachmentId>` 等）。
不包含任何姓名、账号、邮箱、公司名、真实岗位 ID、加密附件 ID 或聊天原文。

## License

MIT

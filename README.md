# liepin-automation

> **中文说明见 [README.zh-CN.md](README.zh-CN.md)** — 中文用户请先读这一份。

Hermes skill for controlling 猎聘 (Liepin) with AI over the Chrome DevTools
Protocol. Uses a real, visible Chrome window that the user has logged into, so
the site's anti-bot (猎聘安全中心 / Tencent TCaptcha) does not block writes.

## Capabilities

| Capability | Script |
|---|---|
| Search jobs by keyword → structured list | `scripts/lp_search.mjs` |
| Read a job page → title/company/salary + apply-button state | `scripts/lp_job.mjs` |
| List / upload / delete 附件简历 (attachment resumes) | `scripts/lp_attachments.mjs` |
| Open IM panel → chat history + resume-card payloads | `scripts/lp_chat_history.mjs` |
| CDP plumbing (tabs, clicks, out-of-process targets) | `scripts/lpx.mjs` |

## Quick start

```bash
# 1. start a visible Chrome; the user logs in manually in this window
CHROME="<path-to>/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing"  # macOS: hermes 自带的 chromium-1208 工具目录
"$CHROME" --remote-debugging-port=9333 --user-data-dir=/tmp/liepin-profile "https://www.liepin.com/"

# 2. search
node scripts/lp_search.mjs 某某岗位 --limit 10
node scripts/lp_search.mjs 某某岗位 --json

# 3. inspect a job
node scripts/lp_job.mjs <jobId>

# 4. attachments (filenames must be <= 20 characters)
node scripts/lp_attachments.mjs list
node scripts/lp_attachments.mjs upload /abs/path/short-name.pdf
node scripts/lp_attachments.mjs delete

# 5. chat receipts
node scripts/lp_chat_history.mjs https://www.liepin.com/job/<jobId>.shtml
```

`LIEPIN_CDP_PORT` overrides the default port (9333).

## Layout

```
liepin-automation/
├── SKILL.md
├── README.md
├── scripts/
│   ├── lpx.mjs                # CDP helpers: newTab / connect / click / attachBrowser
│   ├── lp_search.mjs          # keyword search → structured job list
│   ├── lp_job.mjs             # job page → metadata + apply-button state
│   ├── lp_attachments.mjs     # list / upload / delete attachment resumes
│   └── lp_chat_history.mjs    # open IM panel, dump chat + resume cards
└── references/
    └── api.md                 # endpoints, payload shapes, DOM notes
```

## Install as a Hermes skill

Copy the `liepin-automation/` folder into `~/.hermes/skills/` (or a profile's
`skills/` directory) — the folder name must match the `name:` in `SKILL.md`.

## Privacy

Everything here is desensitized: no names, accounts, companies, job IDs or
encrypted IDs. Real values are supplied at runtime by the caller.

## License

MIT

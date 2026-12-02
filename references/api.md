# Liepin (猎聘) API & payload reference

Observed via CDP network interception on a logged-in session. Treat these as
read-only observation notes — the endpoints are undocumented and may change.
All example values below are synthetic.

## Host

- API host: `https://api-c.liepin.com/api/<namespace>.<action>`
- Web: `https://www.liepin.com`, `https://c.liepin.com` (account / resume editor)
- OSS for attachments: `https://tdoss.liepin.com/o` + `accessPath`
- IM bundle: `https://concat.lietou-static.com/fe-im-pc/v6/js/remoteEntry.<hash>.js`
- Resume editor bundle: `https://concat.lietou-static.com/fe-www-pc/v6/js/view-resume-edit.<hash>.js`

## Resume APIs

| Action | Purpose | Notes |
|---|---|---|
| `com.liepin.cresume.get-resume-ids` | online resume id + integrity | `zhResIntegrity`, `defResIntegrity`, `resCompleteIntegrity` |
| `com.liepin.cresume.pc.guide-resume-attachment` | attachment metadata | returns `fileName`, `fileSize`, `fileUploadTime` (ms), `accessPath` |
| `com.liepin.cresume.attachment.save-attachment-resume` | upload attachment | used by the upload panel |
| `com.liepin.cresume.attachment.remove-attachment-resume` | delete attachment | param `encryAttachmentId`; raw fetch → `{"flag":0,"code":"-1400"}` |
| `com.liepin.cresume.attachment.sync-resume` | sync attachment into online resume | opt-in; do NOT use unless asked |
| `com.liepin.cresume.set-default-resume` | set default resume | — |
| `com.liepin.cresume.web-resume-detail` | full resume payload | includes `attachmentResumeList` |
| `com.liepin.cresume.get-res-audit-result` | parse/audit status | — |

### Attachment resume object (from React fiber `memoizedProps.attachmentResume`)

```jsonc
{
  "fileName": "<候选人>-简历-<目标岗位简称>",
  "encryAttachmentId": "<encryAttachmentId>",
  "accessPath": "/recruit-auth/resume/attachment-res/c/NCix....pdf?tk=...",
  "fileId": "/recruit-auth/resume/attachment-res/c/NCix....pdf",
  "fileSize": 187183                        // 示例值
}
```

The `.pdf` extension is **not** stored in `fileName` — the UI appends it.

### Deleting via the site bundle

The resume editor's webpack bundle exposes module `31656` with a method `pe`:

```js
const key = Object.keys(window).find(k => /webpackChunk/.test(k));
let req = null;
window[key].push([[Math.random()], {}, (x) => { req = x; }]);
const api = req(31656);
const res = await api.pe({ encryAttachmentId });
// res => { flag: 1, data: {}, ... }
```

Module id may change after a bundle deploy — re-derive it from
`view-resume-edit.<hash>.js` if `req(31656)` throws.

## IM / chat APIs

| Action | Purpose |
|---|---|
| `com.liepin.im.c.chat.chat-list` | full conversation for the thread |
| `com.liepin.im.c.chat.open-chat` | open/initialise a conversation |
| `com.liepin.im.c.chat.before-chat` | pre-send gate |
| `com.liepin.im.c.chat.job-preview` | job title/company/salary/HR of the thread |
| `com.liepin.im.c.chat.readed-msg` | mark read |
| `com.liepin.im.c.chat.unread-count` | badge count |
| `com.liepin.im.c.contact.get-single-user-info` | recruiter profile |
| `com.liepin.im.c.contact.my-contact-list-ext` | contact list |
| `com.liepin.im.c.exchangenew.top-buttons` | quick-action buttons in the chat header |

### chat-list response shape

```jsonc
{
  "flag": 1,
  "data": {
    "pageSize": 0,
    "list": [
      {
        "imId": "<imId>",
        "oppositeImId": "<oppositeImId>",
        "msgTime": 1796188806000,          // epoch MILLISECONDS (ms) — 示例值
        "payload": "<JSON string, see below>"
      }
    ]
  }
}
```

`payload` (stringified JSON):

```jsonc
{
  "bodies": [{ "msg": "...", "type": "txt" }],
  "ext": {
    "extType": 203,
    "extBody": {
      "bizType": "7",
      "bsData": {},
      "bizData": {
        "cardTitle": "这是我的简历，合适的话可以随时联系我～",
        "attachmentResume": {
          "content": "附件简历",
          "param": "{\"encodeAttachmentId\":\"...\",\"encodeAttachmentId4C\":\"...\",\"attachmentSign\":\"...\",\"userId\":\"...\"}"
        },
        "onlineResume": {
          "param": "{\"encodeResId\":\"...\",\"viewScene\":\"3\",\"userId\":\"...\"}"
        },
        "receiverReadFlag": "UNREAD",
        "revokeFlag": false,
        "title": "<候选人>的简历"
      }
    }
  },
  "push": "1"
}
```

### Message types (`extType`)

| extType | Meaning |
|---|---|
| 1 | plain text (a greeting you typed) |
| 200 | platform safety notice |
| 201 | job card (`bizData.jobTitle`, `jobCompany`, `jobId`, `jobSalary`, `jobDqName`) |
| 203 | resume card (`bizData.attachmentResume.param` + `bizData.onlineResume.param`) |
| 214 | promo card (优先沟通 / 简历代投) |

### Resume card semantics

Sending a resume from the chat panel produces an `extType 203` entry. The
`attachmentResume.param` identifies *which* attachment was sent
(`encodeAttachmentId`). To verify which PDF actually went out, map the
`encodeAttachmentId` back to the attachment list obtained from the resume
editor (see `lp_attachments.mjs list`).

The plain-text message "这是我的简历，合适的话可以随时联系我～" accompanies the
resume card and is generated by the site, not typed by the user.

## Job page DOM

```html
<a class="btn-minor disabled">已投递</a>   <!-- already applied -->
<a class="btn-main">继续聊</a>             <!-- chat open -->
<a class="btn-chat">继续聊</a>             <!-- chat open -->
```

- `已投递` + `继续聊` → an application exists; **there is no re-apply button**.
- Only `继续聊` → chat-only contact (no application yet).

Job detail data lives in the `com.liepin.im.c.chat.job-preview` response
(`jobId`, `jobCompany`, `jobSalary`, `jobDqName`, `reqEdu`, `reqWorkYear`).

## Resume editor

- Editor: `https://c.liepin.com/resume/edit`
- Upload panel (direct link): `https://c.liepin.com/resume/edit?editType=attachment&editId=`
- File input `accept`: `.pdf,.doc,.docx,.jpg,.jpeg,.png`, max 20 MB
- Attachment filename limit on Liepin: **20 characters** (enforced by the platform)
- Tip shown by the site: uploading an attachment authorises the platform to parse
  it into the online resume; attachments are sent to recruiters only when you
  apply / send a resume / agree to a recruiter's request.

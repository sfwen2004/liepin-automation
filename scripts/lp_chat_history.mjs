/**
 * lp_chat_history.mjs — open the Liepin IM panel on a job page and dump the
 * conversation (plain text + resume cards) with platform timestamps.
 *
 *   node lp_chat_history.mjs https://www.liepin.com/job/<jobId>.shtml
 *
 * The IM panel lives in a separate renderer process, so we attach at browser
 * level and intercept the chat-list API response.
 */
import { newTab, connect, waitForContent, attachBrowser } from './lpx.mjs';

const JOB = process.argv[2] || 'https://www.liepin.com/job/<jobId>.shtml';
const bodies = [];

const { bsend } = await attachBrowser({
  onResponse: (params, getBody) => {
    const u = params.response.url;
    if (/api-c\.liepin\.com/.test(u) && /chat-list/i.test(u)) {
      getBody().then((r) => bodies.push(String(r.body))).catch(() => {});
    }
  },
});

const t = await newTab(JOB);
const c = await connect(t.id);
await waitForContent(c, 400);

const buttons = await c.ev(`JSON.stringify([].slice.call(document.querySelectorAll('a.btn-main,a.btn-minor,a.btn-chat'))
  .map(function(e){return (e.innerText||'').trim();}))`);
console.log('BUTTONS:', buttons);

// Open the chat panel.
await c.ev(`(function(){
  var e=document.querySelector('a.btn-chat')||document.querySelector('a.btn-main');
  if(e) e.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window}));
  return 1;})()`);
await new Promise((r) => setTimeout(r, 10000));

if (!bodies.length) {
  console.log('NO CHAT DATA CAPTURED (panel may not have opened, or anti-bot blocked it)');
  process.exit(0);
}

for (const raw of bodies) {
  let j;
  try { j = JSON.parse(raw); } catch (e) { continue; }
  for (const it of (j.data?.list || [])) {
    let p;
    try { p = JSON.parse(it.payload); } catch (e) { continue; }
    for (const bd of (p.bodies || [])) {
      const ts = new Date(it.msgTime).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' });
      const biz = bd.ext?.extBody?.bizData;
      let extra = '';
      if (biz?.attachmentResume) {
        try {
          const pa = JSON.parse(biz.attachmentResume.param);
          extra = `  [附件简历 enc=${pa.encodeAttachmentId}]`;
        } catch (e) { /* ignore */ }
      }
      if (biz?.jobTitle) extra += `  [职位 ${biz.jobCompany}/${biz.jobTitle}]`;
      console.log(ts, '|', String(bd.msg).slice(0, 80), extra);
    }
  }
}
process.exit(0);

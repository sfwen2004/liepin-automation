/**
 * lp_job.mjs — read a Liepin job page: title, company, salary, and the
 * apply/chat button state (已投递 / 继续聊 / 聊一聊 / 立即投递).
 *
 *   node lp_job.mjs https://www.liepin.com/job/<id>.shtml
 *   node lp_job.mjs <id>            # bare job id is accepted
 */
import { newTab, connect, closeBlankTabs, waitForContent } from './lpx.mjs';

let arg = process.argv[2] || '';
const URL = /^https?:/.test(arg) ? arg : 'https://www.liepin.com/job/' + arg + '.shtml';

const EXTRACT = `(function(){
  function vis(e){ return e && e.offsetParent!==null; }
  var btns=[].slice.call(document.querySelectorAll('a[class*=btn],button[class*=btn],[class*=btn-]'))
    .filter(vis)
    .map(function(e){return {cls:(e.className||'').toString().slice(0,40), text:(e.innerText||'').trim().slice(0,20)};});
  var h1=document.querySelector('h1');
  var title=(h1&&h1.innerText||document.title||'').trim();
  var body=(document.body.innerText||'');
  function pick(re){ var m=body.match(re); return m?m[1]:''; }
  var applied=btns.some(function(b){return /已投递/.test(b.text);});
  var canApply=btns.some(function(b){return /投递|申请职位|立即投递/.test(b.text);});
  var canChat=btns.some(function(b){return /聊一聊|继续聊|立即沟通/.test(b.text);});
  return JSON.stringify({
    title:title,
    url:location.href,
    salary:pick(/(\\d+[-–]\\d+k(?:·\\d+薪)?)/),
    // meta line looks like: <城市>-<区>  <N>年以上  <学历>  招1人  今日更新
    meta:(body.match(/([\\u4e00-\\u9fa5]{2,6}-[\\u4e00-\\u9fa5]{2,8}区)\\s+([\\d-–\\u4e00-\\u9fa5年以上]+)\\s+([统招大专本科硕士博士高中]{1,8})/)||[]),
    exp:pick(/(\\d+[-–]\\d+年|\\d+年以上|经验不限|应届)/),
    edu:pick(/(统招本科|统招大专|博士|硕士|本科|大专|高中)/),
    company:pick(/公司名称[：:]\\s*([^\\n]{2,40})/) || pick(/([\\u4e00-\\u9fa5A-Za-z0-9()（）·]{2,30}(?:有限公司|股份|集团|中心|研究院))/),
    applied:applied, canApply:canApply, canChat:canChat,
    buttons:btns.slice(0,12)
  });
})()`;

export async function readJob(url) {
  await closeBlankTabs();
  const t = await newTab(url);
  const c = await connect(t.id);
  await waitForContent(c, 800);
  const raw = await c.ev(EXTRACT).catch(() => '{}');
  try { await fetch(`http://127.0.0.1:${process.env.LIEPIN_CDP_PORT || 9333}/json/close/${t.id}`); } catch (e) { /* ignore */ }
  return JSON.parse(raw || '{}');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const j = await readJob(URL);
  const m = j.meta || [];
  console.log('TITLE   :', j.title);
  console.log('COMPANY :', j.company);
  console.log('AREA    :', m[1] || '-', '| SALARY:', j.salary, '| EXP:', j.exp || m[2] || '-', '| EDU:', j.edu || m[3] || '-');
  console.log('STATE   : applied=' + j.applied, 'canApply=' + j.canApply, 'canChat=' + j.canChat);
  console.log('BUTTONS :', (j.buttons || []).map((b) => b.text).join(' | '));
  console.log('URL     :', j.url);
  process.exit(0);
}

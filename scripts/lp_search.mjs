/**
 * lp_search.mjs — Liepin keyword search → structured job list.
 *
 *   node lp_search.mjs 某某岗位
 *   node lp_search.mjs 某某岗位 --json      # pure JSON on stdout
 *   node lp_search.mjs 某某岗位 --limit 20
 *
 * Search URL: https://www.liepin.com/zhaopin/?key=<urlencoded keyword>
 * Job cards carry tracking query params; only the numeric job id is kept.
 */
import { newTab, connect, closeBlankTabs, waitForContent } from './lpx.mjs';

const KEYWORD = process.argv[2] || '';
const JSON_OUT = process.argv.includes('--json');
const li = process.argv.indexOf('--limit');
const LIMIT = li > -1 ? parseInt(process.argv[li + 1], 10) : 20;

const EXTRACT = `(function(limit){
  var as=[].slice.call(document.querySelectorAll('a[href*="/job/"]'));
  var seen={}, res=[];
  function pick(t, re){ var m=t.match(re); return m?m[1]:''; }
  as.forEach(function(a){
    var href=a.getAttribute('href')||'';
    var m=href.match(/\\/job\\/(\\d+)\\.shtml/);
    if(!m || seen[m[1]]) return;
    seen[m[1]]=1;
    var box=a.closest('[class*=Box],[class*=box],[class*=item],[class*=card],li')||a;
    var bt=(box.innerText||'').replace(/\\s+/g,' ').trim();
    var at=(a.innerText||'').replace(/\\s+/g,' ').trim();
    // title = anchor text minus the trailing meta words
    var title=at.split(/\\s*\\d+[-–]\\d+k/)[0].split(/【/)[0].trim();
    var area=pick(bt, /【([^】]+)】/);
    var salary=pick(bt, /(\\d+[-–]\\d+k(?:·\\d+薪)?)/);
    var exp=pick(bt, /(\\d+[-–]\\d+年|\\d+年以上|经验不限|应届)/);
    var edu=pick(bt, /(统招本科|统招大专|博士|硕士|本科|大专|高中)/);
    var scale=pick(bt, /(\\d+[-–]\\d+人|\\d+人以上)/);
    // company = the token right before the industry keyword
    var ind=pick(bt, /(电子\\/半导体\\/集成电路|汽车零部件及配件|文化艺术业|互联网|计算机|软件|整车制造|快速消费品|医疗设备)/);
    var company='';
    if(ind){
      var pre=bt.slice(0, bt.indexOf(ind)).trim();
      var toks=pre.split(/\\s+/);
      company=toks[toks.length-1]||'';
    }
    res.push({id:m[1], url:'https://www.liepin.com/job/'+m[1]+'.shtml',
      title:title, area:area, salary:salary, exp:exp, edu:edu,
      company:company, industry:ind, scale:scale, raw:bt.slice(0,160)});
  });
  return JSON.stringify(res.slice(0, limit));
})(${LIMIT})`;

export async function search(keyword, limit = LIMIT) {
  await closeBlankTabs();
  const url = 'https://www.liepin.com/zhaopin/?key=' + encodeURIComponent(keyword);
  const t = await newTab(url);
  const c = await connect(t.id);
  await waitForContent(c, 800);
  const raw = await c.ev(EXTRACT.replace('${LIMIT})', `${limit})`)).catch(() => '[]');
  try { await fetch(`http://127.0.0.1:${process.env.LIEPIN_CDP_PORT || 9333}/json/close/${t.id}`); } catch (e) { /* ignore */ }
  return JSON.parse(raw || '[]');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const rows = await search(KEYWORD, LIMIT);
  if (JSON_OUT) {
    console.log(JSON.stringify(rows, null, 2));
  } else {
    for (const r of rows) {
      console.log(`${r.id}  ${r.title}`);
      console.log(`     ${r.area || '-'} | ${r.salary || '-'} | ${r.exp || '-'} | ${r.edu || '-'}`);
      console.log(`     ${r.company || '-'} | ${r.industry || '-'} | ${r.scale || '-'}`);
      console.log(`     ${r.url}`);
    }
    console.log(`\n${rows.length} jobs`);
  }
  process.exit(0);
}

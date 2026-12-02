/**
 * lp_attachments.mjs — list / upload / delete Liepin 附件简历 (attachment resumes).
 *
 *   node lp_attachments.mjs list
 *   node lp_attachments.mjs upload /abs/path/a.pdf /abs/path/b.pdf
 *   node lp_attachments.mjs delete
 *
 * Note: Liepin rejects attachment filenames longer than 20 characters.
 */
import { newTab, connect, closeBlankTabs, waitForContent } from './lpx.mjs';

const EDIT_URL = 'https://c.liepin.com/resume/edit?editType=attachment&editId=';
const EDIT_LIST_URL = 'https://c.liepin.com/resume/edit';

const LIST_EXPR = `(function(){
  var out=[], seen={};
  [].slice.call(document.querySelectorAll('[class*=fileName]')).forEach(function(el){
    var k=Object.keys(el).find(function(x){return x.indexOf('__reactFiber')>=0||x.indexOf('__reactInternalInstance')>=0;});
    if(!k) return;
    var n=el[k], g=0;
    while(n && g++<40){
      var p=(n.memoizedProps)||{};
      if(p.attachmentResume && p.attachmentResume.fileName){
        var a=p.attachmentResume, kk=a.fileName;
        if(!seen[kk]){ seen[kk]=1; out.push({file:a.fileName, encry:a.encryAttachmentId, accessPath:a.accessPath}); }
        break;
      }
      n=n.return;
    }
  });
  return JSON.stringify(out);
})()`;

const DELETE_EXPR = `(async()=>{
  try{
    const key=Object.keys(window).find(function(k){return /webpackChunk/.test(k);});
    let req=null;
    window[key].push([[Math.random()],{},function(x){req=x;}]);
    const api=req(31656);
    const card=document.querySelector('[class*=attachmentCard]');
    if(!card) return 'NOCARD';
    const k=Object.keys(card).find(function(x){return x.indexOf('__reactInternalInstance')>=0;});
    let f=card[k],d=0,info=null;
    while(f&&d<80){const p=f.memoizedProps; if(p&&p.attachmentResume){info=p.attachmentResume;break;} f=f.return; d++;}
    if(!info) return 'NOINFO';
    const res=await api.pe({encryAttachmentId:info.encryAttachmentId});
    return info.fileName+' | flag='+(res&&res.flag)+' code='+(res&&res.code);
  }catch(e){return 'ERR '+e.message;}
})()`;

async function openEditor(url) {
  await closeBlankTabs();
  const t = await newTab(url);
  const c = await connect(t.id);
  await waitForContent(c, 500);
  return { t, c };
}

async function listAttachments() {
  const { t, c } = await openEditor(EDIT_LIST_URL);
  const raw = await c.ev(LIST_EXPR).catch(() => '[]');
  try { await fetch(`http://127.0.0.1:${process.env.LIEPIN_CDP_PORT || 9333}/json/close/${t.id}`); } catch (e) {}
  return JSON.parse(raw || '[]');
}

async function uploadOne(path) {
  const { t, c } = await openEditor(EDIT_URL);
  const hasPanel = await c.ev(`document.body.innerText.includes('点击上传或将文件拖拽至此处')`);
  if (!hasPanel) {
    console.log('  NO UPLOAD PANEL');
    try { await fetch(`http://127.0.0.1:${process.env.LIEPIN_CDP_PORT || 9333}/json/close/${t.id}`); } catch (e) {}
    return false;
  }
  const doc = await c.send('DOM.getDocument', { depth: -1, pierce: true });
  const q = await c.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: 'input[type=file]' });
  if (!q.nodeId) { console.log('  NO FILE INPUT'); return false; }
  await c.send('DOM.setFileInputFiles', { nodeId: q.nodeId, files: [path] });
  const set = await c.ev(`(function(){var i=document.querySelector('input[type=file]');
    return i?[].slice.call(i.files).map(function(f){return f.name;}).join(','):'none';})()`);
  console.log('  files set:', set);
  await c.sleep(15000); // upload + parse; the target may drop here
  return true;
}

async function deleteAll() {
  for (let i = 0; i < 6; i++) {
    await closeBlankTabs();
    const { t, c } = await openEditor(EDIT_LIST_URL);
    const r = await c.ev(DELETE_EXPR);
    console.log('  DEL:', String(r));
    try { await fetch(`http://127.0.0.1:${process.env.LIEPIN_CDP_PORT || 9333}/json/close/${t.id}`); } catch (e) {}
    if (String(r).startsWith('NOCARD')) break;
    await new Promise((res) => setTimeout(res, 1500));
  }
}

const cmd = process.argv[2] || 'list';
if (cmd === 'list') {
  console.log(JSON.stringify(await listAttachments(), null, 2));
} else if (cmd === 'upload') {
  for (const p of process.argv.slice(3)) {
    console.log('UPLOAD', p);
    await uploadOne(p);
  }
  console.log('NOW:', JSON.stringify(await listAttachments(), null, 2));
} else if (cmd === 'delete') {
  await deleteAll();
  console.log('NOW:', JSON.stringify(await listAttachments(), null, 2));
}
process.exit(0);

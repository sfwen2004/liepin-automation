/**
 * lpx.mjs — minimal CDP helpers for driving a visible Chrome (Liepin automation).
 *
 * Prereq: Chrome started with --remote-debugging-port=9333 and a real profile
 * the user has logged into.
 *   "/Applications/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing" \
 *     --remote-debugging-port=9333 --user-data-dir=/tmp/liepin-profile "https://www.liepin.com/"
 *
 * Usage:
 *   import { newTab, connect, clickAt, clickEl } from './lpx.mjs';
 *   const t = await newTab('https://www.liepin.com/job/123.shtml');
 *   const c = await connect(t.id);
 *   await c.sleep(3000);
 *   console.log(await c.ev('document.body.innerText.length'));
 */

export const PORT = process.env.LIEPIN_CDP_PORT || 9333;
export const BASE = `http://127.0.0.1:${PORT}`;

/** Create a NEW tab and return its target info. Always use this — never reuse about:blank. */
export async function newTab(url) {
  const r = await fetch(`${BASE}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' });
  return await r.json();
}

/** Close all blank tabs so they don't pile up and break page loads. */
export async function closeBlankTabs() {
  const list = await (await fetch(`${BASE}/json/list`)).json();
  const blanks = list.filter((t) => t.type === 'page' && t.url === 'about:blank');
  for (const b of blanks) {
    try { await fetch(`${BASE}/json/close/${b.id}`); } catch (e) { /* ignore */ }
  }
  return blanks.length;
}

/** Connect to a target by id. */
export async function connect(targetId) {
  const list = await (await fetch(`${BASE}/json/list`)).json();
  const page = list.find((t) => t.id === targetId);
  if (!page) throw new Error(`target ${targetId} not found (gone?)`);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  let id = 0;
  const pending = new Map();
  const reqs = [];
  const evs = [];
  const send = (m, p = {}) => new Promise((res, rej) => {
    const i = ++id; pending.set(i, { res, rej });
    ws.send(JSON.stringify({ id: i, method: m, params: p }));
  });
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.method === 'Page.fileChooserOpened') evs.push({ type: 'chooser', p: m.params });
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id); pending.delete(m.id);
      m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
    } else if (m.method === 'Network.requestWillBeSent') {
      reqs.push({ u: m.params.request.url, m: m.params.request.method, pd: m.params.request.postData });
    }
  };
  await new Promise((r) => { ws.onopen = r; });
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('DOM.enable');
  const ev = async (x) => {
    const r = await send('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true });
    return r.result?.value;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  return { send, ev, sleep, reqs, evs, ws, id: targetId };
}

/** Wait until the page has real content (or bail after ~24s). */
export async function waitForContent(c, minLen = 400, tries = 16) {
  for (let i = 0; i < tries; i++) {
    await c.sleep(1500);
    const len = await c.ev('document.body ? document.body.innerText.length : 0').catch(() => 0);
    if (len > minLen) return len;
  }
  return 0;
}

export async function clickAt(c, x, y) {
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1, buttons: 1 });
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1, buttons: 0 });
}

/** Click the nth element matching a CSS selector (real mouse events at its centre). */
export async function clickEl(c, sel, idx = 0) {
  const box = await c.ev(`(()=>{const els=[...document.querySelectorAll(${JSON.stringify(sel)})];
    const e=els[${idx}]; if(!e) return null;
    const r=e.getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height};})()`);
  if (!box) return null;
  await clickAt(c, box.x, box.y);
  return box;
}

/**
 * Attach at browser level so out-of-process targets (e.g. Liepin's IM panel
 * renderer) are caught. IMPORTANT: waitForDebuggerOnStart pauses the new target,
 * so Runtime.runIfWaitingForDebugger MUST be sent or the page stays blank.
 */
export async function attachBrowser({ onResponse } = {}) {
  const ver = await (await fetch(`${BASE}/json/version`)).json();
  const bws = new WebSocket(ver.webSocketDebuggerUrl);
  let bid = 0;
  const bpend = new Map();
  const sessions = new Map();
  const bsend = (m, p = {}, sessionId) => new Promise((res, rej) => {
    const i = ++bid; bpend.set(i, { res, rej });
    bws.send(JSON.stringify({ id: i, method: m, params: p, sessionId }));
  });
  bws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && bpend.has(m.id)) {
      const p = bpend.get(m.id); bpend.delete(m.id);
      m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result);
    } else if (m.method === 'Target.attachedToTarget') {
      const sid = m.params.sessionId;
      sessions.set(sid, m.params.targetInfo);
      bsend('Runtime.enable', {}, sid).catch(() => {});
      bsend('Network.enable', {}, sid).catch(() => {});
      bsend('Page.enable', {}, sid).catch(() => {});
      bsend('Runtime.runIfWaitingForDebugger', {}, sid).catch(() => {});
    } else if (m.method === 'Network.responseReceived' && onResponse) {
      onResponse(m.params, (sid) => bsend('Network.getResponseBody', { requestId: m.params.requestId }, sid));
    }
  };
  await new Promise((r) => { bws.onopen = r; });
  await bsend('Target.setDiscoverTargets', { discover: true });
  await bsend('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true });
  await new Promise((r) => setTimeout(r, 800));
  return { bws, bsend, sessions };
}

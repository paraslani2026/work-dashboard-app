/* Storage of the standalone dashboard.
   Everything lives in one file, data.json, in a PRIVATE GitHub repository. The page reads and writes it with a
   fine-grained token that stays on this device. Changes are kept on the device first, so nothing is lost offline,
   and they are sent to GitHub about a second later as a commit.
   window.Store offers the same small interface app.js was written for: doc(key).set / delete, collection(name).onSnapshot. */
(() => {
const FILE = 'data.json', API = 'https://api.github.com';
const get = (k, z) => { try { return JSON.parse(localStorage.getItem(k)) ?? z; } catch { return z; } };
const put = (k, v) => localStorage.setItem(k, JSON.stringify(v));
let cfg = get('wd-cfg', null), {docs, sha, mirror} = get('wd-cache', {docs:null, sha:null}), pending = get('wd-pending', {}), bases = get('wd-bases', {});
let subs = [], watch = () => {}, timer = 0, running = null, wrote = 0, state = {s:'idle', n:Object.keys(pending).length};

const tell = (s, extra) => { state = {s, n:Object.keys(pending).length, ...extra}; watch(state); };
const save = () => { put('wd-pending', pending); put('wd-bases', bases); put('wd-cache', {docs, sha, mirror}); };
const emit = only => { if (docs) for (const {c, cb} of subs) if (!only || only.has(c)) cb({docs:Object.keys(docs).filter(k => k.startsWith(c + '/')).map(k => ({id:k.slice(c.length + 1), data:() => docs[k]}))}); };
const apply = (base, p) => { const o = {...base}; for (const [k, v] of Object.entries(p)) if (v === null) delete o[k]; else o[k] = v; return o; };

/* what changed here is joined, field by field, with what the main dashboard or another device changed meanwhile.
   bases[k] is the item as it was before the change made here. The same field changed twice: the change made here stays. */
const eq = (a, b) => a === b || (!!a && !!b && typeof a === 'object' && typeof b === 'object' && Array.isArray(a) === Array.isArray(b) && Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => k in b && eq(a[k], b[k])));
const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const keyed = l => { if (!Array.isArray(l) || !l.every(obj)) return null; const m = new Map(l.map(x => [JSON.stringify(x.at || x.id || x.t || x), x])); return m.size === l.length ? m : null; };
const join = (b, mine, other, name) => { if (eq(mine, other) || eq(other, b)) return mine; if (eq(mine, b)) return other; if (mine === undefined) return other; if (other === undefined) return mine;
  if (obj(mine) && obj(other)) { const o = {}, z = obj(b) ? b : {}; for (const k of new Set([...Object.keys(mine), ...Object.keys(other)])) { const v = join(z[k], mine[k], other[k], k); if (v !== undefined) o[k] = v; } return o; }
  if (name === 'opts') return mine; /* the choices of a question are one whole */
  const m = keyed(mine), t = keyed(other), z = keyed(b ?? []); if (!m || !t || !z) return mine;
  const l = [...new Set([...m.keys(), ...t.keys()])].map(k => join(z.get(k), m.get(k), t.get(k))).filter(x => x !== undefined); return l.every(x => typeof x.at === 'string') ? l.sort((x, y) => x.at < y.at ? -1 : x.at > y.at ? 1 : 0) : l; };
const rebase = now => { for (const k of Object.keys(pending)) { if (pending[k] && k in bases && now[k]) pending[k] = join(bases[k] ?? undefined, pending[k], now[k]); bases[k] = now[k] ?? null; } };

const b64 = s => { const u = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < u.length; i += 32768) o += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(o); };
const unb64 = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));
/* one item per line, so that the history on GitHub shows which item changed */
/* mirror.at is set by the scheduled sync with the main dashboard; it is carried along untouched */
const text = d => '{' + (mirror ? '"mirror": ' + JSON.stringify(mirror) + ',\n' : '') + '"docs": {\n' + Object.keys(d).sort().map(k => JSON.stringify(k) + ': ' + JSON.stringify(d[k])).join(',\n') + '\n}}\n';
const parse = s => { const d = JSON.parse(s)?.docs; if (!d || typeof d !== 'object' || Array.isArray(d) || Object.entries(d).some(([k, v]) => !/^[a-z]+\/[^/]+$/.test(k) || !v || typeof v !== 'object')) throw {code:'shape'}; return d; };

const call = async (path, o = {}, c = cfg) => { let r;
  try { r = await fetch(`${API}/repos/${c.owner}/${c.repo}${path}`, {cache:'no-store', signal:AbortSignal.timeout(30000), ...o, headers:{Accept:'application/vnd.github+json', Authorization:'Bearer ' + c.token}}); }
  catch { throw {code:'offline'}; }
  if (r.ok) return r.json();
  throw {code:r.status === 401 ? 'token' : r.status === 409 || r.status === 422 ? 'conflict' : r.status === 404 ? 'missing' : r.status === 403 || r.status === 429 ? 'denied' : 'server', status:r.status}; };
const read = async (c = cfg) => { const f = await call('/contents/' + FILE, {}, c), body = f.content || (await call('/git/blobs/' + f.sha, {}, c)).content; const s = unb64(body); return {sha:f.sha, docs:parse(s), mirror:JSON.parse(s).mirror}; };

const take = r => { if (r.sha === sha && docs) return; sha = r.sha; mirror = r.mirror; rebase(r.docs); docs = apply(r.docs, pending); save(); emit(); };
/* the file's sha guards every write: if another device saved first, GitHub refuses, and we join the changes and try again */
const sync = async pull => { for (let i = 0; i < 5; i++) {
    if (pull || !docs) { try { take(await read()); } catch (e) { if (e.code !== 'missing') throw e; await call(''); if (sha) throw {code:'gone'}; docs ??= {}; save(); emit(); } pull = false; }
    const sent = {...pending}, keys = Object.keys(sent); if (!keys.length) return;
    try { const r = await call('/contents/' + FILE, {method:'PUT', body:JSON.stringify({message:keys.length === 1 ? 'Update ' + keys[0] : `Update ${keys.length} items`, content:b64(text(docs)), ...(sha ? {sha} : {})})});
      sha = r.content.sha; wrote = Date.now(); for (const k of keys) { if (pending[k] === sent[k]) { delete pending[k]; delete bases[k]; } else bases[k] = sent[k]; } save(); if (!Object.keys(pending).length) return; }
    catch (e) { if (e.code !== 'conflict') throw e; await new Promise(r => setTimeout(r, 300 * (i + 1))); pull = true; } }
  throw {code:'server'}; };
const run = pull => { if (!cfg) return Promise.resolve(); if (pull && Date.now() - wrote < 10000) pull = false; /* right after a write, GitHub may still answer with the older file */ clearTimeout(timer); if (running) return running.then(() => Object.keys(pending).length && state.s !== 'error' ? run(false) : undefined); tell('busy');
  return running = sync(pull).then(() => { running = null; tell('ok'); }, e => { running = null; tell('error', {code:e?.code || 'server'}); if (['offline', 'server'].includes(state.code)) timer = setTimeout(() => run(false), 30000); }); };
const change = (k, v) => { if (!(k in pending)) bases[k] = docs?.[k] ?? null; docs = apply(docs || {}, {[k]:v}); pending[k] = v; save(); tell('wait'); clearTimeout(timer); timer = setTimeout(() => run(false), 1200); };

addEventListener('online', () => run(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (Object.keys(pending).length) run(false); } else run(true); });
setInterval(() => { if (!document.hidden) run(true); }, 120000);

window.Store = {
  get ready() { return !!cfg; }, get cfg() { return cfg && {owner:cfg.owner, repo:cfg.repo}; }, get state() { return state; }, get copiedAt() { return mirror?.at || ''; },
  doc: k => ({set:async v => change(k, v), delete:async () => change(k, null)}),
  collection: c => ({onSnapshot:cb => { subs.push({c, cb}); emit(new Set([c])); }}),
  onState: f => { watch = f; f(state); },
  pull: () => run(true),
  /* checks the token and the repository before anything is kept; a public repository is refused, because the data is personal */
  connect: async c => { const r = await call('', {}, c); if (!r.private) throw {code:'public'}; if (r.permissions && !r.permissions.push) throw {code:'readonly'};
    let got = null; try { got = await read(c); } catch (e) { if (e.code !== 'missing') throw e; }
    const same = cfg && cfg.owner === c.owner && cfg.repo === c.repo; if (!same) { pending = {}; bases = {}; docs = null; sha = null; mirror = undefined; }
    cfg = c; put('wd-cfg', cfg); if (got) take(got); else { docs ??= {}; save(); emit(); } await run(false); },
  backup: () => text(docs || {}),
  /* replaces everything with a backup file */
  restore: s => { const d = parse(s), old = docs || {}; bases = {}; for (const k of Object.keys(old)) if (!(k in d)) pending[k] = null; for (const k in d) if (JSON.stringify(old[k]) !== JSON.stringify(d[k])) pending[k] = d[k]; docs = d; save(); emit(); return run(false); },
  leave: () => { for (const k of ['wd-cfg', 'wd-cache', 'wd-pending', 'wd-bases']) localStorage.removeItem(k);
    const end = () => location.reload(); try { const r = indexedDB.deleteDatabase('wd-files'); r.onsuccess = r.onerror = r.onblocked = end; } catch { end(); } /* the project files that backup.html kept here */ }
};
})();

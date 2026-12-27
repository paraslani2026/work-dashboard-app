/* A read-only view of the PRIVATE repository that holds the backups of all projects. It works without Claude.
   It uses the connection that store.js keeps on this device (wd-cfg) and talks only to api.github.com.
   Which projects exist and where their files are is in tools/backup-map.json of the private repository, never here.
   Names and contents of files are put on the page as text, never as HTML: this site holds the key to the repository. */
(() => {
const API = 'https://api.github.com', $ = id => document.getElementById(id), main = $('main');
const cfg = (() => { try { return JSON.parse(localStorage.getItem('wd-cfg')); } catch { return null; } })();
const fa = x => String(x).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[d]).replace('.', '٫');
const h = (tag, o = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(o)) if (v === false || v == null) continue; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'cls') e.className = v; else e.setAttribute(k, v === true ? '' : v); e.append(...kids.flat(9).filter(x => x != null && x !== false)); return e; };
const day = (d, t) => new Intl.DateTimeFormat('fa-IR-u-ca-persian', {day:'numeric', month:'long', ...(t ? {hour:'2-digit', minute:'2-digit', hourCycle:'h23'} : {})}).format(new Date(d));
const size = n => n > 1e6 ? fa((n / 1e6).toFixed(1)) + ' مگابایت' : fa(Math.max(1, Math.round(n / 1e3))) + ' کیلوبایت';
const ext = p => (/\.([a-z0-9]+)$/i.exec(p)?.[1] || '').toLowerCase(), base = p => p.split('/').pop();
const IMG = {png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', gif:'image/gif', webp:'image/webp', svg:'image/svg+xml'};
const TXT = 'txt json js mjs css py sh csv ts tsx jsx php sql yml yaml toml xml'.split(' ');

/* ---- kept on this device ---- */
const NAME = 'wd-files', done = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
let dbp; const db = () => dbp ??= new Promise((ok, no) => { const r = indexedDB.open(NAME, 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const kv = async (mode, f) => done(f((await db()).transaction('f', mode).objectStore('f')));
const load = k => kv('readonly', s => s.get(k)).catch(() => undefined), keep = (k, v) => kv('readwrite', s => s.put(v, k)), keys = () => kv('readonly', s => s.getAllKeys()).catch(() => []), drop = k => kv('readwrite', s => s.delete(k)).catch(() => {});

/* ---- GitHub ---- */
const call = async (path, raw) => { let r;
  try { r = await fetch(`${API}/repos/${cfg.owner}/${cfg.repo}${path}`, {cache:'no-store', signal:AbortSignal.timeout(60000), headers:{Accept:raw ? 'application/vnd.github.raw' : 'application/vnd.github+json', Authorization:'Bearer ' + cfg.token}}); }
  catch { throw {code:'offline'}; }
  if (!r.ok) throw {code:r.status === 401 ? 'token' : r.status === 404 ? 'missing' : 'server'};
  return raw ? r.arrayBuffer() : r.json(); };
let tree = null, files = new Map(), map = null, docs = {}, copied = '', stale = '', problem = '';
const blob = async p => { const f = files.get(p); if (!f) throw {code:'missing'}; let b = await load(f.sha); if (!b) { b = await call('/git/blobs/' + f.sha, true); await keep(f.sha, b).catch(() => {}); } return b; };
const text = async p => new TextDecoder().decode(await blob(p));
const start = async () => { const id = cfg.owner + '/' + cfg.repo, old = await load('tree');
  if (old && old.id !== id) for (const k of await keys()) await drop(k);
  try { const t = await call('/git/trees/HEAD?recursive=1'); tree = {id, at:new Date().toISOString(), l:t.tree.filter(x => x.type === 'blob').map(x => ({p:x.path, sha:x.sha, n:x.size}))}; await keep('tree', tree).catch(() => {}); }
  catch (e) { if (!old || old.id !== id) throw e; tree = old; stale = old.at; problem = e.code; }
  files = new Map(tree.l.map(x => [x.p, x]));
  const [m, d] = await Promise.all([text('tools/backup-map.json'), text('data.json')]); map = JSON.parse(m); const j = JSON.parse(d); docs = j.docs; copied = j.mirror?.at || ''; };

/* ---- Markdown, built from text nodes ---- */
const go = (from, u) => { if (/^(https?:|mailto:)/i.test(u)) return {href:u, target:'_blank', rel:'noopener noreferrer'}; if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return null; if (u.startsWith('#')) return null;
  let p; try { p = decodeURIComponent(new URL(u.replace(/[?#].*$/, ''), 'https://x/' + from.split('/').map(encodeURIComponent).join('/')).pathname.slice(1)); } catch { return null; }
  return files.has(p) ? {href:'#f/' + encodeURIComponent(p)} : tree.l.some(x => x.p.startsWith(p.replace(/\/?$/, '/'))) ? {href:'#d/' + encodeURIComponent(p.replace(/\/?$/, '/'))} : null; };
const inline = (s, from) => { const out = [], re = /`([^`]+)`|(!?)\[((?:[^[\]]|\[[^\]]*\])*)\]\((?:<([^>]+)>|([^)\s]+))(?:\s+"[^"]*")?\)|\*\*(.+?)\*\*|(?<![\w*])[*_](\S(?:.*?\S)?)[*_](?![\w*])|<(https?:[^>\s]+)>|<br\s*\/?>|\\([\\`*_[\]()#|~<>-])/g; let i = 0, m;
  while ((m = re.exec(s))) { if (m.index > i) out.push(s.slice(i, m.index)); i = re.lastIndex; const u = m[4] || m[5];
    if (m[1]) out.push(h('code', {}, m[1])); else if (u && m[2]) { const g = go(from, u), p = g?.href.startsWith('#f/') && decodeURIComponent(g.href.slice(3)); out.push(p ? picture(p, m[3]) : m[3]); }
    else if (u) { const g = go(from, u); out.push(g ? h('a', g, inline(m[3], from)) : h('span', {}, inline(m[3], from))); }
    else if (m[6]) out.push(h('strong', {}, inline(m[6], from))); else if (m[7]) out.push(h('em', {}, inline(m[7], from))); else if (m[8]) out.push(h('a', {href:m[8], target:'_blank', rel:'noopener noreferrer'}, m[8])); else if (m[9]) out.push(m[9]); else out.push(h('br')); }
  if (i < s.length) out.push(s.slice(i)); return out; };
const cells = l => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map(x => x.trim());
const LI = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const list = (L, from) => { const root = [], st = []; let last = null;
  for (const l of L) { const m = LI.exec(l); if (!m) { last?.append(' ', ...inline(l.trim(), from)); continue; } const n = m[1].replace(/\t/g, '    ').length;
    while (st.length && n < st.at(-1).n) st.pop();
    if (!st.length || n > st.at(-1).n) { const el = h(/\d/.test(m[2]) ? 'ol' : 'ul', /\d/.test(m[2]) ? {start:parseInt(m[2])} : {}); if (st.length && last) last.append(el); else root.push(el); st.push({n, el}); }
    const box = /^\[([ xX])\]\s+(.*)$/.exec(m[3]); last = h('li', {dir:'auto'}, box ? (box[1] === ' ' ? '☐ ' : '☑ ') : '', inline(box ? box[2] : m[3], from)); st.at(-1).el.append(last); }
  return root; };
const md = (s, from) => { const L = s.replace(/\r/g, '').replace(/<!--[\s\S]*?-->/g, '').split('\n').filter(l => !/^\s*<\/?(div|details|summary|p|center)[^>]*>\s*$/i.test(l)), out = []; let i = 0;
  const block = l => !l.trim() || /^\s*(#{1,6}\s|```|>|\||---+\s*$|\*\*\*+\s*$)/.test(l) || LI.test(l);
  while (i < L.length) { const l = L[i]; let m;
    if (!l.trim()) { i++; continue; }
    if (/^\s*```/.test(l)) { const a = []; for (i++; i < L.length && !/^\s*```/.test(L[i]); i++) a.push(L[i]); i++; out.push(h('pre', {dir:'auto'}, a.join('\n'))); continue; }
    if ((m = /^\s*(#{1,6})\s+(.*?)\s*#*$/.exec(l))) { out.push(h('h' + Math.min(4, Math.max(2, m[1].length)), {dir:'auto'}, inline(m[2], from))); i++; continue; }
    if (/^\s*(---+|\*\*\*+)\s*$/.test(l)) { out.push(h('hr')); i++; continue; }
    if (/^\s*\|/.test(l) || (l.includes('|') && /^\s*:?-{2,}.*\|/.test(L[i + 1] || ''))) { const a = []; while (i < L.length && L[i].includes('|')) a.push(L[i++]); const sep = /^[\s|:-]+$/.test(a[1] || ''), row = (r, t) => h('tr', {}, cells(r).map(c => h(t, {dir:'auto'}, inline(c.replace(/\\\|/g, '|'), from))));
      out.push(h('div', {cls:'scroll', tabindex:'0'}, h('table', {}, sep && h('thead', {}, row(a[0], 'th')), h('tbody', {}, (sep ? a.slice(2) : a).map(r => row(r, 'td')))))); continue; }
    if (/^\s*>/.test(l)) { const a = []; while (i < L.length && /^\s*>/.test(L[i])) a.push(L[i++].replace(/^\s*>\s?/, '')); out.push(h('blockquote', {dir:'auto'}, md(a.join('\n'), from))); continue; }
    if (LI.test(l)) { const a = []; while (i < L.length && (LI.test(L[i]) || (/^\s+\S/.test(L[i]) && !/^\s*(```|\|)/.test(L[i])) || (!L[i].trim() && LI.test(L[i + 1] || '')))) { if (L[i].trim()) a.push(L[i]); i++; } out.push(...list(a, from)); continue; }
    const a = [l]; for (i++; i < L.length && !block(L[i]); i++) a.push(L[i]); out.push(h('p', {dir:'auto'}, inline(a.join('\n'), from))); }
  return out; };

/* ---- parts of the page ---- */
let urls = []; const url = (b, type) => { const u = URL.createObjectURL(new Blob([b], {type})); urls.push(u); return u; };
const picture = (p, alt) => { const i = h('img', {alt:alt || base(p)}); blob(p).then(b => { i.src = url(b, IMG[ext(p)] || 'image/png'); }, () => i.replaceWith(h('span', {cls:'mute'}, `تصویر «${alt || base(p)}» باز نشد.`))); return i; };
const say = e => ({offline:'اینترنت یا گیت‌هاب در دسترس نیست و این فایل روی این دستگاه نگه داشته نشده.', token:'رمز گیت‌هاب تمام شده یا پاک شده است. در داشبورد، رمز تازه را وارد کن.', missing:'این فایل در پشتیبان پیدا نشد.'})[e?.code] || 'باز نشد. کمی بعد دوباره امتحان کن.';
const fileList = l => h('ul', {cls:'files'}, l.map(x => h('li', {}, h('a', {href:'#f/' + encodeURIComponent(x.p)}, h('span', {dir:'auto'}, base(x.p)), h('span', {cls:'mute'}, size(x.n))))));
const folders = (l, cut) => { const g = new Map(); for (const x of l) { const d = x.p.slice(0, x.p.lastIndexOf('/') + 1); g.has(d) ? g.get(d).push(x) : g.set(d, [x]); }
  return h('div', {cls:'panel'}, [...g].map(([d, a]) => h('details', {open:g.size === 1}, h('summary', {}, h('span', {dir:'auto'}, (cut && d.startsWith(cut) ? d.slice(cut.length) : d) || 'فایل‌ها', ' ', h('span', {cls:'mute'}, `(${fa(a.length)})`))), fileList(a)))); };
const of = p => tree.l.filter(x => p.paths.some(q => q.endsWith('/') ? x.p.startsWith(q) : x.p === q));
const open = p => Object.entries(docs).filter(([k, t]) => k.startsWith('tasks/') && p.dash.includes(t.project) && !t.sug && !['done', 'later'].includes(t.status)).map(x => x[1]).sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : (a.pri || 9) - (b.pri || 9));
const who = t => t.whoX || docs['people/' + t.who]?.name || '';
const line = t => [t.due ? day(t.due + 'T12:00') : 'بدون تاریخ', t.est ? fa(t.est) + ' ساعت' : '', who(t)].filter(Boolean).join('، ');
const checked = async p => { let at = ''; for (const s of p.state) { try { at = JSON.parse(await text(`tools/backup-state/${s}.json`)).checked || at; } catch {} }
  if (!at && p.main[0]) { const q = p.paths.find(x => tree.l.some(f => f.p.startsWith(x))) || p.main[0]; at = await load('at:' + q) || ''; if (!stale) try { at = (await call(`/commits?per_page=1&path=${encodeURIComponent(q)}`))[0]?.commit.committer.date || at; await keep('at:' + q, at); } catch {} }
  return at; };
const fresh = p => { const e = h('span', {cls:'mute'}, ''); checked(p).then(at => { if (!at) return; const n = Math.floor((Date.now() - new Date(at)) / 864e5); e.textContent = p.state.length ? `فایل‌ها تا ${day(at, true)}${n > 2 ? `، ${fa(n)} روز پیش` : ''}` : `پرونده تا ${day(at)}`; }); return e; };

/* ---- pages ---- */
const home = () => { const q = h('input', {type:'search', placeholder:'جست‌وجوی نام فایل', 'aria-label':'جست‌وجوی نام فایل'}), hits = h('div', {'aria-live':'polite'}), cards = h('ul', {cls:'cards'}, map.projects.map((p, i) => h('li', {}, h('a', {href:'#p/' + i}, h('b', {}, p.name), h('span', {cls:'mute'}, `${fa(open(p).length)} کار باز، ${fa(of(p).length + p.main.filter(x => files.has(x)).length)} فایل`), h('br'), fresh(p)))));
  q.addEventListener('input', () => { const s = q.value.trim().toLowerCase(), l = s ? tree.l.filter(x => x.p.toLowerCase().includes(s) && !x.p.startsWith('tools/')).slice(0, 60) : []; cards.hidden = !!s; hits.replaceChildren(...(s ? [l.length ? h('div', {cls:'panel'}, fileList(l)) : h('p', {}, 'فایلی با این نام نیست.')] : [])); });
  show('پشتیبان پروژه‌ها', './', stale && h('p', {cls:'warn'}, `${problem === 'token' ? 'رمز گیت‌هاب تمام شده است.' : 'گیت‌هاب در دسترس نیست.'} نسخهٔ ${day(stale, true)} را می‌بینی که روی این دستگاه مانده.`),
    copied && h('p', {cls:'mute'}, `کارها تا ${day(copied, true)}`),
    files.has(map.guide) && h('p', {}, h('a', {href:'#f/' + encodeURIComponent(map.guide)}, 'Claude در دسترس نیست؟ راهنما را بخوان')), h('div', {cls:'row'}, q), hits, cards, offline()); };
const offline = () => { const total = tree.l.reduce((a, x) => a + x.n, 0), note = h('p', {cls:'mute', role:'status'}), b = h('button', {type:'button'}, 'نگه داشتن روی این دستگاه'), del = h('button', {type:'button'}, 'پاک کردن از این دستگاه');
  const count = async () => { const k = new Set(await keys()), n = tree.l.filter(x => k.has(x.sha)).length, at = await load('kept'); note.textContent = n === tree.l.length ? `همهٔ ${fa(n)} فایل روی این دستگاه است${at ? `، از ${day(at, true)}` : ''}.` : `${fa(n)} از ${fa(tree.l.length)} فایل روی این دستگاه است. همه با هم ${size(total)} است.`; del.hidden = n < 9; b.hidden = n === tree.l.length; };
  b.addEventListener('click', async () => { b.disabled = true; navigator.storage?.persist?.().catch(() => {}); const k = new Set(await keys()), todo = tree.l.filter(x => !k.has(x.sha)); let n = 0, bad = null;
    await Promise.all(Array.from({length:5}, async () => { while (todo.length && !bad) { const x = todo.pop(); try { await keep(x.sha, await call('/git/blobs/' + x.sha, true)); note.textContent = `${fa(++n)} فایل رسید، ${fa(todo.length)} مانده`; } catch (e) { bad = e; } } }));
    b.disabled = false; if (bad) { note.textContent = bad.code ? 'اتصال قطع شد. دوباره بزن تا از همین‌جا ادامه دهد.' : 'جای خالی این دستگاه کافی نیست.'; return; }
    const now = new Set(tree.l.map(x => x.sha)); for (const x of await keys()) if (/^[0-9a-f]{40}$/.test(x) && !now.has(x)) await drop(x); await keep('kept', new Date().toISOString()); count(); });
  del.addEventListener('click', async () => { for (const x of await keys()) if (x !== 'tree') await drop(x); count(); });
  count(); return h('section', {}, h('h2', {}, 'بدون اینترنت و بدون گیت‌هاب'), h('p', {}, 'همهٔ فایل‌ها را یک بار روی این دستگاه بگیر تا اگر گیت‌هاب هم باز نشد، در دسترس باشند.'), note, h('div', {cls:'row'}, b, del, h('a', {cls:'btn', href:`https://github.com/${cfg.owner}/${cfg.repo}/archive/HEAD.zip`, target:'_blank', rel:'noopener noreferrer'}, 'دانلود همه، ZIP'))); };
const project = i => { const p = map.projects[i]; if (!p) return home(); const t = open(p), l = of(p), rec = p.main.filter(x => files.has(x)), goal = p.dash.map(d => docs['projects/' + d]?.goal).filter(Boolean);
  const read = fileList(rec.map(x => files.get(x)));
  read.querySelectorAll('a span:first-child').forEach((e, n) => { e.textContent = map.labels?.[rec[n]] || 'هدف، روند و تصمیم‌ها'; });
  show(p.name, '#', goal.map(g => h('p', {}, g)), h('p', {}, fresh(p)), rec.length > 0 && h('div', {cls:'panel'}, read), h('div', {cls:'row'}, h('a', {cls:'btn', href:'#a/' + i}, 'متن برای هوش مصنوعی دیگر')),
    h('h2', {}, `${fa(t.length)} کار باز`), t.length > 0 && h('div', {cls:'panel'}, h('ul', {cls:'tasks'}, t.map(x => h('li', {}, x.title, h('span', {cls:'mute'}, line(x)))))), l.length > 0 && [h('h2', {}, 'سندها و فایل‌ها'), folders(l)]); };
const handover = async i => { const p = map.projects[i]; if (!p) return home(); const rec = p.main.find(x => files.has(x)); let r = ''; if (rec) try { r = (await text(rec)).replace(/<\/?div[^>]*>/g, '').replace(/\[([^\]]+)\]\((?!https?:)[^)]*\)/g, '$1').trim(); } catch (e) { r = say(e); }
  const t = open(p), box = h('textarea', {'aria-label':'متن آماده', dir:'rtl'}), ok = h('span', {role:'status', cls:'mute'});
  box.value = [`من روی پروژهٔ «${p.name}» کار می‌کنم. این پرونده و کارهای باز آن است. به فارسی ساده جواب بده، چیزی را که در متن نیست از خودت نساز، و اگر لازم بود بپرس.`, r && '--- پرونده ---\n' + r, `--- کارهای باز ---\n${t.map(x => `- ${x.title} (${line(x)})${x.note ? '\n  ' + x.note.replace(/\n/g, '\n  ') : ''}`).join('\n') || 'ندارد'}`, '--- کاری که الان می‌خواهم ---\n'].filter(Boolean).join('\n\n');
  show('متن برای هوش مصنوعی دیگر', '#p/' + i, h('p', {}, 'این متن را کپی کن، در برنامهٔ دیگری بچسبان و آخرش بنویس چه می‌خواهی. پیش از آن، نام‌ها و مبلغ‌هایی را که نباید بیرون برود از همین‌جا پاک کن.'), box, h('div', {cls:'row'}, h('button', {type:'button', cls:'main', onclick:async () => { try { await navigator.clipboard.writeText(box.value); ok.textContent = 'کپی شد.'; } catch { box.focus(); box.select(); ok.textContent = 'خودت کپی کن؛ متن انتخاب شده است.'; } }}, 'کپی متن'), ok)); };
const folder = d => show(d.split('/').at(-2) || d, '#', folders(tree.l.filter(x => x.p.startsWith(d)), d));
const home4 = p => { const i = map.projects.findIndex(x => x.main.includes(p) || x.paths.some(q => q.endsWith('/') ? p.startsWith(q) : p === q)); return i < 0 ? '#' : '#p/' + i; };
const file = async p => { const e = ext(p), at = home4(p); show(base(p), at, h('p', {cls:'mute', role:'status'}, 'در حال باز کردن…')); const here = location.hash; let b; try { b = await blob(p); } catch (x) { if (location.hash === here) show(base(p), at, h('p', {cls:'warn'}, say(x))); return; }
  if (location.hash !== here) return; const get = h('div', {cls:'row'}, h('a', {cls:'btn', href:url(b, IMG[e] || (e === 'pdf' ? 'application/pdf' : 'application/octet-stream')), download:base(p)}, 'دانلود')), s = () => new TextDecoder().decode(b);
  if (e === 'md') { const body = md(s(), p); if (/^H[12]$/.test(body[0]?.tagName)) { const t = body.shift().textContent; show(t, at, h('article', {cls:'md'}, body), get); } else show(base(p), at, h('article', {cls:'md'}, body), get); }
  else if (IMG[e]) show(base(p), at, picture(p), get);
  else if (e === 'html') { const f = h('iframe', {cls:'view', title:base(p), src:'viewer.html'}); addEventListener('message', function on(m) { if (m.source !== f.contentWindow || m.origin !== location.origin || m.data !== 'viewer-ready') return; removeEventListener('message', on); f.contentWindow.postMessage({html:s()}, location.origin); }); show(base(p), at, h('p', {cls:'mute'}, 'صفحهٔ ذخیره‌شده است. بخش‌هایی که اینترنت یا فایل کناری می‌خواهند کار نمی‌کنند.'), f, get); }
  else if (TXT.includes(e) && b.byteLength < 4e5) show(base(p), at, h('pre', {}, s()), get);
  else show(base(p), at, h('p', {}, `این فایل (${size(b.byteLength)}) را دانلود کن تا با برنامهٔ خودش باز شود.`), get); };
const show = (t, back, ...kids) => { $('title').textContent = t; document.title = t; const b = $('back'); b.href = back; b.textContent = back === './' ? 'داشبورد' : back === '#' ? 'همهٔ پروژه‌ها' : 'برگشت'; main.replaceChildren(...kids.flat(9).filter(Boolean)); };
const route = first => { urls.splice(0).forEach(u => URL.revokeObjectURL(u)); const [, k, v] = /^#([pfda])\/(.*)$/.exec(location.hash) || []; let a = ''; try { a = decodeURIComponent(v || ''); } catch {} scrollTo(0, 0); (k === 'p' ? project : k === 'a' ? handover : k === 'f' ? file : k === 'd' ? folder : home)(a); if (first !== true) $('title').focus(); };

if (!cfg?.token) { indexedDB.deleteDatabase(NAME); show('پشتیبان پروژه‌ها', './', h('p', {}, 'اول در داشبورد، گیت‌هاب را وصل کن. بعد همین صفحه با همان رمز باز می‌شود.'), h('div', {cls:'row'}, h('a', {cls:'btn', href:'./'}, 'رفتن به داشبورد'))); return; }
if ('serviceWorker' in navigator) { navigator.serviceWorker.register('sw.js').catch(() => {}); const own = () => ['backup.html', 'backup.css', 'backup.js', 'font.css', 'viewer.html', './', 'store.js', 'app.js', 'style.css'].forEach(u => fetch(u).catch(() => {})); /* sw.js keeps what passes through it */ navigator.serviceWorker.controller ? own() : navigator.serviceWorker.addEventListener('controllerchange', own, {once:true}); }
start().then(() => { addEventListener('hashchange', route); route(true); }, e => show('پشتیبان پروژه‌ها', './', h('p', {cls:'warn'}, e?.code === 'missing' ? 'پشتیبان در این مخزن پیدا نشد.' : e?.code === 'offline' ? 'اینترنت یا گیت‌هاب در دسترس نیست و هنوز چیزی روی این دستگاه نگه داشته نشده.' : say(e)), h('div', {cls:'row'}, h('button', {type:'button', onclick:() => location.reload()}, 'دوباره'))));
})();

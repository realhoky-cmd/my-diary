/* 폰 안 저장소. 모든 글과 사진은 이 기기의 IndexedDB에만 있고, 밖으로 보내는 코드는 없다.
   docs  key "entries/{id}" 등 → 문서,  media  key id → {buf, type} */
(() => {
const COLS = ['entries', 'journals', 'meds', 'medlog'];
const uid = () => [...crypto.getRandomValues(new Uint8Array(15))].map(b => (b % 36).toString(36)).join('');
const open = new Promise((ok, no) => { const r = indexedDB.open('my-diary', 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('docs'); r.result.createObjectStore('media'); };
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
open.catch(() => {});
const tx = async (stores, mode, fn) => { const d = await open; return new Promise((ok, no) => { const t = d.transaction(stores, mode); let out;
  t.oncomplete = () => ok(out?.result); t.onabort = t.onerror = () => no(wrap(t.error)); out = fn(t); }); };
const wrap = e => e?.name === 'QuotaExceededError' ? {code:'quota_exceeded'} : (e || {code:'unavailable'});
const copy = v => JSON.parse(JSON.stringify(v));

const cache = new Map(), subs = [];
const load = tx(['docs'], 'readonly', t => { t.objectStore('docs').openCursor().onsuccess = e => { const c = e.target.result; if (c) { cache.set(c.key, c.value); c.continue(); } }; });
load.catch(() => {});
const snap = col => ({docs:[...cache].filter(([k]) => k.startsWith(col + '/')).map(([k, v]) => ({id:k.slice(col.length + 1), data:() => copy(v)})), metadata:{fromCache:false}});
const emit = cols => subs.forEach(s => cols.includes(s.col) && s.f(snap(s.col)));
const put = async (path, data) => { await load; const v = {...copy(data), updatedAt:new Date().toISOString()};
  await tx(['docs'], 'readwrite', t => t.objectStore('docs').put(v, path)); cache.set(path, v); emit([path.split('/')[0]]); };
const doc = path => ({id:path.split('/')[1], set:d => put(path, d),
  update:async p => { await load; if (!cache.has(path)) throw {code:'not_found'}; return put(path, {...cache.get(path), ...p}); },
  delete:async () => { await load; await tx(['docs'], 'readwrite', t => t.objectStore('docs').delete(path)); cache.delete(path); emit([path.split('/')[0]]); }});
const db = {doc, collection:col => ({doc:id => doc(`${col}/${id || uid()}`), add:d => put(`${col}/${uid()}`, d),
  onSnapshot:(f, bad) => { load.then(() => { subs.push({col, f}); f(snap(col)); }, e => bad?.(e)); }})};

const urls = new Map();
const getMedia = id => tx(['media'], 'readonly', t => t.objectStore('media').get(id));
const url = id => { if (!urls.has(id)) urls.set(id, getMedia(id).then(m => m ? URL.createObjectURL(new Blob([m.buf], {type:m.type})) : '')); return urls.get(id); };
const assets = {
  upload:async b => { const id = uid(), type = b.type || 'application/octet-stream', buf = await b.arrayBuffer(); await tx(['media'], 'readwrite', t => t.objectStore('media').put({buf, type}, id)); return {id, contentType:type}; },
  delete:async id => { await tx(['media'], 'readwrite', t => t.objectStore('media').delete(id)); const u = urls.get(id); urls.delete(id); if (u) URL.revokeObjectURL(await u); }};

/* ---------- 백업: 압축 없는 zip (diary.json + media/) ---------- */
const T = Uint32Array.from({length:256}, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ n >>> 1 : n >>> 1; return n; });
const crc = u => { let c = -1; for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ c >>> 8; return ~c >>> 0; };
async function backup() { await load; const parts = [], dir = [], enc = new TextEncoder(); let at = 0, dirLen = 0;
  const add = (name, u) => { const n = enc.encode(name), c = crc(u), H = (sig, extra) => { const b = new DataView(new ArrayBuffer(extra ? 46 : 30)); let p = 0; const w2 = v => { b.setUint16(p, v, true); p += 2; }, w4 = v => { b.setUint32(p, v, true); p += 4; };
      w4(sig); if (extra) w2(20); w2(20); w2(0x800); w2(0); w2(0); w2(0x21); w4(c); w4(u.length); w4(u.length); w2(n.length); w2(0); if (extra) { w2(0); w2(0); w2(0); w4(0); w4(at); } return b.buffer; };
    dir.push(H(0x02014b50, true), n); dirLen += 46 + n.length; parts.push(new Blob([H(0x04034b50), n, u])); at += 30 + n.length + u.length; };
  const data = {app:'my-diary', version:1, savedAt:new Date().toISOString(), files:[]};
  for (const c of COLS) data[c] = snap(c).docs.map(d => ({...d.data(), id:d.id}));
  const ids = new Set(data.entries.flatMap(e => (Array.isArray(e.media) ? e.media : []).map(m => m.id)));
  for (const id of ids) { const m = await getMedia(id); if (!m) continue; const file = `media/${id}.${({'image/jpeg':'jpg', 'video/quicktime':'mov'})[m.type] || m.type.split('/')[1].replace(/\W.*/, '')}`; data.files.push({id, type:m.type, file}); add(file, new Uint8Array(m.buf)); }
  add('diary.json', enc.encode(JSON.stringify(data, null, 1)));
  const end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, dir.length / 2, true); end.setUint16(10, dir.length / 2, true); end.setUint32(12, dirLen, true); end.setUint32(16, at, true);
  return new Blob([...parts, ...dir, end.buffer], {type:'application/zip'}); }
async function unzip(f) { const buf = await f.arrayBuffer(), v = new DataView(buf), out = {}; let p = buf.byteLength - 22; while (p >= 0 && v.getUint32(p, true) !== 0x06054b50) p--; if (p < 0) throw Error('zip');
  let n = v.getUint16(p + 10, true), q = v.getUint32(p + 16, true);
  while (n--) { const how = v.getUint16(q + 10, true), size = v.getUint32(q + 20, true), nl = v.getUint16(q + 28, true), o = v.getUint32(q + 42, true), name = new TextDecoder().decode(new Uint8Array(buf, q + 46, nl)), s = o + 30 + v.getUint16(o + 26, true) + v.getUint16(o + 28, true), raw = buf.slice(s, s + size);
    out[name.replace(/^.*?(?=media\/|diary\.json$)/, '')] = how === 8 ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer() : raw;
    if (how !== 8 && how !== 0) throw Error('zip'); q += 46 + nl + v.getUint16(q + 30, true) + v.getUint16(q + 32, true); }
  return out; }
/* 백업 파일을 읽어 확인만 한다. 실제 저장은 commit()을 불러야 한다. */
async function readBackup(f) { await load; const sig = new Uint8Array(await f.slice(0, 2).arrayBuffer()), zip = sig[0] === 80 && sig[1] === 75;
  const files = zip ? await unzip(f) : {}, d = JSON.parse(zip ? new TextDecoder().decode(files['diary.json']) : await f.text());
  if (!d || !Array.isArray(d.entries)) throw Error('shape');
  const media = (Array.isArray(d.files) ? d.files : []).filter(m => files[m.file] && /^(image|video)\//.test(m.type)), have = new Set(media.map(m => m.id));
  const docs = []; let lost = 0, same = 0, fresh = 0;
  for (const c of COLS) for (const x of Array.isArray(d[c]) ? d[c] : []) { const id = x?.id || (c === 'medlog' && x?.date); if (!/^[\w-]{1,80}$/.test(id || '')) continue; if (c === 'entries' && !/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(x.date)) continue; if (c === 'medlog' && !/^\d{4}-\d\d-\d\d$/.test(id)) continue;
    const key = `${c}/${id}`, old = cache.get(key), v = copy(x); delete v.id;
    if (old?.updatedAt && !(v.updatedAt > old.updatedAt)) { same += c === 'entries'; continue; }
    if (c === 'entries') { fresh++; const all = Array.isArray(v.media) ? v.media : [], own = new Set((old?.media || []).map(m => m.id)); v.media = all.filter(m => have.has(m.id) || own.has(m.id)); lost += all.length - v.media.length; }
    docs.push([key, v]); }
  return {fresh, same, lost, photos:media.length, commit:async () => {
    for (const m of media) await tx(['media'], 'readwrite', t => t.objectStore('media').put({buf:files[m.file], type:m.type}, m.id));
    await tx(['docs'], 'readwrite', t => { const s = t.objectStore('docs'); docs.forEach(([k, v]) => s.put(v, k)); }); docs.forEach(([k, v]) => cache.set(k, v)); emit(COLS); }}; }

/* 아이폰은 공유 창으로, 그 밖에는 내려받기로 파일을 건넨다 */
const downloads = {save:async ({filename, data}) => { const type = data.type || (filename.endsWith('.zip') ? 'application/zip' : 'text/plain'), file = new File([data], filename, {type});
  if (matchMedia('(pointer:coarse)').matches && navigator.canShare?.({files:[file]})) return navigator.share({files:[file]});
  const a = document.createElement('a'), u = URL.createObjectURL(file); a.href = u; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); }};

window.DiaryStore = {db, assets, downloads, url, backup, readBackup};
navigator.storage?.persist?.().catch(() => {});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
})();

{
/* 데이터 구조 (클로드 안 일기 앱과 같은 모양)
   entries/{id}  {journal, title, body, date:"YYYY-MM-DDTHH:mm"(현지 시각), media:[{id,type}], mood:{v:1..7,words:[]},
                  place, bookmark, rec:{...}, deletedAt?}   body는 **굵게** *기울임* ~~취소선~~ "- 목록" "> 인용"만 쓰는 글
   journals/{id} {name}            직접 만든 일기장 (기본: life, med, dye, perm)
   meds/{id}     {name, dose, slots:[...], active}
   medlog/{YYYY-MM-DD} {date, taken:[{med, slot, name, dose, at:"HH:mm"}]} */
const $ = id => document.getElementById(id);
const ICON = {
  search:'<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', cal:'<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  more:'<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>', plus:'<path d="M12 5v14M5 12h14"/>', x:'<path d="M6 6l12 12M18 6 6 18"/>', check:'<path d="m5 13 4 4L19 7"/>',
  mark:'<path d="M7 4h10v16l-5-4-5 4z"/>', photo:'<rect x="3" y="5" width="18" height="14" rx="3"/><circle cx="8.5" cy="10" r="1.5"/><path d="m4 17 5-4 3 2 4-4 5 5"/>',
  mood:'<circle cx="12" cy="12" r="9"/><path d="M8.5 14c2 2.5 5 2.5 7 0M9 9.5h.01M15 9.5h.01"/>', pin:'<path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  pen:'<path d="m4 20 1-5L16 4l4 4L9 19z"/>', aa:'<path d="m3 18 5-12 5 12M5 14h6M15 18v-6m6 6v-6m0 3a3 3 0 1 1-6 0 3 3 0 0 1 6 0"/>',
  spark:'<path d="M12 3c1 5 3 7 8 9-5 2-7 4-8 9-1-5-3-7-8-9 5-2 7-4 8-9z"/>', chart:'<path d="M5 20v-7M12 20V5M19 20v-10"/>', pill:'<rect x="2.5" y="8" width="19" height="8" rx="4" transform="rotate(-40 12 12)"/><path d="m9 9 6 6"/>',
  book:'<path d="M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM9 4v16"/>', out:'<path d="M12 15V4m-4 4 4-4 4 4M5 14v5h14v-5"/>', trash:'<path d="M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13"/>'};
const ic = n => { const s = document.createElement('span'); s.innerHTML = `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`; return s.firstChild; };
// 화면 요소는 모두 이 함수로 만든다. 저장된 글은 항상 글자로만 들어간다.
const h = (tag, p, ...kids) => { const e = document.createElement(tag);
  for (const k in p || {}) { const v = p[k]; if (v == null || v === false) continue;
    if (k.startsWith('on')) v && e.addEventListener(k.slice(2), v); else if (k === 'media') DiaryStore.url(v).then(u => { if (u) e.src = u; }, () => {}); else if (k === 'k') e.style.setProperty('--k', v); else if (k === 'value') e.value = v; else e.setAttribute(k, v === true ? '' : v); }
  e.append(...kids.flat(9).filter(x => x != null && x !== false && x !== '')); return e; };

const pad = n => String(n).padStart(2, '0');
const dayOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const nowStr = () => { const d = new Date(); return `${dayOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const toDate = s => { const m = /^(\d{4})-(\d\d)-(\d\d)(?:T(\d\d):(\d\d))?/.exec(s || ''); return m ? new Date(+m[1], m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0)) : new Date(0); };
const today = () => dayOf(new Date());
const shift = (day, n) => { const d = toDate(day); d.setDate(d.getDate() + n); return dayOf(d); };
const daysSince = s => Math.round((toDate(today()) - toDate(String(s).slice(0, 10))) / 864e5);
const niceDay = s => { const d = toDate(s); return (d.getFullYear() === new Date().getFullYear() ? '' : d.getFullYear() + '년 ') + `${d.getMonth() + 1}월 ${d.getDate()}일 ` + '일월화수목금토'[d.getDay()] + '요일'; };
const niceTime = s => { const d = toDate(s), H = d.getHours(); return `${H < 12 ? '오전' : '오후'} ${H % 12 || 12}:${pad(d.getMinutes())}`; };

const BASE = [{id:'life',name:'일상',c:'var(--life)'},{id:'med',name:'약',c:'var(--med)'},{id:'dye',name:'염색',c:'var(--dye)'},{id:'perm',name:'펌',c:'var(--perm)'}];
const SLOTS = ['아침','점심','저녁','자기 전'];
const HAIR = [{k:'salon',l:'미용실·디자이너'},{k:'mins',l:'걸린 시간(분)',t:'number'},{k:'cost',l:'비용(원)',t:'number'},{k:'weeks',l:'다음 시술 (몇 주 뒤)',t:'number'}];
const FIELDS = {
  med:[{k:'name',l:'약 이름',w:1},{k:'dose',l:'용량',ph:'예: 1정'},{k:'slot',l:'먹은 때',o:['',...SLOTS,'필요할 때']},{k:'effect',l:'몸 상태·부작용',w:1}],
  dye:[{k:'color',l:'색상 이름',ph:'예: 애쉬 브라운'},{k:'hex',l:'색 견본',t:'color'},{k:'area',l:'방식',o:['','전체','뿌리','새치','탈색','부분·하이라이트']},{k:'product',l:'염색약·배합'},...HAIR],
  perm:[{k:'kind',l:'펌 종류',o:['','일반펌','디지털펌','셋팅펌','C컬','S컬','매직','볼륨매직','다운펌','뿌리펌','기타']},{k:'product',l:'약제·롤 크기'},...HAIR]};
const MOODS = ['','매우 불쾌함','불쾌함','약간 불쾌함','보통','약간 기분 좋음','기분 좋음','매우 기분 좋음'];
const MCOL = ['','#7d5bd0','#6b74d6','#5a9bd0','#63b7b0','#8fbf5a','#eeb43f','#f28a3c'];
const WORDS = [['불안함','슬픔','화남','지침','스트레스','외로움'],['무덤덤함','차분함','피곤함','심심함'],['행복함','감사함','뿌듯함','편안함','설렘','사랑받음']];

const S = {entries:[], journals:[], meds:[], logs:{}, ready:false, filter:'all', q:'', limit:30, logReady:false};
const {db, assets, downloads} = DiaryStore;
let C = null, sheetDraw = null;
const J = () => [...BASE, ...S.journals.map(j => ({id:j.id, name:j.name, c:'var(--sub)', mine:true}))];
const jOf = id => J().find(j => j.id === id) || BASE[0];
const arr = v => Array.isArray(v) ? v : [];
const str = v => v == null ? '' : String(v);
const live = () => S.entries.filter(e => !e.deletedAt);

let toastT; const toast = m => { const t = $('toast'); t.textContent = m; try { t.hidePopover?.(); t.showPopover?.(); } catch {} clearTimeout(toastT); toastT = setTimeout(() => { try { t.hidePopover(); } catch {} }, 3200); };
const lock = () => document.documentElement.classList.toggle('lock', !!document.querySelector('dialog[open]'));
const show = d => { if (!d.open) d.showModal(); lock(); }, hide = d => { d.close(); lock(); };
const why = e => e?.code === 'quota_exceeded' ? '폰의 저장 공간이 가득 찼어요' : e?.message && e?.code === 'unsupported_type' ? e.message : '폰의 저장 공간을 확인하고 다시 해 주세요';
function ask(title, text, opts) { const d = $('ask'); d.replaceChildren(h('h2', {}, title), h('p', {}, text), ...opts.map(([l, c, f]) => h('button', {class:'btn ' + c, onclick:() => { hide(d); f?.(); }}, l))); show(d); }

/* ---------- 글 서식: 저장 글 <-> 화면 ---------- */
function inline(t) { const out = [], re = /\*\*\*(.+?)\*\*\*|\*\*(.+?)\*\*|~~(.+?)~~|\*([^\s*](?:[^*]*[^\s*])?)\*/g; let i = 0, m;
  while ((m = re.exec(t))) { if (m[4] && /\w/.test(t[m.index - 1] || '')) continue;
    if (m.index > i) out.push(t.slice(i, m.index));
    out.push(m[1] ? h('b', {}, h('i', {}, inline(m[1]))) : m[2] ? h('b', {}, inline(m[2])) : m[3] ? h('s', {}, inline(m[3])) : h('i', {}, m[4])); i = re.lastIndex; }
  if (i < t.length) out.push(t.slice(i)); return out; }
function blocks(body) { const out = []; let ul = null;
  for (const l of str(body).split('\n')) { if (l.startsWith('- ')) { if (!ul) out.push(ul = h('ul')); ul.append(h('li', {}, inline(l.slice(2)))); continue; } ul = null;
    out.push(l.startsWith('> ') ? h('blockquote', {}, inline(l.slice(2))) : h('div', {}, l ? inline(l) : h('br'))); } return out; }
function toBody(root) { const out = []; let line = null, pre = '';
  const flush = () => { if (line !== null) { out.push(pre + line); line = null; } };
  const wrap = (t, m) => { const x = /^(\s*)([\s\S]*?)(\s*)$/.exec(t); if (!x[2]) return t; let s = x[2]; if (m.s) s = `~~${s}~~`; if (m.i) s = `*${s}*`; if (m.b) s = `**${s}**`; return x[1] + s + x[3]; };
  const walk = (n, m) => { if (n.nodeType === 3) { n.data.replace(/\u00a0/g, ' ').split('\n').forEach((t, i) => { if (i) { line ??= ''; flush(); } if (t) line = (line ?? '') + wrap(t, m); }); return; }
    if (n.nodeType !== 1) return; const T = n.tagName;
    if (T === 'BR') { line ??= ''; flush(); return; }
    const w = n.style?.fontWeight, mm = {b:m.b || T === 'B' || T === 'STRONG' || w === 'bold' || +w >= 600, i:m.i || T === 'I' || T === 'EM' || n.style?.fontStyle === 'italic', s:m.s || /^(S|STRIKE|DEL)$/.test(T)};
    const blk = /^(DIV|P|LI|UL|OL|BLOCKQUOTE|H\d)$/.test(T), old = pre;
    if (blk) { flush(); if (T === 'LI') pre = '- '; if (T === 'BLOCKQUOTE') pre = '> '; }
    n.childNodes.forEach(c => walk(c, mm)); if (blk) { flush(); pre = old; } };
  root.childNodes.forEach(c => walk(c, {})); flush();
  return out.join('\n').replace(/\*{4}(?=[^*])/g, '').replace(/\s+$/, ''); }
const plain = b => str(b).replace(/\*\*|~~|^> |^- /gm, '');

/* ---------- 목록 화면 ---------- */
const pic = m => /^video/.test(m.type) ? h('video', {media:m.id, muted:true, playsinline:true, preload:'metadata'}) : h('img', {media:m.id, alt:'', loading:'lazy'});
function recTags(e) { const r = e.rec || {}, t = []; const F = FIELDS[e.journal]; if (!F) return t;
  for (const f of F) { const v = r[f.k]; if (v == null || v === '' || f.k === 'hex' || f.k === 'weeks') continue;
    t.push(h('span', {class:'tag'}, f.k === 'color' && /^#[0-9a-f]{6}$/i.test(r.hex) && h('i', {class:'sw', style:'background:' + r.hex}), f.k === 'cost' ? Number(v).toLocaleString('ko-KR') + '원' : f.k === 'mins' ? v + '분' : str(v))); } return t; }
function tags(e) { const m = e.mood; return [...recTags(e), m?.v && h('span', {class:'tag'}, h('i', {class:'sw', style:'background:' + (MCOL[m.v] || '#999')}), [MOODS[m.v], ...arr(m.words)].join(', ')), e.place && h('span', {class:'tag'}, e.place)].filter(Boolean); }
function card(e) { const M = arr(e.media), n = Math.min(M.length, 5), T = tags(e);
  return h('article', {class:'card'},
    h('button', {class:'open', onclick:() => viewEntry(e.id), 'aria-label':(e.title || niceDay(e.date)) + ' 열기'},
      n > 0 && h('div', {class:'mos n' + n}, M.slice(0, 5).map((m, i) => h('div', {}, pic(m), i === 4 && M.length > 5 && h('div', {class:'more'}, '+' + (M.length - 5))))),
      h('div', {class:'pad'}, e.title && h('h2', {}, str(e.title)), e.body && h('div', {class:'txt clamp'}, blocks(e.body)), T.length > 0 && h('div', {class:'meta'}, T))),
    h('div', {class:'foot'}, h('span', {}, `${niceDay(e.date)} ${niceTime(e.date)}`),
      h('button', {class:e.bookmark ? 'on' : '', 'aria-label':'책갈피', 'aria-pressed':String(!!e.bookmark), onclick:() => patch(e.id, {bookmark:!e.bookmark})}, ic('mark')),
      h('button', {'aria-label':'항목 메뉴', onclick:() => entryMenu(e)}, ic('more')))); }
const hay = e => [e.title, plain(e.body), e.place, jOf(e.journal).name, ...arr(e.mood?.words), ...Object.values(e.rec || {})].join(' ').toLowerCase();
function logCard(l) { return h('article', {class:'card'}, h('div', {class:'pad'}, h('h2', {}, '먹은 약'), h('div', {class:'meta'}, arr(l.taken).map(t => h('span', {class:'tag'}, [t.name, t.dose, t.slot, t.at].filter(Boolean).join(' · '))))), h('div', {class:'foot'}, h('span', {}, niceDay(l.date)))); }
const art = () => { const s = h('div'); s.innerHTML = '<svg class="art" viewBox="0 0 230 170" aria-hidden="true"><ellipse cx="115" cy="153" rx="88" ry="9" fill="var(--line)"/><g transform="rotate(-6 115 85)"><rect x="54" y="22" width="112" height="126" rx="12" fill="#4637b4"/><rect x="62" y="18" width="110" height="124" rx="10" fill="#fff"/><path d="M62 28a10 10 0 0 1 10-10h12v124H72a10 10 0 0 1-10-10z" fill="#7667e6"/><rect x="96" y="32" width="62" height="44" rx="7" fill="#ffd9a0"/><circle cx="143" cy="46" r="8" fill="#ff9a5c"/><path d="M96 69l18-17 14 12 9-7 21 16a7 7 0 0 1-6 3h-49a7 7 0 0 1-7-7z" fill="#e0689f"/><path d="M97 90h58M97 103h58M97 116h34" stroke="#d3cee6" stroke-width="5" stroke-linecap="round"/><path d="M146 18h14v30l-7-6-7 6z" fill="#e0417f"/></g><g transform="rotate(38 184 104)"><rect x="177" y="54" width="14" height="74" rx="3" fill="#ffb53d"/><path d="M177 128h14l-7 17z" fill="#f4dcc0"/><rect x="177" y="50" width="14" height="13" rx="4" fill="#ef7fae"/></g></svg>'; return s.firstChild; };
const setFilter = id => { S.filter = id; S.limit = 30; closeSheet(); render(); scrollTo(0, 0); };
function render() {
  $('chips').hidden = S.filter === 'all';
  $('chips').replaceChildren(h('button', {class:'chip', onclick:() => setFilter('all')}, '모든 항목 보기'));
  if (!S.ready) return;
  $('head').textContent = S.filter === 'all' ? '일기' : S.filter === 'mark' ? '책갈피' : jOf(S.filter).name;
  drawSum();
  const q = S.q.trim().toLowerCase(), all = live();
  let list = all.filter(e => (S.filter === 'all' || (S.filter === 'mark' ? e.bookmark : jOf(e.journal).id === S.filter)) && (!q || hay(e).includes(q)));
  const items = list.map(e => ({d:str(e.date), n:() => card(e)}));
  if (S.filter === 'med') for (const l of Object.values(S.logs)) if (arr(l.taken).length && (!q || JSON.stringify(l.taken).toLowerCase().includes(q))) items.push({d:l.date + 'T99', n:() => logCard(l)});
  items.sort((a, b) => a.d < b.d ? 1 : -1);
  const f = $('feed'); f.replaceChildren();
  const t = today(), past = S.filter === 'all' && !q && all.filter(e => str(e.date).slice(5, 10) === t.slice(5) && str(e.date).slice(0, 4) < t.slice(0, 4))[0];
  if (past) f.append(h('p', {class:'sub', style:'margin:18px 4px -6px'}, `${t.slice(0, 4) - past.date.slice(0, 4)}년 전 오늘`), card(past), h('p', {class:'sub', style:'margin:18px 4px -6px'}, '최근 항목'));
  f.append(...items.slice(0, S.limit).map(x => x.n()));
  if (items.length > S.limit) f.append(h('button', {class:'btn q', onclick:() => { S.limit += 30; render(); }}, '더 보기'));
  if (!items.length) f.append(h('div', {class:'empty'}, art(), h('h2', {}, q ? '찾는 일기가 없어요' : '첫 줄이 제일 어렵죠'), h('p', {}, q ? '다른 낱말로 찾아보세요.' : S.filter === 'mark' ? '다시 보고 싶은 항목에 책갈피를 꽂아 보세요.' : '아래 더하기를 눌러 한 줄만 남겨 보세요.')));
}
function drawSum() { const st = streaks(), T = (b, l) => h('button', {onclick:insights}, h('b', {}, b), h('span', {}, l));
  $('sum').replaceChildren(T(live().filter(e => str(e.date).startsWith(today().slice(0, 4))).length + '개', '올해 쓴 일기'), T(st.days + '일', '기록한 날')); }
function medCard() { const act = S.meds.filter(m => m.active !== false), L = S.logs[today()], taken = arr(L?.taken);
  const rows = SLOTS.flatMap(s => act.filter(m => arr(m.slots).includes(s)).map(m => ({m, s})));
  return rows.length > 0 && h('div', {class:'box'}, h('h3', {}, `오늘 먹은 약 ${rows.filter(({m, s}) => taken.some(t => t.med === m.id && t.slot === s)).length}/${rows.length}`),
    rows.map(({m, s}) => { const t = taken.find(t => t.med === m.id && t.slot === s); return h('button', {class:'take', 'aria-pressed':String(!!t), onclick:() => toggleMed(m, s)}, h('i', {}, ic('check')), h('span', {}, m.name + ' ', h('small', {}, str(m.dose))), h('small', {}, t ? `${s} · ${t.at}` : s)); })); }

/* ---------- 저장 ---------- */
const queue = {}; // 같은 문서는 한 번에 하나씩 쓴다
const write = (path, fn) => queue[path] = (queue[path] || Promise.resolve()).catch(() => {}).then(() => { if (!db) throw {code:'unavailable'}; return fn(db.doc(path)); });
const patch = (id, p) => write('entries/' + id, r => r.update(p)).catch(e => toast(why(e)));
function toggleMed(m, s) { if (!S.logReady) return toast('기록을 불러오는 중이에요'); const d = today(), cur = arr(S.logs[d]?.taken), on = cur.some(t => t.med === m.id && t.slot === s);
  const before = S.logs[d], taken = on ? cur.filter(t => !(t.med === m.id && t.slot === s)) : [...cur, {med:m.id, slot:s, name:str(m.name), dose:str(m.dose), at:nowStr().slice(11)}];
  S.logs[d] = {...before, date:d, taken}; render(); redraw(); const doc = JSON.parse(JSON.stringify(S.logs[d])); delete doc.id;
  write('medlog/' + d, r => r.set(doc)).catch(e => { if (before) S.logs[d] = before; else delete S.logs[d]; render(); redraw(); toast(why(e)); }); }
async function purge(e) { try { await write('entries/' + e.id, r => r.delete()); for (const m of arr(e.media)) await assets?.delete(m.id).catch(() => {}); toast('완전히 지웠어요'); } catch (x) { toast(why(x)); } }
function entryMenu(e) { ask(e.title || niceDay(e.date), '이 항목으로 무엇을 할까요?', [['편집', '', () => { closeSheet(); compose(e); }], ['삭제', 'd', async () => { closeSheet(); await patch(e.id, {deletedAt:nowStr()}); toast('최근 삭제된 항목으로 옮겼어요'); }], ['닫기', 'q']]); }

/* ---------- 쓰기 화면 ---------- */
const DK = 'diary-draft';
let draftT, busy = 0;
const keep = () => { clearTimeout(draftT); draftT = setTimeout(() => { if (C) try { C.body = toBody($('ce')); localStorage.setItem(DK, JSON.stringify(C)); } catch {} }, 300); };
const dropDraft = () => { clearTimeout(draftT); try { localStorage.removeItem(DK); } catch {} };
const cleanEntry = c => ({journal:c.journal, title:str(c.title).trim(), body:c.body, date:c.date, media:c.media, mood:c.mood || null, place:str(c.place).trim(), bookmark:!!c.bookmark, rec:c.rec || {}});
function compose(e = {}, restored) {
  // 제목 칸은 없다. 예전에 제목을 붙인 일기는 고칠 때 제목을 본문 첫 줄로 내린다.
  const lead = t => t ? `**${str(t).trim()}**\n` : '';
  C = restored || {id:e.id || null, journal:e.journal || (BASE.some(b => b.id === S.filter) || S.journals.some(b => b.id === S.filter) ? S.filter : 'life'), title:'', body:lead(e.title) + str(e.body), date:e.date || nowStr(), touched:!!e.date, media:[...arr(e.media)], mood:e.mood ? JSON.parse(JSON.stringify(e.mood)) : null, place:str(e.place), bookmark:!!e.bookmark, rec:{...(e.rec || {})}, added:[]};
  if (restored && C.title) { C.body = lead(C.title) + str(C.body); C.title = ''; }
  if (!restored) C.was = JSON.stringify(cleanEntry(C));
  $('ch').textContent = C.id ? '항목 편집' : '새로운 항목'; $('cs').textContent = ''; $('fmt').hidden = true;
  $('cj').replaceChildren(...J().map(j => h('option', {value:j.id}, j.name))); $('cj').value = jOf(C.journal).id; $('cd').value = C.date;
  $('ce').replaceChildren(...(C.body ? blocks(C.body) : [])); nil(); drawRec(); drawMedia(); drawMeta(); show($('comp')); $('comp').querySelector('.scr').scrollTop = 0;
  if (!C.id && !restored) $('ce').focus(); }
const nil = () => $('ce').classList.toggle('nil', !$('ce').textContent && !$('ce').querySelector('li,blockquote'));
function drawRec() { const F = FIELDS[C.journal]; $('cr').replaceChildren(...(F ? [h('div', {class:'rec'}, F.map(f => { const id = 'r-' + f.k, set = ev => { C.rec[f.k] = f.t === 'number' && ev.target.value !== '' ? +ev.target.value : ev.target.value; keep(); };
    return h('label', {class:'f' + (f.w ? ' wide' : ''), for:id}, f.l, f.o ? h('select', {id, onchange:set}, [...new Set([...f.o, str(C.rec[f.k])])].map(o => h('option', {value:o, selected:o === str(C.rec[f.k])}, o || '선택'))) : h('input', {id, type:f.t || 'text', inputmode:f.t === 'number' && 'numeric', min:f.t === 'number' && 0, placeholder:f.ph, autocomplete:'off', value:str(C.rec[f.k]) || (f.t === 'color' ? '#6b4a3a' : ''), oninput:set})); }))] : [])); }
function drawMedia() { const b = $('cm'); b.hidden = !C.media.length; b.replaceChildren(...C.media.map((m, i) => h('div', {class:'th'}, pic(m), h('button', {'aria-label':`사진 ${i + 1} 빼기`, onclick:() => { C.media.splice(i, 1); drawMedia(); keep(); }}, ic('x'))))); }
function drawMeta() { $('cc').replaceChildren(...[C.mood?.v && h('button', {class:'tag', onclick:moodSheet}, h('i', {class:'sw', style:'background:' + MCOL[C.mood.v]}), [MOODS[C.mood.v], ...arr(C.mood.words)].join(', ')), C.place && h('button', {class:'tag', onclick:placeSheet}, C.place)].filter(Boolean)); }
const status = t => $('cs').textContent = t;
async function shrink(f) { if (!/^image\//.test(f.type) || f.type === 'image/gif') return f;
  const u = URL.createObjectURL(f); try { const im = new Image(); im.src = u; await im.decode(); const k = Math.min(1, 2048 / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); return await new Promise((r, j) => c.toBlob(b => b ? r(b) : j({}), 'image/jpeg', .86)); } finally { URL.revokeObjectURL(u); } }
async function addFiles(files) { if (!assets) return status('지금은 사진을 넣을 수 없어요.'); const mine = C; let bad = '';
  busy++; $('cok').disabled = true; let n = 0;
  for (const f of files) { if (C === mine) status(`사진을 넣는 중이에요 (${++n}/${files.length})`);
    try { if (f.size > 32 * 1048576 && !/^image/.test(f.type)) { bad = '동영상은 32MB까지만 넣을 수 있어요.'; continue; }
      const b = await shrink(f), r = await assets.upload(b); if (C !== mine) { assets.delete(r.id).catch(() => {}); continue; }
      C.media.push({id:r.id, type:r.contentType || b.type}); C.added.push(r.id); drawMedia(); keep(); } catch (e) { bad = e?.code ? why(e) : '이 파일은 열 수 없어요. JPG나 PNG로 다시 골라 주세요.'; } }
  busy--; if (!busy) $('cok').disabled = false; if (C === mine) status(bad); }
async function save() { const c = C; if (busy) return; c.body = toBody($('ce')); const now = $('cd').value; c.date = !c.touched || !now ? (c.id ? c.date : nowStr()) : now;
  const e = cleanEntry(c), hasRec = FIELDS[e.journal]?.some(f => f.k !== 'hex' && e.rec[f.k]); e.rec = FIELDS[e.journal] ? Object.fromEntries(FIELDS[e.journal].map(f => [f.k, e.rec[f.k]]).filter(([, v]) => v != null && v !== '')) : {};
  if (!e.title && !e.body && !e.media.length && !e.mood && !e.place && !hasRec) return status('한 글자라도 적거나 사진을 넣어 주세요.');
  busy++; $('cok').disabled = true; status('저장하는 중이에요');
  try { if (!db) throw {}; c.id ||= db.collection('entries').doc().id; const old = S.entries.find(x => x.id === c.id), doc = {...(old || {}), ...e}; delete doc.id;
    await write('entries/' + c.id, r => r.set(JSON.parse(JSON.stringify(doc))));
    const used = new Set(e.media.map(m => m.id)); for (const id of new Set([...arr(old?.media).map(m => m.id), ...c.added])) if (!used.has(id)) assets?.delete(id).catch(() => {});
    C = null; dropDraft(); hide($('comp')); toast('저장했어요');
  } catch (x) { status('저장하지 못했어요. ' + why(x) + '. 쓰던 글은 임시로 남겨 뒀어요.'); } finally { busy--; $('cok').disabled = false; } }
function cancel() { if (busy && !C) return; C.body = toBody($('ce')); const drop = () => { C.added.forEach(id => assets?.delete(id).catch(() => {})); C = null; dropDraft(); hide($('comp')); };
  const now = cleanEntry(C); if (JSON.stringify(now) === C.was) return drop(); ask('쓰던 내용을 버릴까요?', '버리면 되돌릴 수 없어요.', [['계속 쓰기', ''], ['버리기', 'd', drop]]); }

/* ---------- 글감 ---------- */
const PROMPTS = ['오늘 가장 오래 기억하고 싶은 장면은?', '요즘 내 몸이 보내는 신호가 있다면?', '오늘의 나에게 고마운 일 하나는?', '거울을 보고 든 생각은?', '오늘 마음을 가장 크게 움직인 말은?', '내일의 나에게 부탁하고 싶은 것 하나는?', '오늘 먹은 것 중 제일 맛있었던 건?', '요즘 자꾸 떠오르는 사람은?'];
function promptSheet() { const put = p => { const q = h('blockquote', {}, p), d = h('div', {}, h('br')); $('ce').append(q, d); nil(); keep(); closeSheet(); $('ce').focus(); getSelection().collapse(d, 0); };
  openSheet('글감', () => [h('div', {class:'box'}, PROMPTS.map(p => h('button', {class:'row', onclick:() => put(p)}, h('span', {}, p), ic('plus'))))]); }

/* ---------- 겹쳐 뜨는 화면 ---------- */
function openSheet(title, draw, action) { sheetDraw = draw; $('sh').textContent = title; $('sa').textContent = action?.[0] || ''; $('sa').onclick = action?.[1] || null; $('sa').style.visibility = action ? '' : 'hidden'; $('sb').replaceChildren(...draw().filter(Boolean)); $('sb').scrollTop = 0; show($('sheet')); }
const redraw = () => { if ($('sheet').open && sheetDraw) $('sb').replaceChildren(...sheetDraw().filter(Boolean)); };
const closeSheet = () => { sheetDraw = null; if ($('sheet').open) hide($('sheet')); };
function viewEntry(id) { const e = S.entries.find(x => x.id === id); if (!e) return;
  openSheet(niceDay(e.date), () => [h('div', {class:'view'}, arr(e.media).map(m => /^video/.test(m.type) ? h('video', {media:m.id, controls:true, playsinline:true}) : h('img', {media:m.id, alt:'일기 사진'})), e.title && h('h2', {}, str(e.title)), h('p', {class:'sub'}, `${jOf(e.journal).name} · ${niceTime(e.date)}`), h('div', {class:'txt'}, blocks(e.body)), h('div', {class:'meta'}, tags(e)), h('button', {class:'btn d', onclick:() => entryMenu(e)}, '삭제하거나 고치기'))], ['편집', () => { closeSheet(); compose(e); }]); }
function moodSheet() { const m = C.mood || {v:4, words:[]}, box = h('div', {class:'mood'});
  const draw = () => { const a = 3 + m.v * 2.4, p = Array.from({length:181}, (_, i) => { const t = i * Math.PI / 90, r = 62 + a * Math.cos(8 * t); return `${(100 + r * Math.cos(t)).toFixed(1)} ${(100 + r * Math.sin(t)).toFixed(1)}`; }).join('L');
    const s = h('div'); s.innerHTML = `<svg viewBox="0 0 200 200" aria-hidden="true"><path d="M${p}Z" fill="${MCOL[m.v]}" opacity=".35"/><path d="M${p}Z" fill="${MCOL[m.v]}" transform="translate(28 28) scale(.72)" opacity=".6"/><circle cx="100" cy="100" r="24" fill="${MCOL[m.v]}"/></svg>`; pic0.replaceChildren(s.firstChild); lab.textContent = MOODS[m.v];
    words.replaceChildren(...[...new Set([...WORDS[m.v < 4 ? 0 : m.v === 4 ? 1 : 2], ...m.words])].map(w => h('button', {class:'chip', 'aria-pressed':String(m.words.includes(w)), onclick:() => { m.words = m.words.includes(w) ? m.words.filter(x => x !== w) : [...m.words, w]; draw(); }}, w))); };
  const pic0 = h('div'), lab = h('h3'), words = h('div', {class:'pick'}); m.words = [...arr(m.words)];
  box.append(pic0, lab, h('input', {type:'range', id:'mv', min:1, max:7, value:m.v, 'aria-label':'기분', oninput:e => { m.v = +e.target.value; draw(); }}), words, h('button', {class:'btn d', onclick:() => { C.mood = null; drawMeta(); keep(); closeSheet(); }}, '기분 빼기')); draw();
  openSheet('마음 상태', () => [h('div', {class:'box'}, box)], ['완료', () => { C.mood = {v:m.v, words:m.words}; drawMeta(); keep(); closeSheet(); }]); }
function placeSheet() { const seen = [...new Set(live().map(e => str(e.place)).filter(Boolean))].slice(0, 12), i = h('input', {id:'pl', value:C.place, placeholder:'예: 동네 미용실', autocomplete:'off'}), ok = v => { C.place = v.trim(); drawMeta(); keep(); closeSheet(); };
  openSheet('장소', () => [h('div', {class:'box'}, h('label', {class:'f', for:'pl'}, '장소 이름', i)), seen.length > 0 && h('div', {class:'box'}, h('h3', {}, '자주 간 곳'), seen.map(p => h('button', {class:'row', onclick:() => ok(p)}, ic('pin'), h('span', {}, p))))], ['완료', () => ok(i.value)]); }
function drawSheet() { const c = h('canvas', {width:1000, height:1000, 'aria-label':'그림판'}), x = c.getContext('2d'); let col = '#17151f', at = null, used = false, hist = [];
  const clear = () => { x.fillStyle = '#fff'; x.fillRect(0, 0, 1000, 1000); }; clear(); x.lineCap = x.lineJoin = 'round';
  const pt = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * 1000 / r.width, (e.clientY - r.top) * 1000 / r.height]; };
  const seg = (a, b) => { x.strokeStyle = col; x.lineWidth = col === '#ffffff' ? 60 : 12; x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.stroke(); };
  c.onpointerdown = e => { hist.push(x.getImageData(0, 0, 1000, 1000)); if (hist.length > 8) hist.shift(); c.setPointerCapture(e.pointerId); at = pt(e); seg(at, at); used = true; }; c.onpointermove = e => { if (!at) return; const p = pt(e); seg(at, p); at = p; }; c.onpointerup = c.onpointercancel = () => at = null;
  const pens = h('div', {class:'pens'}); const NAMES = {'#17151f':'검정','#e0417f':'분홍','#5b4bd4':'보라','#0b9a92':'청록','#ffffff':'지우개'}; for (const k in NAMES) pens.append(h('button', {style:'background:' + k + (k === '#ffffff' ? ';box-shadow:inset 0 0 0 2px var(--sub)' : ''), 'aria-label':NAMES[k], 'aria-pressed':String(k === col), onclick:e => { col = k; pens.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === e.currentTarget))); }}));
  openSheet('그리기', () => [c, pens, h('button', {class:'btn q', onclick:() => { const p = hist.pop(); if (p) x.putImageData(p, 0, 0); used = hist.length > 0; }}, '한 획 되돌리기')], ['추가', () => { if (!used) return closeSheet(); c.toBlob(b => { closeSheet(); addFiles([new File([b], 'drawing.png', {type:'image/png'})]); }, 'image/png'); }]); }
let calM = null, calD = null;
function calendar() { calM = today().slice(0, 7); calD = today(); openSheet('달력', () => { const first = toDate(calM + '-01'), n = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), by = {}; live().forEach(e => (by[str(e.date).slice(0, 10)] ||= []).push(e));
    const go = k => () => { calM = dayOf(new Date(first.getFullYear(), first.getMonth() + k, 1)).slice(0, 7); calD = null; redraw(); };
    return [h('div', {class:'box'}, h('div', {style:'display:flex;align-items:center;justify-content:space-between'}, h('button', {class:'link', onclick:go(-1)}, '이전 달'), h('b', {}, `${first.getFullYear()}년 ${first.getMonth() + 1}월`), h('button', {class:'link', onclick:go(1)}, '다음 달')),
      h('div', {class:'cal'}, [...'일월화수목금토'].map(w => h('span', {}, w)), Array.from({length:first.getDay()}, () => h('span')), Array.from({length:n}, (_, i) => { const d = `${calM}-${pad(i + 1)}`, E = by[d] || [], p = E.flatMap(e => arr(e.media)).find(m => /^image/.test(m.type)), ks = E.length || arr(S.logs[d]?.taken).length ? ['var(--ac)'] : [];
        return h('button', {class:[(E.length || ks.length) && 'has', p && 'pic', d === today() && 'now', d === calD && 'sel'].filter(Boolean).join(' '), 'aria-label':`${i + 1}일, 일기 ${E.length}개`, onclick:() => { calD = d; redraw(); }}, p && h('img', {media:p.id, alt:''}), h('b', {}, String(i + 1)), !p && h('em', {}, ks.slice(0, 4).map(k => h('i', {k})))); }))),
      calD && h('div', {}, h('b', {}, niceDay(calD)), (by[calD] || []).map(card), arr(S.logs[calD]?.taken).length > 0 && logCard(S.logs[calD]), h('button', {class:'btn', onclick:() => { const d = calD; closeSheet(); compose({date:d + nowStr().slice(10)}); }}, '이날 일기 쓰기'))]; }); }
function streaks() { const days = new Set(live().map(e => str(e.date).slice(0, 10))); Object.values(S.logs).forEach(l => arr(l.taken).length && days.add(l.date)); let d = today(), now = 0; if (!days.has(d)) d = shift(d, -1); while (days.has(d)) { now++; d = shift(d, -1); }
  let best = 0, run = 0, prev = null; [...days].sort().forEach(x => { run = prev && shift(prev, 1) === x ? run + 1 : 1; best = Math.max(best, run); prev = x; });
  const wk = s => shift(s, -toDate(s).getDay()), weeks = new Set([...days].map(wk)); let w = wk(today()), week = 0; if (!weeks.has(w)) w = shift(w, -7); while (weeks.has(w)) { week++; w = shift(w, -7); } return {now, best, week, days:days.size}; }
function insights() { openSheet('심층 분석', () => { const y = today().slice(0, 4), L = live(), Y = L.filter(e => str(e.date).startsWith(y)), s = streaks(), mon = Array.from({length:12}, (_, i) => Y.filter(e => +e.date.slice(5, 7) === i + 1).length), mx = Math.max(1, ...mon), words = L.reduce((a, e) => a + plain(e.body).split(/\s+/).filter(Boolean).length, 0), N = (v, l) => h('div', {}, h('b', {}, v), h('span', {class:'sub'}, l));
    const hair = (k, n) => { const H = L.filter(e => e.journal === k).sort((a, b) => a.date < b.date ? -1 : 1); if (!H.length) return null; const cost = H.filter(e => e.date.startsWith(y)).reduce((a, e) => a + (+e.rec?.cost || 0), 0), gap = H.length > 1 ? Math.round((toDate(H.at(-1).date.slice(0, 10)) - toDate(H[0].date.slice(0, 10))) / 864e5 / (H.length - 1)) : 0, wk = +H.at(-1).rec?.weeks, due = wk ? wk * 7 - daysSince(H.at(-1).date) || '0' : null;
      return h('div', {class:'box'}, h('h3', {}, n), h('div', {class:'nums'}, N(H.length + '번', '모두'), gap > 0 && N(gap + '일', '평균 간격'), due && N(+due > 0 ? due + '일 뒤' : +due < 0 ? -due + '일 지남' : '오늘', '다음 예정'), cost > 0 && N(cost.toLocaleString('ko-KR') + '원', '올해 쓴 돈'))); };
    const moods = L.filter(e => e.mood?.v).sort((a, b) => a.date < b.date ? -1 : 1).slice(-14);
    return [h('div', {class:'box'}, h('h3', {}, '연속 기록'), h('div', {class:'nums'}, N(s.now + '일', '지금 이어 쓰는 중'), N(s.best + '일', '가장 길었던 기록'), N(s.week + '주', '주간 연속'), N(s.days + '일', '기록한 날'))), h('div', {class:'box'}, h('h3', {}, `${y}년 ${Y.length}개, 모두 ${words.toLocaleString('ko-KR')}단어`), h('div', {class:'bars'}, mon.map((n, i) => h('div', {}, n || '', h('i', {style:`height:${n / mx * 72}px`}), i + 1)))),
      moods.length > 0 && h('div', {class:'box'}, h('h3', {}, '최근 마음 상태'), moods.slice().reverse().map(e => h('button', {class:'row', onclick:() => viewEntry(e.id)}, h('i', {class:'sw', style:'background:' + MCOL[e.mood.v]}), h('span', {}, MOODS[e.mood.v]), h('small', {class:'sub'}, niceDay(e.date))))), hair('dye', '염색'), hair('perm', '펌')]; }); }
function mediaSheet() { openSheet('사진과 동영상', () => { const A = live().sort((a, b) => a.date < b.date ? 1 : -1).flatMap(e => arr(e.media).map(m => ({e, m}))); return [A.length ? h('div', {class:'grid'}, A.slice(0, 300).map(({e, m}) => h('button', {'aria-label':niceDay(e.date) + ' 사진', onclick:() => viewEntry(e.id)}, pic(m)))) : h('p', {class:'sub'}, '일기에 사진을 넣으면 여기에 모여요.')]; }); }
function placesSheet() { openSheet('장소', () => { const by = {}; live().forEach(e => e.place && (by[e.place] ||= []).push(e)); const P = Object.entries(by).sort((a, b) => b[1].length - a[1].length); return [P.length ? h('div', {class:'box'}, P.map(([p, E]) => h('button', {class:'row', onclick:() => { closeSheet(); S.filter = 'all'; S.q = p; $('q').hidden = false; $('q').value = p; render(); }}, ic('pin'), h('span', {}, p), h('small', {class:'sub'}, E.length + '개')))) : h('p', {class:'sub'}, '일기에 장소를 적으면 여기에 모여요.')]; }); }
function medSheet() { const F = {slots:['아침']}, name = h('input', {id:'mn', autocomplete:'off'}), dose = h('input', {id:'md', placeholder:'예: 1정', autocomplete:'off'}), pick = h('div', {class:'pick', style:'margin-top:12px'}), msg = h('p', {class:'sub', role:'status'});
  const dp = () => pick.replaceChildren(...SLOTS.map(s => h('button', {class:'chip', 'aria-pressed':String(F.slots.includes(s)), onclick:() => { F.slots = F.slots.includes(s) ? F.slots.filter(x => x !== s) : [...F.slots, s]; dp(); }}, s))); dp();
  const add = async ev => { const b = ev.currentTarget; if (!name.value.trim()) return msg.textContent = '약 이름을 적어 주세요.'; if (!F.slots.length) return msg.textContent = '먹는 때를 하나 이상 골라 주세요.'; b.disabled = true;
    try { if (!db) throw {}; await db.collection('meds').add({name:name.value.trim(), dose:dose.value.trim(), slots:SLOTS.filter(s => F.slots.includes(s)), active:true}); name.value = dose.value = ''; msg.textContent = '넣었어요.'; } catch (e) { msg.textContent = why(e); } b.disabled = false; };
  const form = h('div', {class:'box'}, h('h3', {}, '약 추가'), h('label', {class:'f', for:'mn'}, '이름', name), h('label', {class:'f', for:'md', style:'margin-top:8px'}, '한 번에 먹는 양', dose), pick, h('button', {class:'btn', onclick:add}, '추가'), msg);
  openSheet('챙겨 먹는 약', () => { const A = S.meds.filter(m => m.active !== false); return [medCard(), A.length > 0 && h('div', {class:'box'}, h('h3', {}, '등록한 약'), A.map(m => h('div', {class:'row'}, h('span', {}, `${m.name} `, h('small', {class:'sub'}, [m.dose, ...arr(m.slots)].filter(Boolean).join(' · '))), h('button', {class:'link', onclick:() => ask(`${m.name}, 목록에서 뺄까요?`, '지금까지 먹은 기록은 그대로 남아요.', [['빼기', '', () => write('meds/' + m.id, r => r.update({active:false})).catch(e => toast(why(e)))], ['그대로 두기', 'q']])}, '빼기')))), form]; }); }
function journalSheet() { const i = h('input', {id:'jn', placeholder:'예: 여행', autocomplete:'off', maxlength:20}); openSheet('일기장', () => [S.journals.length > 0 && h('div', {class:'box'}, S.journals.map(j => h('div', {class:'row'}, h('span', {}, str(j.name)), h('button', {class:'link', onclick:() => ask(`${j.name} 일기장을 없앨까요?`, '안에 있던 일기는 일상으로 옮겨져 보여요.', [['없애기', 'd', () => write('journals/' + j.id, r => r.delete()).catch(e => toast(why(e)))], ['그대로 두기', 'q']])}, '없애기')))), h('div', {class:'box'}, h('label', {class:'f', for:'jn'}, '새 일기장 이름', i))], ['추가', async () => { const n = i.value.trim(); if (!n) return i.focus(); try { if (!db) throw {}; await db.collection('journals').add({name:n}); i.value = ''; toast('일기장을 만들었어요'); } catch (e) { toast(why(e)); } }]); }
function trashSheet() { openSheet('최근 삭제된 항목', () => { const T = S.entries.filter(e => e.deletedAt).sort((a, b) => a.deletedAt < b.deletedAt ? 1 : -1); return T.length ? T.map(e => h('div', {class:'box'}, h('h3', {}, e.title || plain(e.body).slice(0, 40) || '제목 없음'), h('p', {class:'sub', style:'margin:0'}, niceDay(e.date)), h('div', {style:'display:flex;gap:10px'}, h('button', {class:'btn q', onclick:() => patch(e.id, {deletedAt:null})}, '되살리기'), h('button', {class:'btn d', onclick:() => ask('완전히 지울까요?', '사진까지 지워지고 되돌릴 수 없어요.', [['완전히 지우기', 'd', () => purge(e)], ['그대로 두기', 'q']])}, '완전히 지우기')))) : [h('p', {class:'sub'}, '비어 있어요. 삭제한 항목은 직접 지울 때까지 여기 남아요.')]; }); }
const BK = 'diary-backup-at', lastBackup = () => { try { return localStorage.getItem(BK); } catch { return null; } };
async function backup() { toast('백업 파일을 만드는 중이에요'); let data; try { data = await DiaryStore.backup(); } catch { return toast('백업을 만들지 못했어요'); }
  // 공유 창은 손가락으로 누른 직후에만 열리므로 버튼을 한 번 더 받는다
  ask('백업이 준비됐어요', '파일에 저장을 고르고 iCloud Drive처럼 폰 밖에 남는 곳에 두세요. 일기가 그대로 들어 있으니 아무에게나 보내지 마세요.', [['백업 저장하기', '', async () => { try { await downloads.save({filename:`diary-${today()}.zip`, data}); try { localStorage.setItem(BK, today()); } catch {} render(); redraw(); } catch { toast('백업을 저장하지 않았어요'); } }], ['닫기', 'q']]); }
async function restore(f) { let b; try { b = await DiaryStore.readBackup(f); } catch { return toast('일기 백업 파일이 아니거나 망가진 파일이에요'); }
  if (!b.fresh && b.same) return toast('이미 다 들어 있는 백업이에요');
  ask(`일기 ${b.fresh}개를 가져올까요?`, [`사진 ${b.photos}개가 함께 들어와요.`, b.same && `이미 있는 ${b.same}개는 그대로 둬요.`, b.lost && `이 파일에 없는 사진 ${b.lost}개는 빠져요.`].filter(Boolean).join(' '), [['가져오기', '', async () => { try { await b.commit(); closeSheet(); toast('가져왔어요'); } catch (e) { toast('가져오지 못했어요. ' + why(e)); } }], ['그만두기', 'q']]); }
async function exportAs() { const L = live().sort((a, b) => a.date < b.date ? -1 : 1); const name = `diary-${today()}.md`, data = L.map(e => `# ${e.title || niceDay(e.date)}\n${e.date.replace('T', ' ')} · ${jOf(e.journal).name}${e.place ? ' · ' + e.place : ''}${e.mood?.v ? ' · ' + MOODS[e.mood.v] : ''}\n${(FIELDS[e.journal] || []).filter(f => e.rec?.[f.k]).map(f => `- ${f.l}: ${e.rec[f.k]}`).join('\n')}\n\n${str(e.body)}\n`).join('\n---\n\n') + '\n# 먹은 약\n' + Object.values(S.logs).sort((a, b) => a.date < b.date ? -1 : 1).flatMap(l => arr(l.taken).map(t => `- ${l.date} ${t.at} ${t.name} ${t.dose || ''} (${t.slot})`)).join('\n');
  try { await downloads.save({filename:name, data}); } catch { toast('내보내지 않았어요'); } }
function menu() { const R = (i, l, f) => h('button', {class:'row', onclick:f}, ic(i), h('span', {}, l)); openSheet('더 보기', () => [h('div', {class:'box'}, R('chart', '심층 분석', insights), R('cal', '달력', calendar), R('photo', '사진과 동영상', mediaSheet), R('pin', '장소', placesSheet)), h('div', {class:'box'}, R('pill', '챙겨 먹는 약', medSheet), R('book', '일기장 만들기', journalSheet), R('trash', '최근 삭제된 항목', trashSheet)), h('div', {class:'box'}, h('h3', {}, '골라 보기'), [{id:'all', name:'모든 항목'}, {id:'mark', name:'책갈피'}, ...J()].map(j => h('button', {class:'row', 'aria-pressed':String(S.filter === j.id), onclick:() => setFilter(j.id)}, h('span', {}, j.name), S.filter === j.id && ic('check')))), h('div', {class:'box'}, R('out', '백업하기 (사진까지)', backup), R('book', '백업·예전 일기 가져오기', () => $('bk').click()), R('out', '글만 내보내기 (Markdown)', exportAs), h('p', {class:'sub', style:'margin:6px 0 0'}, lastBackup() ? `마지막 백업: ${niceDay(lastBackup())}` : '아직 백업한 적이 없어요.')), h('p', {class:'sub'}, '글과 사진은 이 폰 안에만 있어요. 앱 아이콘을 지우면 일기도 지워지니 먼저 백업해 주세요.')]); }

/* ---------- 시작 ---------- */
$('bs').append(ic('search')); $('bc').append(ic('cal')); $('bm').append(ic('more')); $('plus').append(ic('plus'));
$('bs').onclick = () => { const q = $('q'); q.hidden = !q.hidden; if (q.hidden) { S.q = q.value = ''; render(); } else q.focus(); };
$('q').oninput = e => { S.q = e.target.value; S.limit = 30; render(); };
$('bc').onclick = calendar; $('bm').onclick = menu; $('plus').onclick = () => compose(); $('sx').onclick = closeSheet;
$('sheet').addEventListener('cancel', e => { e.preventDefault(); closeSheet(); }); $('ask').addEventListener('close', lock);
$('comp').addEventListener('cancel', e => { if (e.target === $('comp')) { e.preventDefault(); cancel(); } });
$('bk').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) restore(f); };
$('cx').onclick = cancel; $('cok').onclick = save;
$('cj').onchange = e => { C.journal = e.target.value; drawRec(); keep(); }; $('cd').onchange = e => { C.touched = true; C.date = e.target.value || nowStr(); keep(); };
$('ce').oninput = () => { nil(); keep(); }; $('ce').onpaste = e => { e.preventDefault(); const f = [...e.clipboardData.files]; if (f.length) return addFiles(f); document.execCommand('insertText', false, e.clipboardData.getData('text/plain')); };
$('file').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) addFiles(f); };
[['photo', '사진이나 동영상 넣기', () => $('file').click()], ['pen', '그리기', drawSheet], ['mood', '마음 상태', moodSheet], ['pin', '장소', placeSheet], ['spark', '글감', promptSheet], ['aa', '서식', e => { const f = $('fmt'); f.hidden = !f.hidden; e.currentTarget.classList.toggle('on', !f.hidden); }]].forEach(([i, l, f]) => $('tools').append(h('button', {'aria-label':l, onclick:f, onmousedown:i === 'aa' && (e => e.preventDefault())}, ic(i))));
[['굵게', 'bold'], ['기울임', 'italic'], ['취소선', 'strikeThrough'], ['목록', 'insertUnorderedList'], ['인용', 'formatBlock']].forEach(([l, c]) => $('fmt').append(h('button', {onmousedown:e => e.preventDefault(), onclick:() => { backToText(); const inQ = getSelection().anchorNode?.parentElement?.closest('blockquote'); document.execCommand(c, false, c === 'formatBlock' ? (inQ ? 'div' : 'blockquote') : null); nil(); keep(); }}, l)));
let caret = null; // 버튼을 눌러도 쓰던 자리를 잃지 않게 기억한다
document.addEventListener('selectionchange', () => { const g = getSelection(); if (g.rangeCount && $('ce').contains(g.anchorNode)) caret = g.getRangeAt(0).cloneRange(); });
function backToText() { const c = caret; $('ce').focus(); if (c && $('ce').contains(c.startContainer)) { const g = getSelection(); g.removeAllRanges(); g.addRange(c); } }
/* 도구 막대: 터치 기기에서는 키보드가 가릴 수 없는 위쪽에 둔다. 화면이 키보드 높이를 알려 주는 기기라면 애플처럼 키보드 바로 위에 붙인다. */
const KB = 'diary-kb', vv = window.visualViewport, comp = $('comp'); let kbKnown = false; try { kbKnown = localStorage.getItem(KB) === '1'; } catch {}
const dock = () => comp.classList.toggle('top', matchMedia('(pointer:coarse)').matches && !kbKnown);
const fit = () => { const up = comp.open && vv.scale < 1.05 && vv.height < innerHeight - 120 && comp.contains(document.activeElement);
  if (up && !kbKnown) { kbKnown = true; try { localStorage.setItem(KB, '1'); } catch {} dock(); }
  comp.style.height = up ? vv.height + 'px' : ''; comp.style.top = up ? vv.offsetTop + 'px' : ''; };
dock(); vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit);
let seenDay = today(); document.addEventListener('visibilitychange', () => { if (!document.hidden && seenDay !== today()) { seenDay = today(); render(); } });
const note = t => { $('note').hidden = !t; $('note').textContent = t || ''; };
render();
try { const d = JSON.parse(localStorage.getItem(DK)); if (d?.media && d.rec) { compose({}, d); status('쓰던 일기를 되살렸어요.'); } } catch {}
{ const phone = /iPhone|iPad|iPod/.test(navigator.userAgent), installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  const nag = () => { if (phone && !installed) return note('먼저 공유 버튼 → "홈 화면에 추가"를 눌러 설치하고, 새로 생긴 아이콘으로 열어 주세요. 여기 쓴 일기는 설치한 앱으로 넘어가지 않아요.');
    const b = lastBackup(); note(live().length >= 7 && (!b || daysSince(b) > 30) ? '백업한 지 오래됐어요. 오른쪽 위 ⋯에서 백업해 두면 폰을 잃어버려도 일기는 남아요.' : ''); };
  const redrawSafe = () => { if (!$('sheet').open || C) return; const a = document.activeElement; if ($('sb').contains(a) && a.matches('input,textarea')) return; const y = $('sb').scrollTop; redraw(); $('sb').scrollTop = y; };
  const sub = (name, f) => db.collection(name).onSnapshot(s => { f(s.docs.map(d => ({...d.data(), id:d.id}))); render(); nag(); redrawSafe(); }, () => { $('feed').replaceChildren(); note('이 브라우저에서는 저장 공간을 열 수 없어요. 개인정보 보호 모드라면 끄고 다시 열어 주세요.'); });
  sub('entries', d => { S.entries = d.sort((a, b) => str(a.date) < str(b.date) ? 1 : -1); S.ready = true; });
  sub('journals', d => S.journals = d); sub('meds', d => S.meds = d); sub('medlog', d => { S.logs = Object.fromEntries(d.map(l => [l.id, {...l, date:l.id}])); S.logReady = true; });
}
}

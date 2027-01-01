/* 日本史大図鑑（仮称、旧名 日本史 大家系図図鑑） — 画面の仕様は design/README.md、データ形式は work/data-format.md を参照 */
'use strict';
(() => {
// サイト名（仮称、THOME6）。名称は後で変えられるよう、ここ1か所にまとめる
const SITE_NAME = '日本史大図鑑';
const ERAS = ['神話', '古墳', '飛鳥', '奈良', '平安', '鎌倉', '南北朝', '室町', '戦国', '安土桃山', '江戸', '幕末', '明治', '大正', '昭和'];
const PR = { biological: 0, adoptive: 1, yushi: 2, lineage: 3 };
const SZ = { f: { w: 116, h: 160 }, n: { w: 84, h: 120 }, s: { w: 62, h: 84 } };
const GAP = 14, SGAP = 30, VGAP = 58;
const LIM = { sib: 6, sp: 4, kid: 8, gk: 4 };

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DB = { people: new Map(), list: [], source: '', shards: 1, stats: null, provisional: false, edition: '', clans: [] };
const S = { view: null, focus: null, expanded: new Set(), pathA: null, pathB: null, pathMode: 'all', zEra: 'all', zClan: 'all', zSort: 'era', zLimit: 240, q: '', tEra: null, tClan: null, tPh: null, tq: '', rendered: false, anc: null, ancOpen: new Set(), zoom: 1, keep: null };
const P = id => DB.people.get(id);

/* ───────── 表示用の小道具 ───────── */
const yr = d => (d && d.year != null ? `${d.year}${d.approx ? '頃' : ''}` : '?');
const yrs = p => (p.birth?.year == null && p.death?.year == null ? '生没年不詳' : `${yr(p.birth)}–${yr(p.death)}`);
function kyonen(p) {
  const b = p.birth?.year, d = p.death?.year;
  if (b == null || d == null) return '享年不詳';
  return p.birth.approx || p.death.approx ? `享年${d - b + 1}頃` : `享年${d - b + 1}（数え）`;
}
const birthKey = p => p.birth?.year ?? (p.death?.year != null ? p.death.year - 40 : 99999);
const byBirth = (a, b) => birthKey(a) - birthKey(b);
const HIST = { historical: '史実', legendary: '伝承', disputed: '実在に議論あり' };

function ph(p, opt = {}) {
  const g = p.gender === 'female' ? 'f' : p.gender === 'male' ? 'm' : 'u';
  const tag = opt.tag && p.historicity !== 'historical' ? `<span class="tag">${p.historicity === 'legendary' ? '伝承' : '議論あり'}</span>` : '';
  if (p.img) return `<span class="ph"><img src="img/${opt.big ? 'portrait' : 'thumb'}/${esc(p.id)}.webp" alt="" loading="lazy" decoding="async">${tag}</span>`;
  const hair = g === 'f' ? '<path d="M31 46C29 18 71 18 69 46L74 100H26Z" opacity=".75"/>' : g === 'm' ? '<path d="M37 30C38 14 62 14 63 30Z"/>' : '';
  return `<span class="ph g-${g}${p.historicity === 'legendary' ? ' legendary' : ''}"><svg class="sil" viewBox="0 0 100 100" preserveAspectRatio="xMidYMax meet" aria-hidden="true">${hair}<ellipse cx="50" cy="42" rx="14" ry="17"/><path d="M12 100C14 74 33 64 50 64S86 74 88 100Z"/></svg>${tag}</span>`;
}

/* ───────── 検索 ───────── */
const KYU = { 澤: '沢', 邊: '辺', 邉: '辺', 濱: '浜', 齋: '斎', 齊: '斉', 嶋: '島', 國: '国', 條: '条', 藏: '蔵', 德: '徳', 髙: '高', 﨑: '崎', 櫻: '桜', 廣: '広', 實: '実', 與: '与', 傳: '伝', 惠: '恵', 榮: '栄', 禮: '礼', 壽: '寿', 圓: '円', 龜: '亀', 鷗: '鴎', 眞: '真' };
const norm = s => String(s ?? '').normalize('NFKC')
  .replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
  .replace(/./gu, c => KYU[c] || c)
  .replace(/[\s・･、。,.「」『』（）()〈〉\-ー－]/g, '').toLowerCase();
// 読みの分からない人物は kana が空。画面には「読み不詳」と出す（T928）
// 氏名空欄の親（実父不明・実母不明。unknown）は読みも出さない
const kanaOf = p => p.unknown ? '' : p.kana || '読み不詳';
function indexPeople() {
  for (const p of DB.list) {
    p._n = [norm(p.name), norm(p.kana)];
    p._a = (p.aliases || []).flatMap(a => [norm(a.name), norm(a.kana)]).filter(Boolean);
  }
}
function search(q, limit = 10) {
  const n = norm(q);
  if (!n) return [];
  const hit = [];
  for (const p of DB.list) {
    if (p.unknown) continue; // 氏名空欄の親は検索に出さない
    let s = -1;
    if (p._n[0].startsWith(n)) s = 0;
    else if (p._n[1].startsWith(n)) s = 1;
    else if (p._n.some(x => x.includes(n))) s = 2;
    else if (p._a.some(x => x.startsWith(n))) s = 3;
    else if (p._a.some(x => x.includes(n))) s = 4;
    if (s >= 0) hit.push([s, p]);
  }
  hit.sort((a, b) => a[0] - b[0] || byBirth(a[1], b[1]));
  return hit.slice(0, limit).map(h => h[1]);
}
const srow = (p, i, sel) => `<button class="srow" type="button" role="option" data-id="${esc(p.id)}" aria-selected="${i === sel}">${ph(p)}<span><b>${esc(p.name)}</b><small>${esc(kanaOf(p))}・${esc(yrs(p))}${p.titles?.[0] ? '・' + esc(p.titles[0]) : ''}</small></span></button>`;

/* ───────── 関係の整理 ───────── */
const uniq = arr => { const seen = new Set(); return arr.filter(l => !seen.has(l.id) && seen.add(l.id)); };
const gOrder = l => (P(l.id).gender === 'male' ? 0 : 1);
const parentsOf = p => uniq([...(p.up || [])].sort((a, b) => PR[a.kind] - PR[b.kind] || gOrder(a) - gOrder(b)));
const childrenOf = p => uniq([...(p.down || [])].sort((a, b) => PR[a.kind] - PR[b.kind])).sort((a, b) => byBirth(P(a.id), P(b.id)));
const spousesOf = p => [...(p.spouses || [])].sort((a, b) => (a.order ?? 99) - (b.order ?? 99) || byBirth(P(a.id), P(b.id)));
function siblingsOf(p) {
  const out = new Map();
  for (const u of p.up || []) {
    if (u.kind !== 'biological' && u.kind !== 'adoptive') continue;
    for (const d of P(u.id).down || []) if ((d.kind === 'biological' || d.kind === 'adoptive') && d.id !== p.id && !out.has(d.id)) out.set(d.id, { id: d.id });
  }
  for (const s of p.siblings || []) if (!out.has(s.id)) out.set(s.id, { id: s.id, explicit: true, kind: s.kind, d: s.d });
  return [...out.values()].sort((a, b) => byBirth(P(a.id), P(b.id)));
}
function siblingLabel(p, q, link) {
  const pb = (p.up || []).filter(u => u.kind === 'biological').map(u => u.id);
  const qb = (q.up || []).filter(u => u.kind === 'biological').map(u => u.id);
  const shared = pb.filter(id => qb.includes(id));
  let half = '';
  if (link?.kind === 'half') half = 'HALF';
  else if (pb.length === 2 && qb.length === 2 && shared.length === 1) half = P(shared[0]).gender === 'male' ? '異母' : '異父';
  const older = p.birth?.year != null && q.birth?.year != null ? q.birth.year < p.birth.year : null;
  const word = q.gender === 'female' ? (older == null ? '姉妹' : older ? '姉' : '妹') : (older == null ? '兄弟' : older ? '兄' : '弟');
  return half === 'HALF' ? `${word}（片親のみ同じ）` : half + word;
}
/* 父母の枠の状態（企画書 §4.1 の6）。記録なし・親を持たない・調査中を区別する */
const SLOT_TEXT = { unrecorded: '記録なし', none: '史料上、親を持たない', unresearched: '調査中' };
const SLOT_CLS = { unrecorded: 'st-r', none: 'st-n', unresearched: 'st-u' };
const bioParents = p => (p.up || []).filter(l => l.kind === 'biological' && !l.d);
const altParents = p => (p.up || []).filter(l => l.kind === 'biological' && l.d);
function slotParents(p) { // 異説でない実親を父・母の枠に振り分ける
  const out = { father: null, mother: null };
  for (const l of bioParents(p)) {
    const g = P(l.id).gender;
    if (g === 'male' && !out.father) out.father = l; else if (g === 'female' && !out.mother) out.mother = l;
    else if (!out.father && !p.slot.father) out.father = l; else if (!out.mother) out.mother = l;
  }
  return out;
}
const slotChecked = (p, key) => p.parentStatus?.[key]?.checked || [];
const srcText = (p, id) => { const r = p.rn?.[id]; return r?.src?.length ? r.src.join('・') : ''; };
function upLabel(target, l) {
  const m = target.gender === 'male';
  if (l.kind === 'biological') return m ? '父' : '母';
  if (l.kind === 'adoptive') return m ? '養父' : '養母';
  if (l.kind === 'yushi') return m ? '猶父' : '猶母';
  return l.gen ? `${l.gen}代前の祖先` : '祖先（代数不詳）';
}
function downLabel(l) {
  if (l.kind === 'biological') return '子';
  if (l.kind === 'adoptive') return '養子';
  if (l.kind === 'yushi') return '猶子';
  return l.gen ? `${l.gen}代あとの子孫` : '子孫（代数不詳）';
}

/* ───────── 家系図の配置 ───────── */
function layout(fid) {
  const F = P(fid);
  const nodes = new Map(), rows = { '-2': [], '-1': [], 0: [], 1: [], 2: [] };
  const add = (id, row, size, dx, meta = {}) => {
    if (nodes.has(id)) return null;
    const n = { id, row, size, dx, w: SZ[size].w, h: SZ[size].h, ...meta };
    nodes.set(id, n); rows[row].push(n); return n;
  };
  const more = (key, row, size, dx, count, meta = {}) => add('more:' + key, row, size, dx, { more: key, count, ...meta });
  const ex = k => S.expanded.has(fid + ':' + k);

  add(fid, 0, 'f', 0);
  // 兄弟姉妹（左）
  let sibs = siblingsOf(F), hiddenSib = 0;
  if (sibs.length > LIM.sib && !ex('sib')) {
    const fb = birthKey(F);
    const keep = new Set([...sibs].sort((a, b) => Math.abs(birthKey(P(a.id)) - fb) - Math.abs(birthKey(P(b.id)) - fb)).slice(0, LIM.sib).map(s => s.id));
    hiddenSib = sibs.length - keep.size; sibs = sibs.filter(s => keep.has(s.id));
  }
  let cx = -SZ.f.w / 2 - GAP;
  for (const s of [...sibs].reverse()) { add(s.id, 0, 'n', cx - SZ.n.w / 2, { sib: s }); cx -= SZ.n.w + GAP; }
  if (hiddenSib) more('sib', 0, 'n', cx - SZ.n.w / 2, hiddenSib);
  // 配偶者（右）
  let sps = spousesOf(F), hiddenSp = 0;
  if (sps.length > LIM.sp && !ex('sp')) { hiddenSp = sps.length - LIM.sp; sps = sps.slice(0, LIM.sp); }
  let rx = SZ.f.w / 2 + SGAP;
  sps.forEach((s, i) => { add(s.id, 0, 'n', rx + SZ.n.w / 2, { spIdx: i }); rx += SZ.n.w + SGAP; });
  if (hiddenSp) more('sp', 0, 'n', rx + SZ.n.w / 2, hiddenSp);

  // 親（上1段）
  // 父母の枠：実親（父・母）→ 養親など → 「別の伝え」の親。うまらない枠は状態のカード（調査中・記録なし・親を持たない）
  const sp0 = slotParents(F), ps = [];
  // 氏名空欄の親（実父不明・実母不明）からは、さらに遡らない（枠も出さない）
  if (!F.unknown) {
    ps.push(sp0.father ? { id: sp0.father.id } : { id: 'slot:father', slot: 'father' });
    ps.push(sp0.mother ? { id: sp0.mother.id } : { id: 'slot:mother', slot: 'mother' });
  }
  for (const l of parentsOf(F)) if (l.kind !== 'biological' && !ps.some(x => x.id === l.id)) ps.push({ id: l.id });
  for (const l of altParents(F)) if (!ps.some(x => x.id === l.id)) ps.push({ id: l.id, alt: true });
  const row0core = rows[0].filter(n => !n.more && !n.spIdx && n.spIdx !== 0);
  const pc = row0core.reduce((a, n) => a + n.dx, 0) / row0core.length;
  placeRow(ps.map((x, i) => ({ id: x.id, size: 'n', gapBefore: x.alt && !ps[i - 1]?.alt ? SGAP * 2 : i === 1 ? SGAP : GAP })), pc)
    .forEach(([id, dx], i) => add(id, -1, 'n', dx, ps[i].slot ? { slot: ps[i].slot, st: F.slot[ps[i].slot] || 'unresearched' } : ps[i].alt ? { alt: true } : {}));
  // 祖父母（上2段）
  for (const n of [...rows['-1']]) {
    if (n.slot) continue;
    const gps = parentsOf(P(n.id)).filter(l => !l.d).slice(0, 2);
    placeRow(gps.map(l => ({ id: l.id, size: 's', gapBefore: SGAP - 8 })), n.dx).forEach(([id, dx]) => add(id, -2, 's', dx));
  }

  // 子（下1段）：配偶者ごと → その他 → 系譜上の子孫
  let kids = childrenOf(F), hiddenKid = 0;
  if (kids.length > LIM.kid && !ex('kid')) { hiddenKid = kids.length - LIM.kid; kids = kids.slice(0, LIM.kid); }
  const groups = new Map([['self', []]]);
  sps.forEach(s => groups.set(s.id, []));
  groups.set('lineage', []);
  for (const k of kids) {
    if (k.kind === 'lineage') { groups.get('lineage').push(k); continue; }
    const other = (P(k.id).up || []).find(u => u.kind === 'biological' && u.id !== fid && groups.has(u.id));
    groups.get(other ? other.id : 'self').push(k);
  }
  let lastC = 0, placed = false;
  for (const [g, list] of groups) {
    if (!list.length) continue;
    let c = 0;
    if (g === 'lineage') c = placed ? lastC + (SZ.n.w + GAP) * 1.5 : 0;
    else if (g !== 'self') { const s = nodes.get(g); c = s.dx - s.w / 2 - SGAP / 2; }
    list.forEach((k, i) => add(k.id, 1, 'n', c + (i - (list.length - 1) / 2) * (SZ.n.w + GAP)));
    lastC = placed ? Math.max(lastC, c + ((list.length - 1) / 2) * (SZ.n.w + GAP)) : c + ((list.length - 1) / 2) * (SZ.n.w + GAP);
    placed = true;
  }
  if (hiddenKid) more('kid', 1, 'n', lastC + SZ.n.w + GAP, hiddenKid);
  // 孫（下2段）
  for (const n of [...rows[1]]) {
    if (n.more) continue;
    const gk = childrenOf(P(n.id));
    const show = gk.slice(0, LIM.gk);
    show.forEach((k, i) => add(k.id, 2, 's', n.dx + (i - (show.length - (gk.length > LIM.gk ? 0 : 1)) / 2) * (SZ.s.w + GAP)));
    if (gk.length > LIM.gk) more('go:' + n.id, 2, 's', n.dx + (show.length / 2) * (SZ.s.w + GAP), gk.length - LIM.gk, { go: n.id });
  }

  // 重なりの解消（中段は固定）
  for (const r of ['-2', '-1', '1', '2']) {
    const arr = rows[r]; if (!arr.length) continue;
    const x = [];
    arr.forEach((n, i) => { x[i] = i ? Math.max(n.dx, x[i - 1] + arr[i - 1].w / 2 + GAP + n.w / 2) : n.dx; });
    const shift = arr.reduce((a, n, i) => a + (x[i] - n.dx), 0) / arr.length;
    arr.forEach((n, i) => { n.x = x[i] - shift; });
  }
  rows[0].forEach(n => { n.x = n.dx; });
  let y = 0;
  for (const r of ['-2', '-1', 0, 1, 2]) {
    if (!rows[r].length) continue;
    const h = Math.max(...rows[r].map(n => n.h));
    rows[r].forEach(n => { n.y = y + (h - n.h) / 2; });
    y += h + VGAP;
  }
  return { nodes, height: y - VGAP, fid };
}
function placeRow(items, center) {
  if (!items.length) return [];
  let x = 0; const xs = [];
  items.forEach((it, i) => { if (i) x += SZ[items[i - 1].size].w / 2 + it.gapBefore + SZ[it.size].w / 2; xs.push(x); });
  const off = center - x / 2;
  return items.map((it, i) => [it.id, xs[i] + off]);
}

/* ───────── 線 ───────── */
function lines(L) {
  const out = [], N = L.nodes, real = [...N.values()].filter(n => !n.more && !n.slot);
  const cy = n => n.y + n.w / 2;
  // 婚姻
  const done = new Set();
  for (const n of real) for (const s of P(n.id).spouses || []) {
    const m = N.get(s.id);
    if (!m || m.more || m.row !== n.row) continue;
    const key = [n.id, s.id].sort().join('|');
    if (done.has(key)) continue; done.add(key);
    const [a, b] = n.x < m.x ? [n, m] : [m, n];
    const yy = Math.min(cy(a), cy(b)) + (b.spIdx ?? a.spIdx ?? 0) * 8;
    const x0 = a.x + a.w / 2, x1 = b.x - b.w / 2;
    out.push(`<path class="sp${s.d ? ' disp' : ''}" d="M${x0} ${yy - 1.6}H${x1}M${x0} ${yy + 1.6}H${x1}"/>`);
  }
  // 親子（同じ親の組ごとに束ねる）
  const groups = new Map();
  for (const c of real) {
    const vis = uniq([...(P(c.id).up || [])]).filter(l => { const m = N.get(l.id); return m && m.row === c.row - 1; });
    const bio = vis.filter(l => l.kind === 'biological' && !l.d);
    const put = (key, pars, link) => { if (!groups.has(key)) groups.set(key, { pars, kind: link.kind, kids: [] }); groups.get(key).kids.push({ n: c, l: link }); };
    if (bio.length === 2) put('B:' + bio.map(l => l.id).sort().join('|'), bio.map(l => N.get(l.id)), { kind: 'biological' });
    else if (bio.length === 1) put(`1:${bio[0].id}:biological`, [N.get(bio[0].id)], bio[0]);
    for (const l of vis) if (l.kind !== 'biological' || l.d) put(`1:${l.id}:${l.kind}${l.d ? ':d' : ''}`, [N.get(l.id)], l);
  }
  let gi = 0;
  for (const g of groups.values()) {
    let sx, sy;
    if (g.pars.length === 2) {
      const [a, b] = [...g.pars].sort((p, q) => p.x - q.x);
      const gap = b.x - b.w / 2 - (a.x + a.w / 2);
      sx = b.x - b.w / 2 - Math.min(SGAP, Math.max(gap, 0)) / 2;
      sy = Math.min(cy(a), cy(b)) + (b.spIdx ?? 0) * 8;
    } else { const p = g.pars[0]; sx = p.x; sy = p.y + p.h - 2; }
    const top = Math.min(...g.kids.map(k => k.n.y));
    const barY = top - VGAP / 2 + ((gi++ % 3) - 1) * 5;
    const xs = g.kids.map(k => k.n.x);
    const kc = { adoptive: 'adopt', yushi: 'yushi', lineage: 'lineage' }[g.kind] || '';
    const allD = g.kids.every(k => k.l.d);
    out.push(`<path class="${kc}${allD ? ' disp' : ''}" d="M${sx} ${sy}V${barY}M${Math.min(sx, ...xs)} ${barY}H${Math.max(sx, ...xs)}"/>`);
    for (const { n, l } of g.kids) {
      out.push(`<path class="${kc}${l.d ? ' disp' : ''}" d="M${n.x} ${barY}V${n.y}"/>`);
      if (g.kind === 'lineage') {
        const t = l.gen ? `${l.gen}代` : '数代', w = t.length * 10 + 10, my = (barY + n.y) / 2;
        out.push(`<g class="gen"><rect x="${n.x - w / 2}" y="${my - 7.5}" width="${w}" height="15" rx="3"/><text x="${n.x}" y="${my}">${t}</text></g>`);
      }
    }
  }
  // 親が表示されていない兄弟姉妹（明示的な sibling 関係）
  const F = N.get(L.fid);
  for (const n of real) {
    if (n.row !== 0 || !n.sib?.explicit) continue;
    const yTop = Math.min(n.y, F.y) - 12;
    out.push(`<path class="sib${n.sib.d ? ' disp' : ''}" d="M${n.x} ${n.y}V${yTop}H${F.x}V${F.y}"/>`);
  }
  return out.join('');
}

/* ───────── 家系図の描画 ───────── */
const vTree = $('#v-tree'), stage = $('#stage');
function cardHTML(n) {
  if (n.more) {
    const label = n.go ? `${esc(P(n.go).name)}の子をすべて見る` : 'ほかの人物を表示';
    return `<button class="card ${n.size} more" type="button" data-more="${esc(n.more)}" ${n.go ? `data-go="${esc(n.go)}"` : ''} style="left:${n.left}px;top:${n.top}px;width:${n.w}px" aria-label="${label}"><span class="ph">＋${n.count}</span><span class="nm">${n.go ? 'ほか' : 'ほかに'}${n.count}人</span></button>`;
  }
  if (n.slot) {
    const who = n.slot === 'father' ? '父' : '母';
    return `<a class="card ${n.size} ghost ${SLOT_CLS[n.st]}" href="#/a/${encodeURIComponent(S.focus)}" style="left:${n.left}px;top:${n.top}px;width:${n.w}px" aria-label="${who}：${SLOT_TEXT[n.st]}"><span class="ph"><b>${who}</b><i>${n.st === 'none' ? '親を持たない' : SLOT_TEXT[n.st]}</i></span><span class="nm">${who}の枠</span></a>`;
  }
  const p = P(n.id), size = n.id === S.focus ? 'f' : n.size;
  return `<a class="card ${size}${n.alt ? ' alt' : ''}" href="#/p/${encodeURIComponent(n.id)}" data-id="${esc(n.id)}" style="left:${n.left}px;top:${n.top}px;width:${n.w}px">${ph(p, { tag: true })}<span class="nm">${esc(p.name)}</span><span class="yr">${n.alt ? '別の伝え' : esc(yrs(p))}</span></a>`;
}
/* 拡大縮小（T044B）：図は等倍で組み、内側の層（.zin）を transform で縮尺する。線とカードは同じ層にあるのでずれない。
   #stage は縮尺後の大きさ（画面より小さいときは画面の大きさ）にして、スクロールの範囲を合わせる。 */
const ZMIN = 0.35, ZMAX = 2.2, Z = { W: 0, H: 0, ox: 0, oy: 0, fx: 0, fy: 0 };
function sizeStage() {
  const z = S.zoom, cw = vTree.clientWidth, ch = vTree.clientHeight;
  const w = Z.W * z, h = Z.H * z;
  Z.ox = Math.max(0, (cw - w) / 2); Z.oy = Math.max(0, (ch - h) / 2);
  // 縮小しても最下段を倍率ボタンより上まで動かせるようにする。
  const extra = Math.max(0, 64 - (S.direct ? ch/2 : 64) * z);
  stage.style.width = Math.max(w, cw) + 'px'; stage.style.height = Math.max(h + extra, ch) + 'px';
  const zin = stage.firstElementChild;
  if (zin) { zin.style.transform = `translate(${Z.ox}px,${Z.oy}px) scale(${z})`; }
  updZoomUI();
}
// 画面上の点 (px,py) にある図の点（等倍の座標）
const toContent = (px, py) => ({ x: (vTree.scrollLeft + px - Z.ox) / S.zoom, y: (vTree.scrollTop + py - Z.oy) / S.zoom });
const scrollToContent = (c, px, py) => { vTree.scrollLeft = c.x * S.zoom + Z.ox - px; vTree.scrollTop = c.y * S.zoom + Z.oy - py; };
// 画面の中心が中心人物からどれだけ離れているか（回転・幅の変化・詳細の開閉で同じ所を保つ）
function keepView() { const c = toContent(vTree.clientWidth / 2, vTree.clientHeight / 2); return { rx: c.x - Z.fx, ry: c.y - Z.fy }; }
function setZoom(nz, px, py) {
  nz = Math.min(ZMAX, Math.max(ZMIN, Math.round(nz * 1000) / 1000));
  let c;
  if (px == null) {
    px = vTree.clientWidth / 2; py = vTree.clientHeight / 2;
    if (Z.ox > 0 || Z.oy > 0) { // 図全体が画面に収まっているときは、中心人物を基準にする
      const fx = Z.fx * S.zoom + Z.ox - vTree.scrollLeft, fy = Z.fy * S.zoom + Z.oy - vTree.scrollTop;
      px = Math.min(Math.max(fx, 0), vTree.clientWidth); py = Math.min(Math.max(fy, 0), vTree.clientHeight);
      c = { x: Z.fx, y: Z.fy };
    }
  }
  c = c || toContent(px, py);
  S.zoom = nz; sizeStage(); scrollToContent(c, px, py); S.keep = keepView(); queuePaint();
}
function updZoomUI() {
  const zb = $('#zoombar'); if (!zb) return;
  zb.querySelector('[data-z="1"]').textContent = Math.round(S.zoom * 100) + '%';
  zb.querySelector('[data-z="-"]').disabled = S.zoom <= ZMIN + 1e-6;
  zb.querySelector('[data-z="+"]').disabled = S.zoom >= ZMAX - 1e-6;
}
/* 直系表示。上向きと下向きを別々に探索し、祖先から他の子に降りない。 */
const directBar = document.createElement('div');
directBar.className = 'directbar';
directBar.hidden = true;
directBar.innerHTML = `
  <button type="button" id="direct-toggle" aria-pressed="false">直系のみ</button>
  <button type="button" id="direct-home" title="中心人物へ戻る"></button>
  <button type="button" id="direct-options" aria-expanded="false" aria-controls="direct-panel">表示設定 ▾</button>
  <div hidden id="direct-panel">
    <strong>直系の範囲</strong>
    <label><input type="checkbox" checked data-opt="adopt"> 養親・養子を含める</label>
    <label><input type="checkbox" data-opt="extra"> 猶親・系譜も辿る</label>
    <label><input type="checkbox" data-opt="alt"> 異説の親子関係も表示</label>
    <label><input type="checkbox" data-opt="slots"> 父母の空き枠を表示</label>
    <label><input type="checkbox" data-opt="short"> 前後6世代に絞る</label>
    <p>上に父母双方の祖先、下に子孫を表示。世代は最短経路で数え、系譜の中略は1段とします。</p>
    <button type="button" class="btn" id="direct-done">閉じる</button>
  </div>`;
$('#main').appendChild(directBar);
const options = { adopt:true, extra:false, alt:false, slots:false, short:false };
const toggle = $('#direct-toggle'), home = $('#direct-home'), settings = $('#direct-options'), panel = $('#direct-panel');
const detailId = () => S.direct && S.view === 'tree' && S.inspect || S.focus;
function menu(open) {
  panel.hidden = !open;
  settings.setAttribute('aria-expanded', String(open));
}
function directUI() {
  directBar.hidden = S.view !== 'tree';
  directBar.classList.toggle('active', !!S.direct);
  vTree.classList.toggle('direct', !!S.direct);
  toggle.textContent = S.direct ? '通常に戻る' : '直系のみ';
  toggle.setAttribute('aria-pressed', String(!!S.direct));
  home.hidden = settings.hidden = !S.direct;
  menu(false);
}
toggle.onclick = () => { location.hash = (S.direct ? '#/p/' : '#/l/') + encodeURIComponent(S.focus); };
settings.onclick = () => menu(panel.hidden);
$('#direct-done').onclick = () => { menu(false); settings.focus(); };
document.addEventListener('pointerdown', e => { if (!directBar.contains(e.target)) menu(false); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !panel.hidden) { menu(false); settings.focus(); e.stopImmediatePropagation(); }
});
panel.onchange = e => {
  options[e.target.dataset.opt] = e.target.checked;
  renderTree(false);
};
let graph, painted = new Map(), drawFrame;
const allowLink = l => (!l.d || options.alt) && (l.kind === 'biological' ||
  (l.kind === 'adoptive' ? options.adopt : options.extra));
function directLayout(fid) {
  const key = fid + JSON.stringify(options);
  if (graph?.key === key) return graph;
  const root = { id:fid, row:0, x:0, size:'f', ...SZ.f };
  const byId = new Map([[fid,root]]), rows = [[root]], totals = [];
  for (const sign of [-1,1]) {
    const dir = sign < 0 ? 'up' : 'down';
    let level = [root], count = 0;
    for (let depth=1;level.length && (!options.short || depth<=6);depth++) {
      const next = [];
      for (const from of level) {
        if (from.ref || from.slot) continue;
        const p = P(from.id);
        const links = p[dir].filter(allowLink).sort((a,b) => (a.d||0)-(b.d||0) ||
          PR[a.kind]-PR[b.kind] || (sign>0 ? byBirth(P(a.id),P(b.id)) : 0));
        if (options.slots && sign < 0) for (const slot of ['father','mother']) {
          if (p.slot[slot]) links.push({slot,st:p.slot[slot],kind:'biological'});
        }
        for (const link of links) {
          const ref = byId.has(link.id);
          const n = { id:link.id, row:sign*depth, from, link, ref, slot:link.slot, st:link.st,
            size:'n', ...SZ.n, h:ref?54:link.slot?114:142 };
          if (!ref && !link.slot) { byId.set(n.id,n); count++; }
          next.push(n);
        }
      }
      if (!next.length) break;
      // 同じ親から伸びるカードを隣り合わせにし、行の中心のずれを抑える。
      next.forEach((n,i) => { n.x = (i-(next.length-1)/2)*112; });
      sign<0 ? rows.unshift(next) : rows.push(next);
      level = next;
    }
    totals.push(count);
  }
  let y=0, half=0, index=0;
  for (const row of rows) {
    const h=Math.max(...row.map(n=>n.h));
    for (const n of row) {
      n.y=y+(h-n.h)/2; n.key=String(index++);
      half=Math.max(half,Math.abs(n.x)+n.w/2);
    }
    y+=h+54;
  }
  return {key,rows,byId,root,totals,half,height:y-54};
}
function directCard(n) {
  const p=P(n.id);
  if(n.ref) return `<button class="refcard" type="button" data-ref="${esc(n.id)}"><span>${esc(p.name)}</span><small>${n.link.d?'異説・':''}既出 →</small></button>`;
  if(n.slot) return `<a class="emptyslot" href="#/a/${encodeURIComponent(n.from.id)}">${n.slot==='father'?'父':'母'}<small>${SLOT_TEXT[n.st]}</small></a>`;
  const flags=[];
  if(n.link?.d) flags.push('異説');
  if(n.link?.kind==='lineage') flags.push(n.link.gen ? n.link.gen+'代' : '系譜');
  if(!options.extra && p.up.some(l=>l.kind==='yushi')) flags.push('猶親あり');
  if(!options.alt && p.up.some(l=>l.d)) flags.push('異説あり');
  return cardHTML(n).replace('href="#/p/', 'href="#/l/').replace('</a>',(flags.length?'<small class="relflag">'+flags.join('・')+'</small>':'')+'</a>');
}
function paintDirect() {
  if (!S.direct || S.view!=='tree' || !graph || !stage.querySelector('.directnodes')) return;
  const layer=stage.querySelector('.directnodes'), z=S.zoom;
  const {x,y}=toContent(-180,-200), right=x+(vTree.clientWidth+360)/z, bottom=y+(vTree.clientHeight+400)/z;
  const visible=new Set(), labels=[];
  for (const row of graph.rows) {
    const first=row[0], cy=first.top+first.h/2;
    if(cy<y-100 || cy>bottom+100) continue;
    const d=first.row;
    labels.push(`<span style="top:${Z.oy+cy*z}px;left:${vTree.scrollLeft+3}px">${d===0?'本人':d<0?-d+'代前':d===1?'子':d===2?'孫':d+'代後'}</span>`);
    for(const n of row) {
      if(n.cx<x-60 || n.cx>right+60) continue;
      visible.add(n.key);
      if(painted.has(n.key)) continue;
      layer.insertAdjacentHTML('beforeend',directCard(n));
      const el=layer.lastElementChild;
      el.style.left=n.left+'px'; el.style.top=n.top+'px'; el.style.width=n.w+'px';
      painted.set(n.key,el);
    }
  }
  for(const [key,el] of painted) if(!visible.has(key) && el!==document.activeElement) {el.remove();painted.delete(key);}
  stage.lastElementChild.innerHTML=labels.join('');
}
function queuePaint(){
  if(!S.direct || drawFrame) return;
  drawFrame=setTimeout(()=>{drawFrame=0;paintDirect();},16);
}
vTree.addEventListener('scroll',queuePaint,{passive:true});
function jumpTo(id) {
  const n=graph.byId.get(id);
  if(!n) return;
  scrollToContent({x:n.cx,y:n.top+n.h/2},vTree.clientWidth/2,vTree.clientHeight/2);
  S.keep=keepView(); paintDirect();
  const card=painted.get(n.key);
  if(card){ card.focus({preventScroll:true}); card.classList.add('found'); setTimeout(()=>card.classList.remove('found'),1500); }
}
home.onclick=()=>jumpTo(S.focus);
function renderDirect(keep){
  graph=directLayout(S.focus); painted.clear();
  const {rows,root,half,height,totals}=graph, cw=vTree.clientWidth,ch=vTree.clientHeight;
  const ox=half+cw/2, oy=ch/2;
  Z.W=ox*2; Z.H=height+ch; Z.fx=ox; Z.fy=root.y+oy+root.h/2;
  const paths=[];
  for(const row of rows) for(const n of row){
    n.cx=n.x+ox;n.left=n.cx-n.w/2;n.top=n.y+oy;
    if(!n.from) continue;
    const a=n.row<0?n:n.from, b=n.row<0?n.from:n;
    const y1=a.y+oy+(a.slot?40:a.ref?a.h:SZ[a.size].h),y2=b.y+oy,mid=(y1+y2)/2;
    const cls=n.link.d?'variant':({adoptive:'adopt',yushi:'yushi',lineage:'gapline'})[n.link.kind]||'';
    paths.push(`<path class="${cls}" d="M${a.x+ox} ${y1} C${a.x+ox} ${mid} ${b.x+ox} ${mid} ${b.x+ox} ${y2}"/>`);
  }
  home.innerHTML=`<b>◎ ${esc(P(S.focus).name)}</b><small>${options.short?'前後6世代':'全世代'} · 祖先${totals[0]}人 / 子孫${totals[1]}人</small>`;
  stage.innerHTML=`<div class="zin" style="width:${Z.W}px;height:${Z.H}px"><svg class="lines" width="${Z.W}" height="${Z.H}" aria-hidden="true">${paths.join('')}</svg><div class="directnodes"></div></div><div class="genlabels" aria-hidden="true"></div>`;
  sizeStage();
  scrollToContent({x:Z.fx+(keep?.rx||0),y:Z.fy+(keep?.ry||0)},cw/2,ch/2);
  S.keep=keepView(); S.rendered=true; paintDirect();
}
function renderTree(animate, keep) {
  if (!S.focus) return;
  if (S.direct) return renderDirect(keep);
  painted.clear();
  const before = new Map();
  if (animate) stage.querySelectorAll('.card[data-id]').forEach(el => before.set(el.dataset.id, el.getBoundingClientRect()));
  const L = layout(S.focus), ns = [...L.nodes.values()];
  const minX = Math.min(...ns.map(n => n.x - n.w / 2)), maxX = Math.max(...ns.map(n => n.x + n.w / 2));
  const cw = vTree.clientWidth, ch = vTree.clientHeight;
  const padX = Math.max(40, cw / 2 - 40), padY = 36;
  const W = maxX - minX + padX * 2, H = Math.max(L.height + padY + 64, ch - 1);
  const ox = padX - minX, oy = Math.max(padY, (H - L.height - 28) / 2);
  ns.forEach(n => { n.x += ox; n.y += oy; n.left = n.x - n.w / 2; n.top = n.y; });
  Z.W = W; Z.H = H;
  stage.innerHTML = `<div class="zin" style="width:${W}px;height:${H}px"><svg class="lines" width="${W}" height="${H}" aria-hidden="true">${lines(L)}</svg>` + ns.map(cardHTML).join('') + '</div>';
  const f = L.nodes.get(S.focus);
  Z.fx = f.x; Z.fy = f.y + f.h / 2;
  sizeStage();
  const k = keep || { rx: 0, ry: 0 };
  scrollToContent({ x: Z.fx + k.rx, y: Z.fy + k.ry }, cw / 2, ch / 2);
  S.keep = keepView();
  S.rendered = true;
  if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  stage.querySelector('svg').animate([{ opacity: 0 }, { opacity: 1 }], { duration: 500, easing: 'ease-out' });
  stage.querySelectorAll('.card').forEach(el => {
    const o = before.get(el.dataset.id), r = el.getBoundingClientRect();
    if (o) el.animate([{ transform: `translate(${(o.left - r.left) / S.zoom}px,${(o.top - r.top) / S.zoom}px) scale(${o.width / r.width})`, transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 450, easing: 'cubic-bezier(.2,.7,.2,1)' });
    else el.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'ease-out' });
  });
}
// バーはブラウザに任せ、図の上でだけマウスを追う。
let pan = null, skipClick = false;
function panOrigin(e) {
  return {id:e.pointerId,x:e.clientX,y:e.clientY,left:vTree.scrollLeft,top:vTree.scrollTop};
}
stage.addEventListener('pointerdown', e => {
  skipClick = false;
  if (e.pointerType !== 'mouse' || e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
  pan = panOrigin(e);
});
stage.addEventListener('dragstart', e => e.preventDefault());
window.addEventListener('pointermove', e => {
  if (pan?.id !== e.pointerId) return;
  if (!(e.buttons & 1)) return stopPan();
  const dx=e.clientX-pan.x, dy=e.clientY-pan.y;
  if (!pan.active) {
    if (Math.hypot(dx,dy)<6) return;
    stage.setPointerCapture(e.pointerId);
    pan.active=true;
    vTree.classList.add('dragging');
  }
  pan.last=e;
  vTree.scrollTo(pan.left-dx,pan.top-dy);
});
function stopPan() {
  if (!pan) return;
  const {id,active}=pan;
  pan=null;
  if (active) {
    skipClick=true;
    setTimeout(()=>{skipClick=false;},0);
    vTree.classList.remove('dragging');
    if (stage.hasPointerCapture(id)) stage.releasePointerCapture(id);
  }
}
for (const type of ['pointerup','pointercancel','lostpointercapture']) {
  window.addEventListener(type,e=>{if (pan?.id===e.pointerId) stopPan();});
}
window.addEventListener('blur',stopPan);
window.addEventListener('keydown',e=>{
  if (pan && e.key==='Escape') { e.stopImmediatePropagation(); stopPan(); }
},true);
vTree.addEventListener('click',e=>{
  if (skipClick && e.detail) { skipClick=false; e.preventDefault(); e.stopImmediatePropagation(); }
},true);
stage.addEventListener('click', e => {
  if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  if (Date.now() - pinchAt < 450) { e.preventDefault(); e.stopPropagation(); return; }
  const m = e.target.closest('[data-more]');
  if (m) {
    if (m.dataset.go) { location.hash = '#/p/' + encodeURIComponent(m.dataset.go); return; }
    const k = S.focus + ':' + m.dataset.more;
    S.expanded.has(k) ? S.expanded.delete(k) : S.expanded.add(k);
    renderTree(true); return;
  }
  const c = e.target.closest('.card[data-id]');
  if (S.direct) {
    const ref=e.target.closest('[data-ref]');
    if(ref) { jumpTo(ref.dataset.ref); return; }
    if(c) { e.preventDefault(); S.inspect=c.dataset.id; renderSheet(); openSheet(); }
    return;
  }
  if (c && c.dataset.id === S.focus) { e.preventDefault(); openSheet(); }
});

/* 2本指の拡大縮小（スマホ）・ctrl+ホイール／トラックパッドのピンチ（PC）。ほかの画面ではブラウザ標準の拡大をそのまま使える */
let pinch = null, pinchAt = 0;
const vtRect = () => vTree.getBoundingClientRect();
const mid = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
vTree.addEventListener('touchstart', e => {
  if (e.touches.length !== 2) return;
  const r = vtRect(), m = mid(e.touches[0], e.touches[1]);
  pinch = { d: dist(e.touches[0], e.touches[1]) || 1, z: S.zoom, c: toContent(m.x - r.left, m.y - r.top) };
}, { passive: true });
vTree.addEventListener('touchmove', e => {
  if (!pinch || e.touches.length !== 2) return;
  e.preventDefault();
  const r = vtRect(), m = mid(e.touches[0], e.touches[1]);
  S.zoom = Math.min(ZMAX, Math.max(ZMIN, pinch.z * dist(e.touches[0], e.touches[1]) / pinch.d));
  sizeStage(); scrollToContent(pinch.c, m.x - r.left, m.y - r.top); queuePaint();
  pinchAt = Date.now();
}, { passive: false });
const endPinch = e => { if (pinch && e.touches.length < 2) { pinch = null; pinchAt = Date.now(); S.keep = keepView(); } };
vTree.addEventListener('touchend', endPinch); vTree.addEventListener('touchcancel', endPinch);
vTree.addEventListener('gesturestart', e => e.preventDefault()); // iOS Safari：図の上では画面全体の拡大の代わりに図を拡大する
vTree.addEventListener('wheel', e => {
  if (!e.ctrlKey) return;
  e.preventDefault();
  const r = vtRect();
  setZoom(S.zoom * Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
  if (pan?.active) Object.assign(pan,panOrigin(pan.last));
}, { passive: false });
let gz = null; // macOS Safari のトラックパッド
vTree.addEventListener('gesturechange', e => { if (e.scale == null) return; e.preventDefault(); const r = vtRect(); if (!gz) gz = S.zoom; setZoom(gz * e.scale, e.clientX - r.left, e.clientY - r.top); });
vTree.addEventListener('gestureend', () => { gz = null; });
vTree.addEventListener('scroll', () => { if (!pinch && S.rendered) S.keep = keepView(); }, { passive: true });
const zoombar = document.createElement('div');
zoombar.className = 'zoombar'; zoombar.id = 'zoombar'; zoombar.setAttribute('role', 'group'); zoombar.setAttribute('aria-label', '家系図の拡大縮小');
zoombar.innerHTML = '<button type="button" data-z="-" aria-label="縮小">−</button><button type="button" data-z="1" aria-label="等倍に戻す" title="等倍に戻す">100%</button><button type="button" data-z="+" aria-label="拡大">＋</button>';
document.body.appendChild(zoombar);
zoombar.addEventListener('click', e => {
  const b = e.target.closest('[data-z]'); if (!b) return;
  const z = b.dataset.z;
  setZoom(z === '+' ? S.zoom * 1.25 : z === '-' ? S.zoom / 1.25 : 1);
});
addEventListener('keydown', e => { // ctrl／⌘の組み合わせはブラウザの拡大に任せる
  if (S.view !== 'tree' || e.target.closest?.('input,textarea,select') || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === '+' || e.key === '=') { e.preventDefault(); setZoom(S.zoom * 1.25); }
  else if (e.key === '-') { e.preventDefault(); setZoom(S.zoom / 1.25); }
  else if (e.key === '0') { e.preventDefault(); setZoom(1); }
});

/* ───────── 人物詳細 ───────── */
const sheet = $('#sheet');
/* 詳細の表示：スマホ縦は帯・半分・全部、横は左右に並べる */
let fullSheet=false;
const mqSide = matchMedia('(orientation: landscape) and (max-height: 520px) and (max-width: 1100px)');
const mqDesk = matchMedia('(min-width: 900px)');
const layoutMode = () => (mqSide.matches ? 'side' : mqDesk.matches ? 'desk' : 'phone');
const sheetBtn = document.createElement('button');
sheetBtn.type = 'button'; sheetBtn.id = 'sheetopen'; sheetBtn.className = 'sheetopen'; sheetBtn.hidden = true;
document.body.appendChild(sheetBtn);
function syncSheetUI() {
  const mode = layoutMode(), tree = S.view === 'tree';
  sheet.hidden = !tree && !(S.view === 'anc' && mode === 'desk');
  document.body.dataset.lay = mode;
  const off = mode === 'desk' ? document.body.classList.contains('sheet-off') : mode === 'side' ? !sheet.classList.contains('open') : false;
  sheetBtn.hidden = !(tree && off);
  if (!sheetBtn.hidden) sheetBtn.innerHTML = `<b>人物詳細</b><span>${esc(P(detailId())?.name || '')}</span>`;
  zoombar.hidden = !tree;
  const c = sheet.querySelector('[data-close]'); if (c) c.hidden = mode === 'phone' && !sheet.classList.contains('open');
  const open=tree && sheet.classList.contains('open');
  const phone=open && mode==='phone';
  const main=$('main');
  document.body.classList.toggle('split',open && mode==='side' && innerWidth-Math.min(320,innerWidth*.44)>=300);
  const expand=sheet.querySelector('[data-expand]');
  const halfHeight=main.clientHeight/2;
  let canHalf=phone && halfHeight >= 200+(S.direct?52:0);
  if (expand) expand.hidden=!canHalf;
  document.body.classList.toggle('half',canHalf && !fullSheet);
  if (canHalf && !fullSheet && sheet.querySelector('.sbody')?.clientHeight<120) {
    canHalf=false;
    document.body.classList.remove('half');
  }
  if (expand) { expand.hidden=!canHalf; expand.textContent=fullSheet?'半分に':'広げる'; }
}
function openSheet(full=false) {
  const keep = keepView(), w=vTree.clientWidth, h=vTree.clientHeight;
  fullSheet=full===true && layoutMode()==='phone';
  document.body.classList.remove('sheet-off'); sheet.classList.add('open'); syncSheetUI();
  if (S.view==='tree' && (w!==vTree.clientWidth || h!==vTree.clientHeight)) renderTree(false,keep);
  if (S.direct && S.inspect && !fullSheet) {
    const n=graph.byId.get(S.inspect);
    if (!n) return;
    const move=(pos,len,space)=>pos<0?pos:Math.max(0,pos+len-space);
    vTree.scrollBy(move(n.left*S.zoom+Z.ox-vTree.scrollLeft,n.w*S.zoom,vTree.clientWidth),
                   move(n.top*S.zoom+Z.oy-vTree.scrollTop,n.h*S.zoom,vTree.clientHeight));
    paintDirect();
  }
}
function closeSheet() {
  const keep = keepView(), mode = layoutMode();
  fullSheet=false;
  sheet.classList.remove('open');
  if (mode === 'desk') document.body.classList.add('sheet-off');
  syncSheetUI();
  if (S.view === 'tree') renderTree(false, keep);
  (mode === 'phone' ? sheet.querySelector('[data-open]') : sheetBtn)?.focus({ preventScroll: true });
}
sheetBtn.addEventListener('click', openSheet);
addEventListener('keydown', e => { if (e.key === 'Escape' && !e.target.closest?.('input') && (sheet.classList.contains('open') || layoutMode() === 'desk') && !document.body.classList.contains('sheet-off') && S.view === 'tree') closeSheet(); });
const DISP_FIELD = { birth: '生年', death: '没年', identity: '人物', titles: '肩書', summary: '概要' };
function relChip(q, label, l, owner, dir) {
  // T1454：同じ人への線が2本以上あるときは向き・種別ごとの注（rk）を使う
  const r = (dir && l && owner?.rk?.[dir + ':' + q.id + '|' + l.kind + (l.d ? '|d' : '')]) || owner?.rn?.[q.id];
  const note = r?.note ? `・${esc(r.note)}` : '';
  const src = r?.src?.length ? `・典拠：${r.src.map(esc).join('、')}` : '';
  return `<a href="#/p/${encodeURIComponent(q.id)}" class="${l?.d ? 'd' : ''}">${ph(q)}<span>${esc(q.name)}<small>${esc(label)}${l?.d ? '（別の伝え）' : ''}${note}${src}</small></span></a>`;
}
function slotLine(p, key) {
  const st = p.slot[key]; if (!st) return '';
  const who = key === 'father' ? '父' : '母';
  const ck = slotChecked(p, key), note = st !== 'unresearched' ? p.parentStatus?.[key]?.note : '';
  const detail = st === 'unresearched' ? 'まだ調べ終えていません（暫定版）。' : st === 'none' ? '史料の上で親を持たない人物です。' : '史料を調べましたが、記されていません。';
  return `<div class="slotline ${SLOT_CLS[st]}"><b>${who}：${SLOT_TEXT[st]}</b><span>${detail}</span>${ck.length ? `<small>調べた史料：${ck.map(esc).join('、')}</small>` : ''}${note ? `<small>${esc(note)}</small>` : ''}</div>`;
}
function renderSheet() {
  const p = P(detailId()); if (!p) return;
  if (S.view === 'tree') document.title = `${p.name}｜${SITE_NAME}`;
  if (!p.full) {
    const id = p.id;
    ensureDetail([id]).then(() => { if (detailId() === id) renderSheet(); }).catch(err => {
      console.error(err);
      const b = sheet.querySelector('.sbody .loadmsg'); if (b) b.textContent = '詳しい情報を読み込めませんでした。通信状態を確認してください。';
    });
  }
  const fam = [];
  const grp = (title, chips, extra = '') => { if (chips.length || extra) fam.push(`<div class="relg"><h4>${title}</h4>${chips.length ? `<div class="rels">${chips.join('')}</div>` : ''}${extra}</div>`); };
  const ups = parentsOf(p), downs = childrenOf(p);
  const allUps = [...(p.up || [])];
  grp('父母', bioParents(p).map(l => relChip(P(l.id), upLabel(P(l.id), l), l, p, 'u')), slotLine(p, 'father') + slotLine(p, 'mother'));
  grp('別の伝えの親（主に採らない説）', altParents(p).map(l => relChip(P(l.id), upLabel(P(l.id), l), l, p, 'u')));
  grp('養父母・猶父母', allUps.filter(l => l.kind === 'adoptive' || l.kind === 'yushi').map(l => relChip(P(l.id), upLabel(P(l.id), l), l, p, 'u')));
  grp('系譜上の祖先', allUps.filter(l => l.kind === 'lineage').map(l => relChip(P(l.id), upLabel(P(l.id), l), l, p)));
  const sps = spousesOf(p);
  grp('配偶者', sps.map(l => relChip(P(l.id), l.kind === 'secondary' ? '配偶者（側室など）' : '配偶者', l, p)),
    sps.length ? `<div class="sfam">実家を遡る：${sps.map(l => `<a href="#/a/${encodeURIComponent(l.id)}">${esc(P(l.id).name)}の父母へ</a>`).join('')}</div>` : '');
  grp('兄弟姉妹', siblingsOf(p).map(s => relChip(P(s.id), siblingLabel(p, P(s.id), s), s, s.explicit ? p : null)));
  const allDowns = [...(p.down || [])].sort((a, b) => byBirth(P(a.id), P(b.id)));
  grp('子', allDowns.filter(l => l.kind === 'biological').map(l => relChip(P(l.id), downLabel(l), l, p, 'w')));
  grp('養子・猶子', allDowns.filter(l => l.kind === 'adoptive' || l.kind === 'yushi').map(l => relChip(P(l.id), downLabel(l), l, p, 'w')));
  grp('系譜上の子孫', allDowns.filter(l => l.kind === 'lineage').map(l => relChip(P(l.id), downLabel(l), l, p)));
  void ups; void downs;

  const badge = `<span class="badge ${p.historicity === 'historical' ? 'hist' : 'leg'}">${HIST[p.historicity]}</span>`;
  const aliases = (p.aliases || []).map(a => `${esc(a.name)}（${esc(a.type)}）`).join('、');
  const dispLabel = f => (f.startsWith('relation:') ? `${esc(P(f.slice(9))?.name || f.slice(9))}との関係` : DISP_FIELD[f] || esc(f));
  sheet.innerHTML = `
  <button class="grab" type="button" aria-label="詳細を開閉"><i></i></button>
  <div class="peek">
    ${ph(p)}
    <div><h2>${esc(p.name)}</h2><div class="kana">${esc(kanaOf(p))}</div><div class="yrs">${esc(yrs(p))}　${esc(kyonen(p))}</div></div>
    <button class="more" type="button" data-open>詳しく</button>
    <button class="sclose" type="button" data-expand hidden>広げる</button>
    <button class="sclose" type="button" data-close aria-label="人物詳細を閉じる">× 閉じる</button>
  </div>
  <div class="sbody">
    <a class="btn directlink" href="#/l/${encodeURIComponent(p.id)}">この人を中心に直系表示</a>
    ${DB.source === 'sample' ? '<div class="samplebar">試作データを表示しています。本番の人物データではありません。</div>' : ''}
    ${p.full ? '' : '<p class="loadmsg">詳しい情報を読み込み中…</p>'}
    <div class="hero">${ph(p, { big: true })}</div>
    <div class="badges">${badge}${(p.titles || []).map(t => `<span class="badge">${esc(t)}</span>`).join('')}</div>
    <dl class="facts">
      <dt>生没年</dt><dd>${esc(p.birth?.year != null ? yr(p.birth) : '不詳')}${p.birth?.text ? `（${esc(p.birth.text)}）` : ''} 〜 ${esc(p.death?.year != null ? yr(p.death) : '不詳')}${p.death?.text ? `（${esc(p.death.text)}）` : ''}<br>${esc(kyonen(p))}</dd>
      <dt>時代</dt><dd>${(p.era || []).map(esc).join('・')}</dd>
      <dt>氏・家</dt><dd>${esc(p.clan)}${p.houses?.length ? `（${p.houses.map(esc).join('・')}）` : ''}</dd>
      ${aliases ? `<dt>別名</dt><dd>${aliases}</dd>` : ''}
      ${p.kamonName ? `<dt>家紋</dt><dd class="kamon">${p.kamon ? `<i style="-webkit-mask-image:url(kamon/${esc(p.kamon)}.svg);mask-image:url(kamon/${esc(p.kamon)}.svg)" aria-hidden="true"></i>` : ''}${esc(p.kamonName)}</dd>` : ''}
    </dl>
    ${p.full ? `<section class="blk"><h3>概要</h3><p>${esc(p.summary)}</p></section>` : ''}
    ${p.ranks?.length ? `<section class="blk"><h3>官位の変遷</h3><ol class="tl">${p.ranks.map(r => `<li><b>${r.year ?? '—'}</b><span>${esc(r.text)}</span></li>`).join('')}</ol></section>` : ''}
    ${p.timeline?.length ? `<section class="blk"><h3>年表</h3><ol class="tl">${p.timeline.map(t => `<li><b>${t.year ?? '—'}</b><span>${esc(t.text)}</span></li>`).join('')}</ol></section>` : ''}
    ${fam.length ? `<section class="blk"><h3>家族・系譜</h3>${fam.join('')}</section>` : ''}
    ${p.disputes?.length ? `<section class="blk"><h3>異説</h3>${p.disputes.map(d => `<p class="disp"><b>${dispLabel(d.field)}：</b>${esc(d.text)}${d.sources?.length ? `（${d.sources.map(s => `『${esc(s)}』`).join('')}）` : ''}</p>`).join('')}</section>` : ''}
    ${p.full ? `<section class="blk"><h3>出典</h3><ul class="src">${(p.sources || []).map(s => `<li>${esc(s.title)}${s.note ? ` <small>— ${esc(s.note)}</small>` : ''}</li>`).join('')}</ul></section>` : ''}
    <div class="btnrow"><a class="btn" href="#/a/${encodeURIComponent(p.id)}">父母の双方を遡る</a><a class="btn" href="#/path/${encodeURIComponent(p.id)}">この人物からつながりを辿る</a></div>
    <p class="note">${p.img ? 'イラストは時代考証にもとづく想像図です。' : 'この人物のイラストは制作中です。仮のシルエットを表示しています。'}</p>
  </div>`;
  sheet.querySelector('.sbody').scrollTop = 0;
  syncSheetUI();
}
sheet.addEventListener('click', e => {
  if(e.target.closest('.directlink')) {
    if(fullSheet) openSheet();
    if(S.direct && S.view==='tree' && detailId()===S.focus) jumpTo(S.focus);
    return;
  }
  if (e.target.closest('.rels a')) return; // リンク先へ移動（シートは開いたまま）
  if (e.target.closest('[data-close]')) { closeSheet(); return; }
  if (e.target.closest('.grab,[data-expand]')) { openSheet(document.body.classList.contains('half')); return; }
  if (e.target.closest('[data-open]') || e.target.closest('.peek')) { if (!sheet.classList.contains('open')) openSheet(); }
});

/* ───────── 図鑑 ───────── */
const vZukan = $('#v-zukan');
const zDefaults = {zEra:'all', zClan:'all', zSort:'birth', zDir:1, zGroup:true,
  zGender:'all', zArt:'all', zHist:'all', zRank:'all', zYears:'all',
  zSeed:0, zOpen:false, zLimit:240, q:''};
Object.assign(S,zDefaults);
const zOrders = {birth:'生年',death:'没年',kana:'名前（五十音）',age:'享年（数え）',
  rank:'知名度（編集部の目安）',kids:'子供数',partners:'配偶者数',added:'収録日',painted:'イラスト追加日',random:'ランダム'};
const zPresets = {
  painted:['新着イラスト',{zArt:'yes'}], rank:['有名人物',{zRank:'SA'}],
  kids:['子だくさん',{}], age:['長寿',{zHist:'historical'}], random:['ランダム',{}]
};
let zPeople, zClans, zEras, zRequested=false, zReady=false, zFailed=false;
function zPrepare() {
  if (zPeople) return;
  const cmp = new Intl.Collator('ja').compare, clans = new Map();
  const count = links => {
    if(!links.length)return null;
    const ids=new Set();
    for(const l of links)if(!l.d && l.kind!=='lineage' && !P(l.id).unknown)ids.add(l.id);
    return ids.size||null;
  };
  zPeople = DB.list.filter(p=>!p.unknown);
  for (const p of zPeople) {
    const b=p.birth?.year, d=p.death?.year;
    p.z={birth:b, death:d, age:b!=null && d!=null ? d-b+(b<0 && d>0?0:1) : null,
      years:b==null?(d==null?'none':'death'):(d==null?'birth':'both'),
      era:ERAS.indexOf(p.era[0]), kids:count(p.down), partners:count(p.spouses)};
    if(p.clan) clans.set(p.clan,(clans.get(p.clan)||0)+1);
  }
  zEras=ERAS.filter(e=>zPeople.some(p=>p.era.includes(e)));
  zClans=[...clans].sort((a,b)=>b[1]-a[1]).map(([name])=>name);
  zPeople.sort((a,b)=>(!a.kana - !b.kana)||cmp(a.kana||'',b.kana||'')||cmp(a.name,b.name)||cmp(a.id,b.id));
  zPeople.forEach((p,i)=>{p.z.order=i;p.z.kana=p.kana?i:null;});
}
async function zMetadata() {
  zRequested=true;
  zFailed=false;
  try {
    const response=await fetch('js/zukan.json',{cache:'no-cache'});
    if(!response.ok) throw Error(response.status);
    const {days,art,rank}=await response.json();
    for(const [date,ids] of Object.entries(days)) for(const id of ids) {
      const p=P(id); if(p) p.z.added=date;
    }
    for(const [id,date] of Object.entries(art)) {const p=P(id);if(p?.img)p.z.painted=date;}
    for(const [id,r] of Object.entries(rank)) {const p=P(id);if(p)p.z.rank={S:3,A:2,B:1}[r];}
    zReady=true;
  } catch(err) {zFailed=true;console.warn('図鑑の追加情報',err);}
  if(S.view==='zukan'){
    const notice=$('#zloading');
    if(zFailed || ['rank','added','painted'].includes(S.zSort) || S.zRank!=='all') renderZukan();
    else notice?.remove();
  }
}
function rememberZukan() {
  if (S.view !== 'zukan' || location.hash !== '#/zukan') return;
  const filters=Object.fromEntries(Object.keys(zDefaults).map(k=>[k,S[k]]));
  history.replaceState({...history.state,zukan:{filters,top:vZukan.scrollTop,
    left:vZukan.querySelector('.chips')?.scrollLeft||0}},'');
}
function zList() {
  const {zEra,zClan,zGender,zArt,zHist,zRank,zYears,zSort,zDir,zGroup}=S;
  const list=(S.q?allMatches(S.q):zPeople).filter(p=>
    (zEra==='all'||p.era.includes(zEra)) && (zClan==='all'||p.clan===zClan) &&
    (zGender==='all'||p.gender===zGender) && (zArt==='all'||!!p.img===(zArt==='yes')) &&
    (zHist==='all'||p.historicity===zHist) && (zYears==='all'||p.z.years===zYears) &&
    (zRank==='all'||(zRank==='SA'?p.z.rank>=2:(p.z.rank||0)===Number(zRank.slice(1)))));
  if(zSort==='match'){
    if(zGroup && zEra==='all')list.sort((a,b)=>a.z.era-b.z.era);
    return list;
  }
  if(zSort==='random'){
    let seed=S.zSeed;
    for(let i=list.length-1;i>0;i--){
      seed=(Math.imul(1664525,seed)+1013904223)>>>0;
      const j=Math.floor(seed/4294967296*(i+1));
      [list[i],list[j]]=[list[j],list[i]];
    }
    if(zGroup && zEra==='all')list.sort((a,b)=>a.z.era-b.z.era);
    return list;
  }
  return list.sort((a,b)=>{
    if(zGroup && zEra==='all' && a.z.era!==b.z.era)return a.z.era-b.z.era;
    const x=a.z[zSort], y=b.z[zSort];
    if((x==null)!==(y==null))return x==null?1:-1;
    if(x==null||x===y)return a.z.order-b.z.order;
    return (x<y?-1:1)*zDir;
  });
}
function zCaption(p){
  const n=p.z[S.zSort];
  switch(S.zSort){
    case 'kids': case 'partners': return (S.zSort==='kids'?'登録されている子':'登録されている配偶者')+' '+(n?n+'人':'記録なし');
    case 'age': return n?'享年 '+n+'歳'+(p.birth.approx||p.death.approx?'頃':'')+'（数え）':'享年不詳';
    case 'rank': return '知名度 '+(['未評価','B','A','S'][n||0]);
    case 'kana': return kanaOf(p);
    case 'added': case 'painted': return zOrders[S.zSort]+' '+(n?.replaceAll('-','/')||'不明');
    default:return '';
  }
}
function renderZukan(left = vZukan.querySelector('.chips')?.scrollLeft || 0) {
  zPrepare();
  if(!zRequested)zMetadata();
  const sorted=zList(), shown=sorted.slice(0,S.zLimit);
  let body='',last;
  for(const p of shown){
    const era=S.zEra==='all'?p.era[0]||'不明':S.zEra;
    if(S.zGroup && last!==era){body+=`<h3>${esc(era)}</h3>`;last=era;}
    const note=zCaption(p);
    body+=`<a class="card n" href="#/p/${encodeURIComponent(p.id)}">${ph(p,{tag:true})}<span class="nm">${esc(p.name)}</span><span class="yr">${esc(yrs(p))}</span>${note?'<span class="zvalue">'+esc(note)+'</span>':''}</a>`;
  }
  if(!shown.length)body='<p class="empty">該当する人物がいません。'+(S.q?'名前の一部か、ひらがなの読みで試してください。':'')+'</p>';
  if(sorted.length>shown.length)body+=`<button type="button" class="btn zmore" data-zmore>さらに表示（残り${sorted.length-shown.length}人）</button>`;
  const focus=vZukan.contains(document.activeElement)?document.activeElement.id:'';
  const select=(id,key,label,options)=>`<select id="${id}" data-zkey="${key}" aria-label="${label}">${Object.entries(options).map(([k,v])=>`<option value="${esc(k)}" ${S[key]===k?'selected':''}>${esc(v)}</option>`).join('')}</select>`;
  const filters=[['zClan','氏・家で絞り込む',Object.fromEntries([['all','すべての氏・家'],...zClans.map(c=>[c,c])])],
    ['zGender','性別',{all:'すべての性別',male:'男性',female:'女性',unknown:'性別不明'}],
    ['zArt','イラスト',{all:'イラストの有無',yes:'イラストあり',no:'イラストなし'}],
    ['zHist','史実区分',{all:'すべての区分',...HIST}],
    ['zRank','知名度（編集部の目安）',{all:'知名度（編集部の目安）',SA:'S・A',R3:'S',R2:'A',R1:'B',R0:'未評価'}],
    ['zYears','生没年',{all:'すべての生没年',both:'両方判明',birth:'生年だけ判明',death:'没年だけ判明',none:'両方不詳'}]];
  const active=filters.filter(([key])=>S[key]!=='all').length;
  const info={rank:'知名度は編集部の目安です。未評価の人物は最後に表示します。',kids:'実子・養子・猶子を数えます。異説と重複を除き、記録なしは最後に表示します。',partners:'側室を含みます。異説と重複を除き、記録なしは最後に表示します。',added:'初めて公開版に収録した日です。',painted:'初めて肖像を公開した日です。描き直しは含みません。',kana:'読み不詳の人物は最後に氏名順で表示します。'};
  vZukan.innerHTML=`
  <div class="chips" role="group" aria-label="時代で絞り込む">${['all',...zEras].map(e=>`<button type="button" data-era="${e}" aria-pressed="${S.zEra===e}">${e==='all'?'すべての時代':e}</button>`).join('')}</div>
  <div class="zquick">${Object.entries(zPresets).map(([key,[label]])=>`<button id="quick-${key}" data-quick="${key}">${label}</button>`).join('')}</div>
  <div class="zbar">
    ${select('zsort','zSort','並べ替え',S.q?{match:'検索に近い順',...zOrders}:zOrders)}
    <button id="zdir" ${['random','match'].includes(S.zSort)?'disabled':''}>${S.zDir===1?'↑ 昇順':'↓ 降順'}</button>
    <button id="zgroup" aria-pressed="${S.zGroup}">${S.zGroup?'時代別':'全時代一括'} ⇄</button>
    <button id="zfilter" aria-expanded="${S.zOpen}" aria-controls="zfilters">絞り込み（${active}）</button>
    <button id="zreset">リセット</button>
    <span class="count" role="status">${sorted.length}人${S.q?'（「'+esc(S.q)+'」で検索中）':''}</span>
  </div>
  <div id="zfilters" class="zbar ${S.zOpen?'open':''}">${filters.map(([key,label,options])=>select(key.toLowerCase(),key,label,options)).join('')}</div>
  ${zFailed?'<p id="zloading" class="zinfo">日付と知名度が読み込めません。<button id="zretry">再試行</button></p>':!zReady?'<p id="zloading" class="zinfo">日付と知名度を読み込み中…</p>':''}
  ${info[S.zSort]?'<p class="zinfo">'+info[S.zSort]+'</p>':''}
  <div class="grid">${body}</div>`;
  if(focus)document.getElementById(focus)?.focus({preventScroll:true});
  const chips=vZukan.querySelector('.chips');
  chips.scrollLeft=left;
  const selected=chips.querySelector('[aria-pressed=true]');
  if(selected){
    const box=chips.getBoundingClientRect(),button=selected.getBoundingClientRect();
    if(button.left<box.left||button.right>box.right) chips.scrollLeft+=button.left-box.left+(button.width-box.width)/2;
  }
}
function zRefresh(){
  S.zLimit=240;
  vZukan.scrollTop=0;
  renderZukan();
}
function zReset(){
  Object.assign(S,zDefaults);
  q.value='';
  sug.classList.remove('on');
}
vZukan.addEventListener('click',e=>{
  if(e.target.closest('a.card')){rememberZukan();return;}
  const b=e.target.closest('button');
  if(!b)return;
  if(b.hasAttribute('data-zmore')){
    S.zLimit+=480;
    const top=vZukan.scrollTop;
    renderZukan();vZukan.scrollTop=top;return;
  }
  if(b.dataset.era)S.zEra=b.dataset.era;
  else if(b.dataset.quick){
    const key=b.dataset.quick;
    zReset();
    Object.assign(S,zPresets[key][1],{zGroup:false,zSort:key,zDir:key==='random'?1:-1,zSeed:Math.floor(Math.random()*4294967296)});
  }else if(b.id==='zreset')zReset();
  else if(b.id==='zdir')S.zDir*=-1;
  else if(b.id==='zgroup')S.zGroup=!S.zGroup;
  else if(b.id==='zfilter'){
    S.zOpen=!S.zOpen;
    b.setAttribute('aria-expanded',String(S.zOpen));
    $('#zfilters').classList.toggle('open',S.zOpen);
    return;
  }else if(b.id==='zretry'){zMetadata();return;}
  else return;
  zRefresh();
});
vZukan.addEventListener('change',e=>{
  const key=e.target.dataset.zkey;
  if(!key)return;
  S[key]=e.target.value;
  if(key==='zSort'&&S.zSort==='random') S.zSeed=Math.floor(Math.random()*4294967296);
  zRefresh();
});

/* ───────── 祖先を遡る（企画書 §4.1 の6） ─────────
 * 本人から右へ、父方・母方の両方を並べる。カードをタップすると、その人の父母を1代ずつ開く。
 * うまらない父母の枠は「記録なし」「親を持たない」「調査中」に分けて表示する。 */
const vAnc = $('#v-anc');
const ancKey = (parentKey, id) => (parentKey ? parentKey + '/' : '') + id;
function ancWalk(p, key, out) { // 開いている範囲の人物を集める（詳細の読み込みに使う）
  out.add(p.id);
  if (!S.ancOpen.has(key)) return;
  for (const l of p.up || []) ancWalk(P(l.id), ancKey(key, l.id), out);
}
function ancCard(p, key, label, opts = {}) {
  const open = S.ancOpen.has(key), canOpen = (p.up || []).length > 0 || p.slot.father || p.slot.mother;
  const leg = p.historicity === 'legendary';
  return `<div class="acard${leg ? ' leg' : ''}${opts.alt ? ' alt' : ''}${key === S.anc ? ' root' : ''}">
    <button type="button" class="tg" data-k="${esc(key)}" ${canOpen ? `aria-expanded="${open}"` : 'disabled'} aria-label="${esc(p.name)}の父母を${open ? '閉じる' : '開く'}">
      ${ph(p)}<span class="tx"><small>${canOpen ? `<span class="chev" aria-hidden="true">${open ? '−' : '＋'}</span>` : ''}${esc(label)}${leg ? '<em>伝承</em>' : p.historicity === 'disputed' ? '<em>議論あり</em>' : ''}</small><b>${esc(p.name)}</b><i>${esc(yrs(p))}</i>${opts.src ? `<i class="sr">典拠：${esc(opts.src)}</i>` : ''}</span>
    </button>
    <a class="go" href="#/p/${encodeURIComponent(p.id)}" aria-label="${esc(p.name)}を家系図で見る">図</a>
  </div>`;
}
function ancSlot(p, key) {
  const st = p.slot[key] || 'unresearched', who = key === 'father' ? '父' : '母';
  const ck = slotChecked(p, key);
  return `<div class="aslot ${SLOT_CLS[st]}"><b>${who}</b><span>${SLOT_TEXT[st]}</span>${st === 'unrecorded' && ck.length ? `<small>調べた史料：${ck.map(esc).join('、')}</small>` : st === 'unresearched' ? '<small>まだ調べ終えていない枠です</small>' : ''}</div>`;
}
function ancNode(p, key, label, opts = {}) {
  const open = S.ancOpen.has(key);
  let kids = '';
  if (open) {
    const sp = slotParents(p), parts = [];
    for (const k of ['father', 'mother']) {
      const l = sp[k];
      parts.push(l ? ancNode(P(l.id), ancKey(key, l.id), upLabel(P(l.id), l), { src: srcText(p, l.id) }) : ancSlot(p, k));
    }
    for (const l of p.up || []) if (l.kind !== 'biological') parts.push(ancNode(P(l.id), ancKey(key, l.id), upLabel(P(l.id), l), { kind: l.kind }));
    const alts = altParents(p);
    if (alts.length) parts.push(`<div class="alt-g"><div class="alt-h">別の伝え（主に採らない説）</div>${alts.map(l => ancNode(P(l.id), ancKey(key, l.id), upLabel(P(l.id), l), { alt: true, src: srcText(p, l.id) })).join('')}</div>`);
    kids = `<div class="ap">${parts.join('')}</div>`;
  }
  return `<div class="an${p.historicity === 'legendary' ? ' leg' : ''}${opts.kind ? ' k-' + opts.kind : ''}${opts.alt ? ' alt' : ''}"><div class="ac">${ancCard(p, key, label, opts)}</div>${kids}</div>`;
}
let ancSeq = 0;
async function renderAnc() {
  const root = P(S.anc); if (!root) return;
  const seq = ++ancSeq, ids = new Set();
  ancWalk(root, root.id, ids);
  vAnc.setAttribute('aria-busy', 'true');
  try { await ensureDetail([...ids]); } catch (e) { console.error(e); }
  if (seq !== ancSeq) return;
  vAnc.removeAttribute('aria-busy');
  const sps = spousesOf(root);
  vAnc.innerHTML = `<div class="anc-head">
    <h2>${esc(root.name)}の祖先を遡る</h2>
    <p class="lead">父方・母方の両方を並べています。人物をタップすると、その人の父母を1代ずつ開きます。「図」で家系図に移ります。</p>
    <div class="anc-tools"><button type="button" data-act="open1">もう1代開く</button><button type="button" data-act="close">たたむ</button></div>
    ${sps.length ? `<div class="sfam">配偶者の実家を遡る：${sps.map(l => `<a href="#/a/${encodeURIComponent(l.id)}">${esc(P(l.id).name)}</a>`).join('')}</div>` : ''}
    <div class="akey"><span class="aslot st-r"><span>記録なし</span></span>史料を調べたが記されない　<span class="aslot st-n"><span>親を持たない</span></span>史料上、親がない　<span class="aslot st-u"><span>調査中</span></span>まだ調べ終えていない　<span class="akleg">伝承</span>伝承の人物</div>
  </div>
  <div class="ped">${ancNode(root, root.id, '本人')}</div>`;
}
vAnc.addEventListener('click', e => {
  const t = e.target.closest('.tg[data-k]');
  if (t && !t.disabled) { const k = t.dataset.k; S.ancOpen.has(k) ? S.ancOpen.delete(k) : S.ancOpen.add(k); renderAnc(); return; }
  const a = e.target.closest('[data-act]');
  if (!a) return;
  if (a.dataset.act === 'close') { S.ancOpen = new Set([S.anc]); renderAnc(); return; }
  // 開いている端の人物を、さらに1代開く
  const add = [], walk = (p, key) => {
    if (!S.ancOpen.has(key)) { if ((p.up || []).length) add.push(key); return; }
    for (const l of p.up || []) walk(P(l.id), ancKey(key, l.id));
  };
  walk(P(S.anc), S.anc);
  add.forEach(k => S.ancOpen.add(k));
  renderAnc();
});

/* ───────── つながりを辿る（T044PATH） ─────────
   関係は親子（実・養・猶）と婚姻だけを、それぞれ1と数える。兄弟姉妹の線と系譜の中略線は使わない。
   「すべての関係」：親子（実・養・猶）と婚姻の線で最短の経路。
   「血縁のみ」：実の親を上って共通の祖先に至り、実の子を下る最短の経路（子を介した夫婦は血縁に数えない）。
   異説の線と氏名空欄の親は通らない。下の PATH-CORE の区画は検査（work/T044PATH-check.cjs）からも読み込む。 */
/* PATH-CORE START */
const PATH_NAMES = {
  biological: { up: ['父', '母', '親'], down: ['息子', '娘', '子'] },
  adoptive: { up: ['養父', '養母', '養親'], down: ['養子', '養女', '養子'] },
  yushi: { up: ['猶父', '猶母', '猶親'], down: ['猶子', '猶子', '猶子'] },
};
function pathCore(P) {
  const gi = id => { const g = P(id)?.gender; return g === 'male' ? 0 : g === 'female' ? 1 : 2; };
  const usable = id => { const q = P(id); return !!q && !q.unknown; };
  const upName = (kind, id) => PATH_NAMES[kind].up[gi(id)];
  const downName = (kind, id) => PATH_NAMES[kind].down[gi(id)];
  const spName = id => ['夫', '妻', '配偶者'][gi(id)];
  // 1歩でたどれる人：[相手, 相手の続柄（前の人から見て）, 向き]
  function edges(id, mode) {
    const p = P(id), out = [];
    if (!p) return out;
    const bloodOnly = mode === 'blood';
    for (const l of p.up || []) if (!l.d && PATH_NAMES[l.kind] && (!bloodOnly || l.kind === 'biological') && usable(l.id)) out.push([l.id, upName(l.kind, l.id), 'up']);
    if (!bloodOnly) for (const l of p.spouses || []) if (!l.d && usable(l.id)) out.push([l.id, spName(l.id), 'sp']);
    for (const l of p.down || []) if (!l.d && PATH_NAMES[l.kind] && (!bloodOnly || l.kind === 'biological') && usable(l.id)) out.push([l.id, downName(l.kind, l.id), 'down']);
    return out;
  }
  // すべての関係：幅優先で最短
  function findAll(a, b) {
    if (!usable(a) || !usable(b) || a === b) return null;
    const prev = new Map([[a, null]]), q = [a];
    for (let i = 0; i < q.length && !prev.has(b); i++) {
      for (const [n, label, dir] of edges(q[i], 'all')) if (!prev.has(n)) { prev.set(n, [q[i], label, dir]); q.push(n); }
    }
    if (!prev.has(b)) return null;
    const steps = []; let c = b;
    while (c) { const pv = prev.get(c); steps.unshift({ id: c, label: pv?.[1] || '', dir: pv?.[2] || '' }); c = pv ? pv[0] : null; }
    return { mode: 'all', steps, dist: steps.length - 1 };
  }
  // 実の親だけを上った祖先：id → [1つ下（本人寄り）の人, 代数]
  function ancestors(x) {
    const m = new Map([[x, [null, 0]]]), q = [x];
    for (let i = 0; i < q.length; i++) {
      const c = q[i], d = m.get(c)[1];
      for (const [n] of edges(c, 'blood').filter(e => e[2] === 'up')) if (!m.has(n)) { m.set(n, [c, d + 1]); q.push(n); }
    }
    return m;
  }
  // 血縁のみ：共通の祖先を経て、上りの代数と下りの代数の和が最小
  function findBlood(a, b) {
    if (!usable(a) || !usable(b) || a === b) return null;
    const A = ancestors(a), B = ancestors(b);
    let best = null;
    for (const [c, [, da]] of A) {
      const hb = B.get(c); if (!hb) continue;
      const db = hb[1], s = da + db, gap = Math.abs(da - db);
      if (!best || s < best.s || (s === best.s && gap < best.gap)) best = { c, da, db, s, gap };
    }
    if (!best) return null;
    const upIds = []; for (let c = best.c; c; c = A.get(c)[0]) upIds.unshift(c); // a … 共通の祖先
    const downIds = []; for (let c = best.c; c; c = B.get(c)[0]) downIds.push(c); // 共通の祖先 … b
    const steps = [{ id: a, label: '', dir: '' }];
    for (let i = 1; i < upIds.length; i++) steps.push({ id: upIds[i], label: upName('biological', upIds[i]), dir: 'up' });
    for (let i = 1; i < downIds.length; i++) steps.push({ id: downIds[i], label: downName('biological', downIds[i]), dir: 'down' });
    return { mode: 'blood', steps, dist: best.s, ancestor: best.c, up: best.da, down: best.db };
  }
  // ランダムに1人：氏名空欄の親を除き、もう一方の人とは重ならない
  function pickRandom(list, other, rnd = Math.random) {
    const pool = list.filter(p => !p.unknown && p.id !== other);
    return pool.length ? pool[Math.floor(rnd() * pool.length)].id : null;
  }
  return { edges, findAll, findBlood, pickRandom };
}
/* PATH-CORE END */
const vPath = $('#v-path');
let PC = null;
const pc = () => PC || (PC = pathCore(P));
const pathHash = () => `#/path/${encodeURIComponent(S.pathA || '')}/${encodeURIComponent(S.pathB || '')}${S.pathMode === 'blood' ? '/blood' : ''}`;
let RANDOM_POOL = null;
const randomPool = () => RANDOM_POOL || (RANDOM_POOL = DB.list.filter(p => !p.unknown));
function pathSummary(r) {
  const n = r.dist, A = P(S.pathA).name, B = P(S.pathB).name;
  if (r.mode === 'all') return `<b>距離 ${n}</b>（親子・婚姻を1つずつ数えた関係の数）`;
  const ca = P(r.ancestor).name;
  let how;
  if (r.up === 0) how = `${esc(B)}は${esc(A)}の${r.down}代下の子孫です`;
  else if (r.down === 0) how = `${esc(B)}は${esc(A)}の${r.up}代上の祖先です`;
  else how = `共通の祖先は<b>${esc(ca)}</b>（${esc(A)}から${r.up}代上、${esc(B)}から${r.down}代上）`;
  return `<b>距離 ${n}</b>（血縁 ${n}親等）：${how}`;
}
function renderPath() {
  const mode = S.pathMode === 'blood' ? 'blood' : 'all';
  const who = (id, slot) => {
    const p = id && P(id);
    return `<button class="who" type="button" data-pick="${slot}">${p ? ph(p) : ''}<span>${p ? esc(p.name) : '人物を選ぶ'}<small>${slot === 'A' ? 'ここから（A）' : 'ここまで（B）'}</small></span></button>`;
  };
  let chain = '';
  if (S.pathA && S.pathB && S.pathA === S.pathB) chain = '<p class="empty">同じ人物が選ばれています。もう一方を選び直してください。</p>';
  else if (S.pathA && S.pathB) {
    const r = mode === 'blood' ? pc().findBlood(S.pathA, S.pathB) : pc().findAll(S.pathA, S.pathB);
    chain = r ? `<div class="sum">${pathSummary(r)}</div><ol class="steps">` + r.steps.map((s, i) => {
      const p = P(s.id), ca = r.ancestor === s.id && r.up && r.down;
      const rel = i ? `<div class="rel ${s.dir}"><span class="no">${i}</span>${esc(P(r.steps[i - 1].id).name)}の<b>${esc(s.label)}</b></div>` : '';
      return `<li>${rel}<a class="step${ca ? ' ca' : ''}" href="#/p/${encodeURIComponent(s.id)}">${ph(p)}<span><b>${esc(p.name)}</b><small>${esc(yrs(p))}${p.titles?.[0] ? '・' + esc(p.titles[0]) : ''}</small>${ca ? '<em>共通の祖先</em>' : i === 0 ? '<em>A</em>' : i === r.steps.length - 1 ? '<em>B</em>' : ''}</span></a></li>`;
    }).join('') + '</ol>'
      : mode === 'blood' ? '<p class="empty">実の親子をたどる血縁のつながりは見つかりませんでした。「すべての関係」では、養子・猶子と婚姻もたどります。</p>'
        : '<p class="empty">親子・婚姻の線ではつながりが見つかりませんでした。</p>';
  }
  vPath.innerHTML = `<h2>つながりを辿る</h2>
  <p class="lead">2人を選ぶと、2人をつなぐ最短の道すじを、途中の人物を省かずにすべて表示します。親子（実子・養子・猶子）と婚姻を1つずつ数えた数が「距離」です。兄弟姉妹の線や系譜の中略は使いません。</p>
  <div class="pick">${who(S.pathA, 'A')}<span class="arrow">→</span>${who(S.pathB, 'B')}</div>
  <div class="pathctl">
    <div class="seg" role="group" aria-label="たどる関係">
      <button type="button" data-mode="all" aria-pressed="${mode === 'all'}">すべての関係<small>実・養・猶の親子と婚姻</small></button>
      <button type="button" data-mode="blood" aria-pressed="${mode === 'blood'}">血縁のみ<small>実の親子で共通の祖先へ</small></button>
    </div>
    <div class="rnd" role="group" aria-label="ランダムに選ぶ">
      <button type="button" data-rnd="A">Aをランダム</button><button type="button" data-rnd="B">Bをランダム</button><button type="button" data-rnd="AB">両方ランダム</button>
    </div>
  </div>
  <div class="chain">${chain}</div>`;
}
vPath.addEventListener('click', e => {
  const b = e.target.closest('[data-pick]'); if (b) { openPicker(b.dataset.pick, b); return; }
  const m = e.target.closest('[data-mode]'); if (m) { S.pathMode = m.dataset.mode; location.hash = pathHash(); return; }
  const r = e.target.closest('[data-rnd]');
  if (r) {
    const L = randomPool();
    if (r.dataset.rnd !== 'B') S.pathA = pc().pickRandom(L, r.dataset.rnd === 'AB' ? null : S.pathB);
    if (r.dataset.rnd !== 'A') S.pathB = pc().pickRandom(L, S.pathA);
    location.hash = pathHash();
  }
});

/* 人物選択ダイアログ */
const picker = $('#picker'), pq = $('#pq'), plist = $('#plist');
let pickSlot = null, pickerTrigger = null;
function openPicker(slot, trigger) {
  pickerTrigger = trigger;
  pickSlot = slot; pq.value = ''; picker.hidden = false; fillPicker();
  setTimeout(() => { if (!picker.hidden) pq.focus(); }, 30);
}
function dismissPicker() {
  picker.hidden = true;
  pickerTrigger?.focus({preventScroll:true});
  pickerTrigger = null;
}
function fillPicker() {
  // トップの入口（家系図・遡る）から開いたときは、代表的な人物を先に並べる（THOME6：個人を自動表示せず、人物選択から始める）
  const head = pickSlot === 'tree' || pickSlot === 'anc' ? FEATURED.map(P).filter(p => p && !p.unknown) : [];
  const list = pq.value.trim() ? search(pq.value, 40) : [...head, ...[...DB.list].filter(p => !p.unknown && !head.includes(p)).sort(byBirth)].slice(0, 60);
  plist.innerHTML = list.length ? list.map((p, i) => srow(p, i, -1)).join('') : '<p class="empty">該当する人物がいません。</p>';
}
pq.addEventListener('input', fillPicker);
plist.addEventListener('click', e => {
  const r = e.target.closest('[data-id]'); if (!r) return;
  picker.hidden = true;
  if (pickSlot === 'tree') { location.hash = '#/p/' + encodeURIComponent(r.dataset.id); return; }
  if (pickSlot === 'anc') { location.hash = '#/a/' + encodeURIComponent(r.dataset.id); return; }
  if (pickSlot === 'A') S.pathA = r.dataset.id; else S.pathB = r.dataset.id;
  location.hash = pathHash();
});
$('#pclose').addEventListener('click', dismissPicker);
picker.addEventListener('click', e => { if (e.target === picker) dismissPicker(); });
document.addEventListener('keydown', e => {
  if (!picker.hidden && e.key === 'Escape' && !e.isComposing) {
    e.preventDefault(); e.stopPropagation(); dismissPicker();
  }
}, true);

/* ───────── ヘッダーの検索 ───────── */
const q = $('#q'), sug = $('#suggest');
// トップとヘッダーで同じ候補・件数・キーボード操作を使う。
let lastWord='', lastMatches=[];
function allMatches(word) {
  const key=norm(word);
  if(key!==lastWord){
    lastMatches=key?search(word,Infinity):[];
    lastWord=key;
  }
  return lastMatches;
}
function openMatches(word) {
  if(!norm(word))return;
  const here=S.view==='zukan' && location.hash==='#/zukan';
  const same=here && S.q===word && Object.entries(zDefaults).every(([key,value])=>
    ['q','zSort','zGroup','zSeed','zOpen'].includes(key)||S[key]===value) &&
    ((S.zSort==='birth' && S.zGroup)||(S.zSort==='match' && !S.zGroup));
  if(here)rememberZukan();
  if(!same)history.pushState({},'', '#/zukan');
  else history.replaceState({...history.state,zukan:null},'');
  zReset();
  Object.assign(S,{q:word,tq:'',zSort:'match',zGroup:false});
  route();
  rememberZukan();
}
function bindSearch(input,box,top) {
  let selected=-1, rows=[], composing=false;
  input.setAttribute('role','combobox');
  input.setAttribute('aria-autocomplete','list');
  input.setAttribute('aria-controls',box.id);
  input.setAttribute('aria-expanded','false');
  function close(){
    box.classList.remove('on');
    input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-expanded','false');
    selected=-1;
  }
  function fit(){
    if(!box.classList.contains('on'))return;
    const vp=window.visualViewport;
    const bottom=vp?vp.offsetTop+vp.height:innerHeight;
    const space=bottom-box.getBoundingClientRect().top-10;
    box.style.setProperty('--room',Math.max(48,Math.floor(space))+'px');
  }
  function fill(){
    close();
    if(!norm(input.value)||document.activeElement!==input)return;
    const results=allMatches(input.value);
    const count=results.length.toLocaleString('ja-JP');
    box.innerHTML=results.length
      ? '<div class="suggest-people" role="presentation">'+results.slice(0,8).map((p,i)=>srow(p,i,-1)).join('')+'</div>'+
        '<button type="button" role="option" aria-selected="false" class="see-all">検索結果をすべて見る（'+count+'人）</button>'
      : '<div class="search-none" role="option" aria-disabled="true">該当する人物がいません（0人）</div>';
    rows=[...box.querySelectorAll('button')];
    rows.forEach((r,i)=>{r.id=box.id+'-choice-'+i;r.tabIndex=-1;});
    box.classList.add('on');
    input.setAttribute('aria-expanded','true');
    fit();
  }
  function choose(row){
    const word=input.value.trim();
    if(!norm(word))return;
    close();input.blur();
    if(row?.dataset.id){
      rememberZukan();
      S.tq='';S.q='';q.value='';input.value='';
      location.hash='#/p/'+encodeURIComponent(row.dataset.id);
    }else openMatches(word);
  }
  function update(){
    fill();
    if(top){S.tq=input.value;return;}
    if(S.view!=='zukan')return;
    const word=norm(input.value)?input.value.trim():'';
    if(!word&&S.q)Object.assign(S,{zSort:'birth',zDir:1,zGroup:true});
    if(S.q!==word){S.q=word;zRefresh();}
  }
  input.addEventListener('compositionstart',()=>{composing=true;close();});
  input.addEventListener('compositionend',()=>{composing=false;update();});
  input.addEventListener('input',e=>{if(!composing&&!e.isComposing)update();});
  input.addEventListener('focus',fill);
  input.addEventListener('blur',()=>setTimeout(()=>{if(document.activeElement!==input)close();},150));
  input.addEventListener('keydown',e=>{
    if(composing||e.isComposing||e.keyCode===229)return;
    if(e.key==='Escape'){
      e.preventDefault();e.stopPropagation();close();input.blur();return;
    }
    if(!norm(input.value))return;
    if(e.key==='Enter'){
      e.preventDefault();choose(rows[selected]);return;
    }
    if(e.key!=='ArrowDown'&&e.key!=='ArrowUp')return;
    e.preventDefault();
    if(!box.classList.contains('on'))fill();
    if(!rows.length)return;
    selected=e.key==='ArrowDown'?(selected+1)%rows.length:selected<=0?rows.length-1:selected-1;
    rows.forEach((r,i)=>r.setAttribute('aria-selected',String(i===selected)));
    const r=rows[selected];
    input.setAttribute('aria-activedescendant',r.id);
    if(r.dataset.id)r.scrollIntoView({block:'nearest'});
  });
  box.addEventListener('mousedown',e=>e.preventDefault());
  box.addEventListener('click',e=>{
    const row=e.target.closest('button');
    if(row&&!composing)choose(row);
  });
  return fit;
}
const fitHeader=bindSearch(q,sug,false);
let fitTop;
function fitSearch(){fitHeader();fitTop?.();}
window.visualViewport?.addEventListener('resize',fitSearch);
window.visualViewport?.addEventListener('scroll',fitSearch);
window.addEventListener('resize',fitSearch);

/* ───────── 画面の切り替えと URL ───────── */
/* ───────── トップ（T943：時代・氏族・人物から選ぶ） ─────────
 * サイトを開くと最初にこの画面を出す（以前は徳川家康の家系図を開いていた）。
 * 氏名空欄の親（unknown）は、候補にも検索にも出さない。 */
// 古い index.html（トップの枠がない版）と新しい app.js が組み合わさっても動くように、枠がなければ作る（T945）
const vTop = $('#v-top') || (() => { const s = document.createElement('section'); s.className = 'view'; s.id = 'v-top'; s.setAttribute('aria-label', 'トップ'); $('#main').prepend(s); return s; })();
const FEATURED = ['amaterasu', 'jimmu-tenno', 'yamato-takeru', 'shotoku-taishi', 'nakatomi-no-kamatari', 'tenmu-tenno', 'kanmu-tenno', 'sugawara-no-michizane',
  'fujiwara-no-michinaga', 'murasaki-shikibu', 'taira-no-kiyomori', 'minamoto-no-yoritomo', 'minamoto-no-yoshitsune', 'hojo-masako', 'go-daigo-tenno', 'ashikaga-takauji',
  'ashikaga-yoshimitsu', 'oda-nobunaga', 'toyotomi-hideyoshi', 'tokugawa-ieyasu', 'tokugawa-iemitsu', 'tokugawa-yoshinobu', 'meiji-tenno'];
const TOP_SKIP_CLAN = new Set(['', '不明', '不詳']);
const topScore = p => (p.up || []).length + (p.down || []).length + (p.spouses || []).length + (p.img ? 40 : 0) + (FEATURED.includes(p.id) ? 30 : 0);
const topPick = (list, n) => list.filter(p => !p.unknown).sort((a, b) => topScore(b) - topScore(a) || byBirth(a, b)).slice(0, n).sort(byBirth);
const tcard = p => `<a class="card n" href="#/p/${encodeURIComponent(p.id)}">${ph(p, { tag: true })}<span class="nm">${esc(p.name)}</span><span class="yr">${esc(yrs(p))}</span></a>`;
const clanBase = c => String(c || '').replace(/（.*$/, '');
const doneIds = c => (c.ids || []).map(P).filter(p => p && !p.unknown);
// 完成した氏族は「名前＋期」で引く（T1592UI）。同じ名の家が別の期にもあるとき（第6期 井伊氏 15人と第7期 137人など）、名前だけで引くと最初の期に固定され、札の人数は後の期で上書きされた
const doneClan = (name, ph) => (DB.clans || []).find(c => clanBase(c.clan) === name && c.ids && (!ph || c.phase === ph));
// 期の名前（企画書 §5「第2期以降」）。トップの「氏族から選ぶ」で、完成した氏族を期ごとにまとめる（T966）
const PHASE_NAME = { '第2期': '古代主要氏族', '第3期': '藤原氏・公家', '第4期': '源氏・平氏', '第5期': '鎌倉・室町武家', '第6期': '戦国・安土桃山', '第7期': '江戸', '第8期': '明治以降' }; // TCBPHASE89：第8期は明治以降。旧第9期（未接続の人物）と海外の予定の見出しは出さない（企画書 2026-12-24 の合意）
const phaseNo = ph => +(String(ph || '').match(/\d+/) || [99])[0];
const TOP_MAIN = 12; // 「主な氏族」の札の数（皇室を含む）。完成した氏族は数に入れず、期ごとのまとまりに全部出す
// 札は2種類に分ける（T966）。旧版は「皇室・完成した氏族・人数の多い氏族」を21枚で切っていたので、完成した氏族が増えると大きい氏族が押し出された
// - main：皇室と、まだ完成していない人数の多い氏族（TOP_MAIN 枚まで）
// - phases：完成した氏族を期ごとに全部（上限なし）。期は番号順、期の中は氏族表の順（work/clans のファイル順＝時代順）
function topClans() {
  const cnt = new Map();
  for (const p of DB.list) if (!p.unknown && !TOP_SKIP_CLAN.has(p.clan)) cnt.set(p.clan, (cnt.get(p.clan) || 0) + 1);
  const done = new Map((DB.clans || []).map(c => [clanBase(c.clan), c]));
  // 完成した氏族は、氏族表の構成員（ids）で数える。データの氏族名が家ごとに違う人も含めるため
  // ph を渡すと、その期の氏族表で数える（期ごとの札。同じ名の家が別の期にあっても混ざらない）
  const tile = (c, ph) => { const d = ph ? doneClan(c, ph) : done.get(c); return { clan: c, ph: ph || '', n: d?.ids ? doneIds(d).length : cnt.get(c) || 0, done: c === '皇室' ? (DB.edition ? `${DB.edition} 完成` : '') : d ? `${d.phase || ''} 完成`.trim() : '' }; };
  const main = [...new Set(['皇室', ...[...cnt].sort((a, b) => b[1] - a[1]).map(c => c[0])])].filter(c => cnt.has(c) && (c === '皇室' || !done.has(c))).slice(0, TOP_MAIN).map(c => tile(c));
  const ph = new Map();
  for (const c of DB.clans || []) { const k = c.phase || ''; if (!ph.has(k)) ph.set(k, []); const b = clanBase(c.clan); if (!ph.get(k).some(t => t.clan === b)) ph.get(k).push(tile(b, k)); }
  const phases = [...ph].sort((a, b) => phaseNo(a[0]) - phaseNo(b[0])).map(([phase, tiles]) => ({ phase, name: PHASE_NAME[phase] || '', tiles }));
  return { main, phases };
}
const clanBtn = (c, small) => `<button type="button" data-tclan="${esc(c.clan)}"${c.ph ? ` data-tph="${esc(c.ph)}"` : ''} aria-pressed="${S.tClan === c.clan && (S.tPh || '') === (c.ph || '')}"><b>${esc(c.clan === '皇室' ? '皇室（天皇家）' : c.clan)}</b><small>${c.n.toLocaleString('ja-JP')}人</small>${c.done && !small ? `<em>${esc(c.done)}</em>` : ''}</button>`;
function topClanTiles() {
  const { main, phases } = topClans();
  // 開いておく期：いま選んでいる氏族のある期。なければ、いちばん新しい期
  const sel = phases.findIndex(p => p.tiles.some(t => t.clan === S.tClan && t.ph === (S.tPh || '')));
  const openAt = sel >= 0 ? sel : phases.length - 1;
  return `<div class="tclans" role="group" aria-label="主な氏族を選ぶ">${main.map(c => clanBtn(c)).join('')}</div>
    ${phases.map((p, i) => `<details class="tphase"${i === openAt ? ' open' : ''}><summary><span>${esc(p.phase)}${p.name ? ` ${esc(p.name)}` : ''}</span><small>完成 ${p.tiles.length}氏族</small></summary>
      <div class="tclans ts" role="group" aria-label="${esc(p.phase)}の完成した氏族を選ぶ">${p.tiles.map(c => clanBtn(c, true)).join('')}</div></details>`).join('')}`;
}
function topEraPanel() {
  const e = S.tEra, list = DB.list.filter(p => !p.unknown && (p.era || []).includes(e));
  return `<div class="tgrid">${topPick(list, 12).map(tcard).join('')}</div>
    <a class="btn tmore" href="#/zukan" data-zera="${esc(e)}">${esc(e)}の全員を図鑑で見る（${list.length.toLocaleString('ja-JP')}人）</a>`;
}
function topClanPanel() {
  const c = S.tClan; if (!c) return '<p class="thint">氏族を選ぶと、主な人物が出ます。</p>';
  const dc = doneClan(c, S.tPh);
  if (dc) { // 完成した氏族：氏族表の構成員を全員出す
    const all = doneIds(dc).sort(byBirth);
    return `<h3 class="tsub">${esc(dc.clan)}<small>${esc(dc.phase || '')} 完成・構成員${all.length}人</small></h3><div class="tgrid">${all.map(tcard).join('')}</div>`;
  }
  const list = DB.list.filter(p => !p.unknown && p.clan === c);
  return `<h3 class="tsub">${esc(c === '皇室' ? '皇室（天皇家）' : c)}</h3><div class="tgrid">${topPick(list, 12).map(tcard).join('')}</div>
    <a class="btn tmore" href="#/zukan" data-zclan="${esc(c)}">${esc(c)}の全員を図鑑で見る（${list.length.toLocaleString('ja-JP')}人）</a>`;
}
/* トップ（THOME6、2026-12-24 合意）：6つの入口と短い説明。PC・スマホ縦横で、原則スクロールなしで全部の入口が見える。
 * 入口の名前・説明・行き先はこの配列で変える・足す（並びもこの順）。soon は準備中で押せない。pick は人物を選んでから開く。
 * 時代の一覧は図鑑、氏族の一覧は「氏族から探す」（#/clans）へ移した。 */
const TOP_ICON = {
  nenpyo: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M7 13h4M7 17h8"/>',
  clans: '<path d="M12 3l8 4v2H4V7z"/><path d="M6 10v7M10 10v7M14 10v7M18 10v7M3 20h18"/>',
};
const TOP_ENTRIES = [
  { key: 'tree', label: '家系図', desc: '人物を選び、親子・夫婦・兄弟を中心から広げて見る', pick: 'tree' },
  { key: 'zukan', label: '人物図鑑', desc: '時代や氏族で絞り込み、収録した人物を一覧で探す', href: '#/zukan' },
  { key: 'anc', label: '先祖を遡る', desc: '人物を選び、父母・祖父母から先祖を順にたどる', pick: 'anc' },
  { key: 'path', label: '人物のつながり', desc: '2人を選び、親族のつながりを道筋で示す', href: '#/path' },
  { key: 'nenpyo', label: '日本史年表', desc: '神代から鎌倉幕府滅亡までの出来事を探す（暫定版）', href: 'nenpyo.html' },
  { key: 'clans', label: '氏族から探す', desc: '皇室・公家・武家などの家ごとに構成員を見る', href: '#/clans' },
];
const topIcon = k => (VIEWS.find(v => v[0] === k) || [])[2] || TOP_ICON[k] || '';
const topEntry = t => {
  const inner = `<svg viewBox="0 0 24 24" aria-hidden="true">${topIcon(t.key)}</svg><b>${esc(t.label)}${t.soon ? '<em>準備中</em>' : ''}</b><span>${esc(t.desc)}</span>`;
  if (t.soon) return `<div class="tent soon" data-tent="${t.key}" aria-disabled="true">${inner}</div>`;
  if (t.pick) return `<button type="button" class="tent" data-tent="${t.key}" data-tpick="${t.pick}">${inner}</button>`;
  return `<a class="tent" data-tent="${t.key}" href="${t.href}"${t.key === 'zukan' ? ' data-zall' : ''}>${inner}</a>`;
};
function renderTop() {
  const n = DB.list.filter(p => !p.unknown).length.toLocaleString('ja-JP');
  vTop.innerHTML = `<div class="twrap thome">
  <section class="thero">
    <h1>${esc(SITE_NAME)}</h1>
    <p class="tlead">神話から近代まで、${n}人の家系と人物を収録しています。</p>
    <div class="tsearch" role="search">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg>
      <input id="tq" type="search" placeholder="人物名・読み・別名で探す" autocomplete="off" enterkeyhint="search" aria-label="人物名・読み・別名で探す" value="${esc(S.tq || '')}">
      <div class="tsug" id="tsug" role="listbox"></div>
    </div>
  </section>
  <nav class="tentry" aria-label="機能を選ぶ">${TOP_ENTRIES.map(topEntry).join('')}</nav>
</div>`;
  fitTop=bindSearch($('#tq'),$('#tsug'),true);
}
/* 氏族から探す（THOME6）：旧トップの「氏族から選ぶ」をこの画面に移した。札・期ごとのまとまり・構成員の一覧は旧トップと同じ */
const vClan = $('#v-clan') || (() => { const s = document.createElement('section'); s.className = 'view'; s.id = 'v-clan'; s.setAttribute('aria-label', '氏族から探す'); $('#main').append(s); return s; })();
function renderClans() {
  const done = [DB.edition ? `${DB.edition}（天皇家）` : '', ...topClans().phases.map(p => `${p.phase}${p.name ? ` ${p.name}` : ''}（${p.tiles.length}氏族）`)].filter(Boolean);
  vClan.innerHTML = `<div class="twrap">
  <section class="tsec" aria-labelledby="th-clan">
    <h2 id="th-clan">氏族から探す</h2>
    ${done.length ? `<p class="tdone">完成：${done.map(esc).join('・')}</p>` : ''}
    ${topClanTiles()}
    <div id="tClanPanel">${topClanPanel()}</div>
  </section>
  <p class="tnote">人物を選ぶと、その人を中心にした家系図が開きます。</p>
</div>`;
}
function topClick(e) {
  const tp = e.target.closest('[data-tpick]'); if (tp) { openPicker(tp.dataset.tpick, tp); return; }
  const er = e.target.closest('[data-tera]');
  if (er) { S.tEra = er.dataset.tera; vTop.querySelectorAll('[data-tera]').forEach(b => b.setAttribute('aria-pressed', b === er)); $('#tEraPanel').innerHTML = topEraPanel(); return; }
  const cl = e.target.closest('[data-tclan]');
  if (cl) {
    // 選んだ札は「名前＋期」で覚える（T1592UI）。主な氏族の札は期を持たない
    const ph = cl.dataset.tph || '';
    const same = S.tClan === cl.dataset.tclan && (S.tPh || '') === ph;
    S.tClan = same ? null : cl.dataset.tclan; S.tPh = same ? null : ph || null;
    e.currentTarget.querySelectorAll('[data-tclan]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tclan === S.tClan && (b.dataset.tph || '') === (S.tPh || '')));
    const pn = $('#tClanPanel'); pn.innerHTML = topClanPanel();
    if (S.tClan) pn.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return;
  }
  // 図鑑への導線：選んだ時代・氏族で絞り込んだ図鑑を開く
  const z = e.target.closest('[data-zera],[data-zclan],[data-zall]');
  if (z) { zReset(); S.zEra = z.dataset.zera || 'all'; S.zClan = z.dataset.zclan || 'all'; }
}
vTop.addEventListener('click', topClick);
vClan.addEventListener('click', topClick);

const VIEWS = [
  ['top', 'トップ', '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h5v-6h4v6h5V10"/>'],
  ['tree', '家系図', '<path d="M12 5v4M6 13V11h12v2M12 9v4"/><rect x="9" y="1.5" width="6" height="4" rx="1"/><rect x="3" y="13" width="6" height="6" rx="1"/><rect x="15" y="13" width="6" height="6" rx="1"/><rect x="9.5" y="13" width="5" height="6" rx="1"/>'],
  ['anc', '遡る', '<path d="M5 20V14h7M12 14V8h7M12 14v6M19 8V3M19 8v5"/><circle cx="5" cy="20" r="1.6"/>'],
  ['zukan', '図鑑', '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'],
  ['path', 'つながり', '<circle cx="5" cy="6" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M7.5 6H14a3 3 0 010 6H10a3 3 0 000 6h6.5"/>'],
];
const hrefOf = v => (v === 'top' ? '#/' : v === 'tree' ? `#/p/${encodeURIComponent(S.focus || '')}` : v === 'anc' ? `#/a/${encodeURIComponent(S.anc || S.focus || '')}` : v === 'zukan' ? '#/zukan' : S.pathA || S.pathB ? `#/path/${encodeURIComponent(S.pathA || '')}/${encodeURIComponent(S.pathB || '')}` : '#/path'); // 両欄とも空なら引数なしにして、表示中の人物から始める（TCBPATHBLANK）
for (const nav of [$('#topnav'), $('#botnav')]) nav.addEventListener('click', e => {
  const link = e.target.closest('a[data-v]');
  if (!link || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.button !== 0) return;
  const v = link.dataset.v;
  if ((v === 'tree' && !S.focus) || (v === 'anc' && !S.anc && !S.focus)) {
    e.preventDefault();
    openPicker(v, link);
  } else if (v !== 'zukan') rememberZukan();
});
function renderNav() {
  $('#botnav').innerHTML = VIEWS.map(([v, l, i]) => `<a href="${hrefOf(v)}" data-v="${v}" ${S.view === v ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${i}</svg>${l}</a>`).join('');
  $('#topnav').innerHTML = VIEWS.map(([v, l]) => `<a href="${hrefOf(v)}" data-v="${v}" ${S.view === v ? 'aria-current="page"' : ''}>${l}</a>`).join('');
}
function show(v) {
  const was = S.view; S.view = v;
  directUI();
  for (const k of [...VIEWS.map(x => x[0]), 'clan']) $('#v-' + k).classList.toggle('on', k === v);
  $('#legend').hidden = v !== 'tree';
  document.body.classList.toggle('v-zukan', v === 'zukan');
  document.body.classList.toggle('v-path', v === 'path');
  document.body.classList.toggle('v-top', v === 'top');
  document.body.classList.toggle('v-clan', v === 'clan');
  syncSheetUI();
  if (v !== 'zukan' && S.q) {
    S.q = ''; q.value = '';
    if(S.zSort==='match')Object.assign(S,{zSort:'birth',zGroup:true,zDir:1});
  }
  renderNav();
  return was !== v;
}
/* 統合した旧ID（TCBMERGELINK）：旧リンクの人物IDを現IDにしたハッシュを返す。#/p・#/l・#/a は1つ目、#/path は1つ目と2つ目の引数。空の引数と /blood はそのまま。変わらなければ null */
function mergedHash(hash, map) {
  const raw = hash.replace(/^#\/?/, '').split('/');
  const at = raw[0] === 'path' ? [1, 2] : ['p', 'l', 'a'].includes(raw[0]) ? [1] : [];
  let changed = false;
  for (const i of at) {
    if (!raw[i]) continue;
    let id; try { id = decodeURIComponent(raw[i]); } catch { id = raw[i]; }
    const to = map.get(id);
    if (to) { raw[i] = encodeURIComponent(to); changed = true; }
  }
  return changed ? '#/' + raw.join('/') : null;
}
function route() {
  if (DB.merged?.size) { const h = mergedHash(location.hash, DB.merged); if (h) { location.replace(h); return; } } // 統合した旧IDの旧リンクは現IDで開く
  const parts = location.hash.replace(/^#\/?/, '').split('/').map(s => { try { return decodeURIComponent(s); } catch { return s; } });
  for (const x of document.querySelectorAll('.cand-note')) x.remove(); // 未接続の候補の説明は、その旧リンクの間だけ出す（T1375）
  const wasDirect = !!S.direct, inspected=S.inspect;
  S.direct = parts[0]==='l'; S.inspect=null;
  if(wasDirect && !S.direct && inspected && inspected!==S.focus) renderSheet();
  // トップ（#/）と、知らない画面名はトップを出す（T943）
  const KNOWN = ['p', 'l', 'a', 'zukan', 'path', 'clans'];
  if (!KNOWN.includes(parts[0])) { show('top'); renderTop(); vTop.scrollTop = 0; document.title = SITE_NAME; return; }
  if (parts[0] === 'clans') { show('clan'); renderClans(); vClan.scrollTop = 0; document.title = '氏族から探す｜' + SITE_NAME; return; }
  if (parts[0] === 'zukan') {
    const saved = history.state?.zukan;
    if (saved) {
      Object.assign(S,zDefaults,saved.filters);
      if(!Object.hasOwn(zOrders,S.zSort) && !(S.q && S.zSort==='match')) S.zSort='birth';
    }
    q.value = S.q;
    show('zukan'); renderZukan(saved?.left || 0);
    vZukan.scrollTop = saved?.top || 0;
    document.title = '人物図鑑｜' + SITE_NAME;
    return;
  }
  if (parts[0] === 'path') {
    // 引数のある空欄（#/path//B、#/path/A//blood など）はその欄の選択を外す（TCBPATHBLANK）。引数なしの #/path は前の選択か表示中の人物を使う
    S.pathA = P(parts[1]) ? parts[1] : parts.length > 1 && parts[1] === '' ? null : S.pathA || S.focus;
    S.pathB = P(parts[2]) ? parts[2] : parts.length > 2 && parts[2] === '' ? null : S.pathB;
    S.pathMode = parts[3] === 'blood' ? 'blood' : 'all';
    show('path'); renderPath(); document.title = '人物のつながり｜' + SITE_NAME; return;
  }
  if (parts[0] === 'a') {
    const id = P(parts[1]) ? parts[1] : S.anc || S.focus;
    if (!id) { location.replace('#/'); return; } // 人物がまだ選ばれていなければトップへ
    if (id !== S.anc) { // 本人と父母を開いた状態（祖父母まで見える）から始める
      S.anc = id;
      S.ancOpen = new Set([id, ...bioParents(P(id)).map(l => ancKey(id, l.id))]);
      vAnc.scrollTop = 0; vAnc.scrollLeft = 0;
    }
    if (S.focus !== id) { S.focus = id; S.rendered = false; }
    show('anc'); renderAnc(); renderSheet();
    document.title = P(id).name + 'の先祖を遡る｜' + SITE_NAME;
    return;
  }
  if (['p', 'l', 'a'].includes(parts[0]) && !P(parts[1]) && DB.cand?.has(parts[1])) { showCandidate(parts[1]); return; }
  const id = (parts[0] === 'p' || S.direct) && P(parts[1]) ? parts[1] : S.focus;
  if (!id) { location.replace('#/'); return; } // 人物がまだ選ばれていなければトップへ
  const changed = id !== S.focus || !S.rendered || wasDirect!==S.direct || !!inspected;
  S.focus = id;
  const viewChanged = show('tree');
  document.title = P(id).name + '｜' + SITE_NAME;
  renderTree(changed && S.rendered && !viewChanged && !wasDirect);
  if (changed || !sheet.innerHTML) renderSheet();
}

/* 未接続の候補（T1375）：既登録だが、資料で系図につなぐ根拠がない人物。家系図には入れず、旧リンクで開いたときにだけ説明を出す */
function showCandidate(id) {
  let c = DB.cand.get(id);
  if (c.q) c = DB.cand.get(c.of) || c; // 候補専用の空欄親の旧リンクは、その候補を出す
  show('top'); renderTop(); vTop.scrollTop = 0;
  const src = (c.sources || []).map(x => esc(x.title || x)).join('、');
  const box = document.createElement('section');
  box.className = 'cand-note'; box.setAttribute('role', 'note');
  box.innerHTML = `<h2>未接続の候補：${esc(c.n)}</h2>
  <p>この人物は以前の版で家系図に入っていましたが、つなぐ根拠が資料で確かめられないため、今は家系図に入れていません。人物の記録は残しています。</p>
  <dl><dt>理由</dt><dd>${esc(c.reason)}</dd><dt>戻す条件</dt><dd>${esc(c.restoreWhen)}</dd>${c.checked?.length ? `<dt>確かめた資料</dt><dd>${c.checked.map(esc).join('、')}</dd>` : ''}${src ? `<dt>以前の典拠</dt><dd>${src}</dd>` : ''}</dl>`;
  vTop.prepend(box);
  document.title = c.n + '（未接続の候補）｜' + SITE_NAME;
}

/* ───────── 起動 ───────── */
$('#legend .lgt').addEventListener('click', e => {
  const lg = $('#legend'); lg.classList.toggle('mini');
  e.currentTarget.setAttribute('aria-expanded', !lg.classList.contains('mini'));
});
let rt;
let lastMode = null;
addEventListener('resize', () => {
  const keep = S.keep; // 回転・幅の変化の前に見ていた所
  clearTimeout(rt); rt = setTimeout(() => {
    const mode = layoutMode();
    if (lastMode && mode !== lastMode && mode !== 'desk') document.body.classList.remove('sheet-off');
    if (mode !== lastMode) fullSheet=false;
    lastMode = mode;
    syncSheetUI();
    if (S.view === 'tree' && S.rendered) renderTree(false, keep);
  }, 150);
});
lastMode = layoutMode();
addEventListener('hashchange', route);
// 同じ図鑑URL内の全件検索ではhashchangeが発生しない。
addEventListener('popstate',e=>{
  if(S.view==='zukan' && location.hash==='#/zukan' && e.state?.zukan)route();
});

/* データ：最初に索引（index.json）だけを読み、詳細は表示する人物の分だけ data/p/{n}.json から読む（企画書 §4.1 の7） */
const KINDS = { b: 'biological', a: 'adoptive', y: 'yushi', l: 'lineage' };
const HCODE = { h: 'historical', l: 'legendary', d: 'disputed' };
const SLOT = { r: 'unrecorded', n: 'none', u: 'unresearched' };
const shardOf = id => { let h = 0x811c9dc5; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h % DB.shards; };
function loadIndex(j) {
  DB.source = j.source; DB.shards = j.shards; DB.stats = j.stats; DB.provisional = !!j.provisional; DB.edition = j.edition || ''; DB.clans = j.clans || [];
  DB.cand = new Map((j.candidates || []).map(c => [c.i, c])); // 未接続の候補（T1375）：家系図の外。旧リンクで開くと候補と表示する
  DB.merged = new Map(Object.entries(j.merged || {})); // 統合した旧ID → 現ID（TCBMERGELINK）
  const yv = v => (v ? { year: v[0], approx: !!v[1] } : null);
  const list = j.people.map(e => ({
    id: e.i, name: e.n, kana: e.k, gender: e.g === 'm' ? 'male' : e.g === 'f' ? 'female' : 'unknown',
    historicity: HCODE[e.h] || 'historical', era: e.e || [], clan: e.c || '', birth: yv(e.b), death: yv(e.d),
    titles: e.t ? [e.t] : [], img: e.m ? 1 : 0, unknown: !!e.q, aliases: (e.a || []).map(name => ({ name })),
    slot: { father: SLOT[e.p?.[0]] || null, mother: SLOT[e.p?.[1]] || null }, _e: e,
  }));
  const rel = a => { const o = { id: list[a[0]].id, kind: KINDS[a[1]] || a[1] }; if (a[2]) o.d = 1; if (a[3] != null) o.gen = a[3]; return o; };
  for (const p of list) {
    const e = p._e; delete p._e;
    p.up = (e.u || []).map(rel); p.down = (e.w || []).map(rel);
    p.spouses = (e.s || []).map(a => { const o = { id: list[a[0]].id, kind: a[1] }; if (a[2]) o.d = 1; if (a[3] != null) o.order = a[3]; return o; });
    p.siblings = (e.x || []).map(a => ({ id: list[a[0]].id, kind: a[1], ...(a[2] ? { d: 1 } : {}) }));
    DB.people.set(p.id, p);
  }
  DB.list = list;
}
/* 暫定版の表示：未調査の父母の枠が残るあいだは、画面の上に暫定版と出す（企画書 §7、T044） */
function renderProvisional() {
  const bar = $('#provis'), u = DB.stats?.slots?.u || 0;
  const n = v => Number(v || 0).toLocaleString('ja-JP');
  // 完成版（build.js --final）：第1期の範囲は調べ終えた。残る「調査中」は第1期の範囲外の人の枠なので、その旨を出す（T932）
  if (!DB.provisional && DB.edition && u) {
    // 第2期以降の完成した氏族（build.js が work/clans の "completed" から入れる。T936）
    const cl = DB.clans || [];
    const clanHead = cl.length ? `${cl.map(c => c.clan).join('・')} 完成／` : '';
    const clanBody = cl.length ? `<p>第2期（古代の主要氏族）は、氏族ごとに仕上げて公開しています。完成した氏族：${cl.map(c => `${c.clan}（構成員${n(c.members)}人、${c.completed}）`).join('、')}。氏族の全員と配偶者、配偶者の父母・兄弟姉妹まで調べ終えています。</p>` : '';
    bar.innerHTML = `<button type="button" aria-expanded="false"><b>${DB.edition} 完成版</b><span>${clanHead}範囲外の調査中の枠 ${n(u)} 件</span><i>説明</i></button>
  <div class="pv-body"><p>${DB.edition}（天皇家）の範囲は調べ終えた完成版です。${n(DB.stats.people)}人を収録しています。</p>${clanBody}
  <ul><li><span class="aslot st-u"><span>調査中</span></span>${DB.edition}${cl.length ? 'と完成した氏族' : ''}の範囲の外にいる人の枠（${n(u)}件）。次の期・次の氏族で調べます。</li>
  <li><span class="aslot st-r"><span>記録なし</span></span>史料を調べたが、親が記されていない枠（${n(DB.stats.slots.r)}件）。調べた史料を表示します。</li>
  <li><span class="aslot st-n"><span>親を持たない</span></span>神話などで、史料の上で親を持たない人物（${n(DB.stats.slots.n)}件）。</li></ul>
  <p>記録のない親は、氏名を空けた親として表示しています。詳しい確認は今後も続けます。</p></div>`;
    bar.hidden = false; document.body.classList.add('has-provis'); return;
  }
  if (!DB.provisional && !u) { bar.hidden = true; document.body.classList.remove('has-provis'); return; }
  bar.innerHTML = `<button type="button" aria-expanded="false"><b>暫定版</b><span>調査中の父母の枠 ${n(u)} 件</span><i>説明</i></button>
  <div class="pv-body"><p>この図鑑は調査の途中で公開している暫定版です。${n(DB.stats.people)}人を収録しています。父母の枠は次の3つに分けて表示しています。</p>
  <ul><li><span class="aslot st-u"><span>調査中</span></span>まだ調べ終えていない枠（${n(u)}件）。今後の調査で親がわかることがあります。</li>
  <li><span class="aslot st-r"><span>記録なし</span></span>史料を調べたが、親が記されていない枠（${n(DB.stats.slots.r)}件）。調べた史料を表示します。</li>
  <li><span class="aslot st-n"><span>親を持たない</span></span>神話などで、史料の上で親を持たない人物（${n(DB.stats.slots.n)}件）。</li></ul>
  <p>未調査の枠がなくなった時点で完成版とします。</p></div>`;
  bar.hidden = false; document.body.classList.add('has-provis');
}
$('#provis').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const open = $('#provis').classList.toggle('open'); b.setAttribute('aria-expanded', open);
});
const shardReq = new Map();
function ensureDetail(ids) {
  const need = [...new Set(ids.filter(id => P(id) && !P(id).full).map(shardOf))];
  return Promise.all(need.map(n => {
    if (!shardReq.has(n)) shardReq.set(n, fetch(`data/p/${n}.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(j => {
      for (const [id, o] of Object.entries(j.people)) { const p = P(id); if (p) { Object.assign(p, o); p.full = true; } }
    }).catch(err => { shardReq.delete(n); throw err; }));
    return shardReq.get(n);
  }));
}

async function start() {
  try {
    const r = await fetch('data/index.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(r.status);
    loadIndex(await r.json());
    indexPeople();
    renderProvisional();
    $('#loading').hidden = true;
    route();
    // トップを開いている間に、図鑑の名前順と件数を一度だけ用意する。
    if(S.view==='top' && 'requestIdleCallback' in window) requestIdleCallback(zPrepare);
  } catch (e) {
    $('#loading').textContent = 'データを読み込めませんでした。通信状態を確認して、再読み込みしてください。';
    console.error(e);
  }
}
start();
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
  // updateViaCache: 'none'：sw.js と、その中で読むファイルを HTTP キャッシュから取らない（T945）
  addEventListener('load', () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(err => console.warn('SW', err)));
}
})();

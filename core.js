// Shared UI + data core. Original code. (c) 2026 all rights reserved.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) {
    if (v === false || v == null) continue;
    if (k === 'class') e.className = v;
    else if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on') && typeof v === 'function') e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (k === 'checked' || k === 'selected' || k === 'disabled' || k === 'readOnly') e[k] = !!v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  add(e, kids);
  return e;
}
function add(e, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false) continue;
    e.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
}
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const r2 = n => Math.round((+n + Number.EPSILON) * 100) / 100;
export const num = v => { const n = parseFloat(v); return isFinite(n) ? n : 0; };
export const fmtN = (v, d = 0) => (+v || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtM = (v, cur = '', d = 2) => (cur ? cur + ' ' : '') + (+v || 0).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (d, n) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
export const fmtD = d => d ? new Date(d.length === 10 ? d + 'T00:00:00Z' : d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: d.length === 10 ? 'UTC' : undefined }) : '';
export const fmtDT = d => d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
export const badge = (t, kind) => h('span', { class: 'badge ' + (kind || bkind(t)) }, t);
function bkind(t) {
  t = String(t || '').toLowerCase();
  if (/(paid|done|posted|delivered|received|active|approved|completed|closed|ok|on time|available|released|confirmed|invoiced|reconciled|finished)/.test(t)) return 'g';
  if (/(draft|open|planned|pending|new|requested|quoted|assigned|loading|idle|scheduled)/.test(t)) return 'b';
  if (/(overdue|late|cancel|rejected|breakdown|failed|blocked|void|reversed|critical|delayed|maintenance|inactive|disputed)/.test(t)) return 'r';
  if (/(partial|transit|progress|in service|warning|picking|running|moving|on route|producing)/.test(t)) return 'y';
  return '';
}

// ---------- persistent store (IndexedDB, in-memory working copy) ----------
export class DB {
  constructor(name, seedFn, version = 1) { this.name = name; this.seedFn = seedFn; this.version = version; this.data = {}; this.seq = {}; this.listeners = []; this._t = null; this.dirty = new Set(); }
  async init() {
    this.idb = await new Promise((res, rej) => { const r = indexedDB.open(this.name, 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }).catch(() => null);
    let meta = this.idb ? await this._get('__meta') : null;
    if (!meta || meta.version !== this.version) { await this.reset(true); return; }
    this.seq = meta.seq || {};
    for (const c of meta.cols) this.data[c] = (await this._get('c:' + c)) || [];
  }
  _get(k) { return new Promise(res => { const r = this.idb.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }); }
  _put(k, v) { return new Promise(res => { const tx = this.idb.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => res(); }); }
  async reset(silent) {
    const s = this.seedFn(); this.data = s.data; this.seq = s.seq || {};
    for (const c of Object.keys(this.data)) { const mx = this.data[c].reduce((m, r) => Math.max(m, +r.id || 0), 0); this.seq[c] = Math.max(this.seq[c] || 0, mx); }
    this.dirty = new Set(Object.keys(this.data)); await this.flush();
    if (!silent) this.emit();
  }
  async flush() {
    if (!this.idb) return;
    for (const c of this.dirty) await this._put('c:' + c, JSON.parse(JSON.stringify(this.data[c])));
    this.dirty.clear();
    await this._put('__meta', { version: this.version, seq: this.seq, cols: Object.keys(this.data) });
  }
  touch(c) { this.dirty.add(c); clearTimeout(this._t); this._t = setTimeout(() => this.flush(), 250); }
  col(c) { return this.data[c] || (this.data[c] = []); }
  get(c, id) { return this.col(c).find(r => r.id === id || r.id == id); }
  nextId(c) { return this.seq[c] = (this.seq[c] || 0) + 1; }
  insert(c, rec) { rec.id = rec.id ?? this.nextId(c); this.col(c).push(rec); this.touch(c); return rec; }
  update(c, id, patch) { const r = this.get(c, id); if (!r) throw new Error('Record not found'); Object.assign(r, patch); this.touch(c); return r; }
  remove(c, id) { const a = this.col(c); const i = a.findIndex(r => r.id == id); if (i >= 0) a.splice(i, 1); this.touch(c); }
  on(fn) { this.listeners.push(fn); }
  emit() { this.listeners.forEach(f => f()); }
  exportJSON() { return JSON.stringify({ app: this.name, version: this.version, seq: this.seq, data: this.data }); }
  async importJSON(txt) {
    const o = JSON.parse(txt);
    if (o.app !== this.name || !o.data) throw new Error('This file is not a backup of this application');
    this.data = o.data; this.seq = o.seq || {}; this.dirty = new Set(Object.keys(this.data)); await this.flush(); this.emit();
  }
}

// ---------- toast / modal ----------
export function toast(msg, kind = 'ok') {
  let box = $('#toasts'); if (!box) { box = h('div', { id: 'toasts', 'aria-live': 'polite' }); document.body.append(box); }
  const t = h('div', { class: 'toast ' + kind }, msg); box.append(t); setTimeout(() => t.remove(), 4200);
}
export function modal(title, body, { wide = false, onClose } = {}) {
  const back = h('div', { class: 'modal-back', role: 'dialog', 'aria-modal': 'true', 'aria-label': title });
  const close = () => { back.remove(); document.removeEventListener('keydown', key); onClose && onClose(); };
  const key = e => { if (e.key === 'Escape') close(); };
  const box = h('div', { class: 'modal' + (wide ? ' wide' : '') }, h('div', { class: 'modal-h' }, h('h3', null, title), h('button', { class: 'x', 'aria-label': 'Close', onclick: close }, '×')), h('div', { class: 'modal-b' }, body));
  back.append(box); back.addEventListener('mousedown', e => { if (e.target === back) close(); });
  document.addEventListener('keydown', key); document.body.append(back);
  const f = $('input,select,textarea', box); f && f.focus();
  return { close, box };
}
export function confirmBox(msg, okLabel = 'Confirm') {
  return new Promise(res => {
    const m = modal('Please confirm', h('div', null, h('p', null, msg), h('div', { class: 'row-end' }, h('button', { class: 'btn', onclick: () => { m.close(); res(false); } }, 'Cancel'), h('button', { class: 'btn primary', onclick: () => { m.close(); res(true); } }, okLabel))), { onClose: () => res(false) });
  });
}

// ---------- forms ----------
// field: {k,label,type:text|number|date|select|textarea|checkbox|lines|display|email, options:[{v,l}]|fn, req, step, min, max, def, help, span, ro}
export function formEl(fields, values = {}, opts = {}) {
  const form = h('form', { class: 'form', novalidate: true });
  const inputs = {}; const state = { ...values };
  const grid = h('div', { class: 'grid' });
  const getOpts = f => typeof f.options === 'function' ? f.options(state) : (f.options || []);
  const readAll = () => { for (const f of fields) { if (f.type === 'display' || !inputs[f.k]) continue; state[f.k] = inputs[f.k].get(); } return state; };
  const refresh = () => { readAll(); if (opts.derive) { const d = opts.derive(state) || {}; for (const f of fields) if (f.type === 'display' && d[f.k] !== undefined) inputs[f.k].set(d[f.k]); } };
  for (const f of fields) {
    if (f.hide && f.hide(state)) continue;
    const wrap = h('label', { class: 'fld' + (f.span ? ' span' + f.span : '') + (f.type === 'lines' ? ' span4' : '') });
    if (f.type !== 'checkbox') wrap.append(h('span', { class: 'lbl' }, f.label, f.req ? h('b', { class: 'req' }, ' *') : ''));
    let inp, api;
    const v = state[f.k] ?? f.def ?? '';
    if (f.type === 'select') {
      inp = h('select', { disabled: f.ro });
      const ops = getOpts(f);
      if (!f.req || !f.noblank) inp.append(h('option', { value: '' }, f.blank || '— select —'));
      for (const o of ops) inp.append(h('option', { value: o.v, selected: String(o.v) === String(v) }, o.l));
      api = { get: () => { const x = inp.value; return x === '' ? '' : (f.num ? +x : (ops.some(o => typeof o.v === 'number') ? +x : x)); }, set: x => inp.value = x };
    } else if (f.type === 'textarea') { inp = h('textarea', { rows: 3, disabled: f.ro }, v); api = { get: () => inp.value, set: x => inp.value = x }; }
    else if (f.type === 'checkbox') { inp = h('input', { type: 'checkbox', checked: !!v }); wrap.classList.add('chk'); wrap.append(inp, h('span', null, f.label)); api = { get: () => inp.checked, set: x => inp.checked = x }; }
    else if (f.type === 'display') { inp = h('output', { class: 'disp' }, v); api = { get: () => inp.textContent, set: x => inp.textContent = x }; }
    else if (f.type === 'lines') { const L = linesEl(f, Array.isArray(state[f.k]) ? state[f.k] : [], refresh, state); inp = L.el; api = L; }
    else {
      inp = h('input', { type: f.type === 'number' ? 'number' : (f.type || 'text'), value: v, step: f.step || (f.type === 'number' ? 'any' : null), min: f.min, max: f.max, maxlength: f.maxlength, disabled: f.ro, placeholder: f.ph || '' });
      api = { get: () => f.type === 'number' ? (inp.value === '' ? '' : +inp.value) : inp.value.trim(), set: x => inp.value = x };
    }
    inputs[f.k] = api; inp.addEventListener('input', refresh); inp.addEventListener('change', () => { refresh(); if (f.onchange) f.onchange(state, inputs); });
    if (f.type !== 'checkbox') wrap.append(inp);
    if (f.help) wrap.append(h('small', null, f.help));
    wrap.append(h('em', { class: 'err' }));
    f._wrap = wrap; grid.append(wrap);
  }
  form.append(grid);
  const validate = () => {
    readAll(); let ok = true;
    for (const f of fields) {
      if (!f._wrap) continue; const er = $('.err', f._wrap); er.textContent = ''; let m = '';
      const v = state[f.k];
      if (f.req && (v === '' || v == null || (f.type === 'lines' && !v.length))) m = 'Required';
      else if (f.type === 'number' && v !== '' && v != null) { if (f.min != null && v < f.min) m = 'Must be at least ' + f.min; if (f.max != null && v > f.max) m = 'Must be at most ' + f.max; }
      else if (f.type === 'email' && v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) m = 'Enter a valid email';
      if (!m && f.check) m = f.check(v, state) || '';
      if (m) { er.textContent = m; ok = false; }
    }
    return ok;
  };
  refresh();
  return { el: form, values: () => readAll(), validate, refresh, inputs };
}
function linesEl(f, init, refresh, state) {
  const rows = []; const tbody = h('tbody'); const el = h('div', { class: 'lines' });
  const head = h('tr', null, f.cols.map(c => h('th', { class: c.type === 'number' ? 'r' : '' }, c.label)), h('th'));
  const addRow = (vals = {}) => {
    const tr = h('tr'); const cells = {};
    for (const c of f.cols) {
      let inp; const v = vals[c.k] ?? c.def ?? '';
      if (c.type === 'select') { const ops = typeof c.options === 'function' ? c.options(state) : c.options; inp = h('select'); inp.append(h('option', { value: '' }, '—')); for (const o of ops) inp.append(h('option', { value: o.v, selected: String(o.v) === String(v) }, o.l)); }
      else if (c.type === 'display') inp = h('output', { class: 'disp r' }, v);
      else inp = h('input', { type: c.type === 'number' ? 'number' : 'text', value: v, step: c.step || 'any', min: c.min, readOnly: c.ro });
      inp.addEventListener('input', () => { refresh(); });
      inp.addEventListener('change', () => { if (c.onchange) c.onchange(cells, tr); refresh(); });
      cells[c.k] = inp; tr.append(h('td', null, inp));
    }
    const rm = h('button', { type: 'button', class: 'btn ghost sm', 'aria-label': 'Remove line', onclick: () => { tr.remove(); rows.splice(rows.indexOf(entry), 1); refresh(); } }, '✕');
    tr.append(h('td', null, rm)); const entry = { cells, tr }; rows.push(entry); tbody.append(tr);
    return entry;
  };
  init.forEach(addRow); if (!init.length && !f.noDefaultRow) addRow();
  el.append(h('table', { class: 'tbl lines-t' }, h('thead', null, head), tbody), h('button', { type: 'button', class: 'btn sm', onclick: () => { addRow(); refresh(); } }, '+ ' + (f.addLabel || 'Add line')));
  const get = () => rows.map(r => { const o = {}; for (const c of f.cols) { const i = r.cells[c.k]; o[c.k] = c.type === 'number' ? (i.value === '' ? '' : +i.value) : (c.type === 'select' ? (i.value === '' ? '' : (c.num || (typeof (typeof c.options === 'function' ? c.options(state) : c.options)[0]?.v) === 'number' ? +i.value : i.value)) : (i.value ?? i.textContent)); } return o; }).filter(o => f.cols.some(c => c.k !== 'amount' && o[c.k] !== '' && o[c.k] != null && c.type !== 'display'));
  return { el, get, set: () => { }, rows };
}
export function openForm(title, fields, values, onSubmit, { wide = true, derive, submitLabel = 'Save', extra } = {}) {
  const F = formEl(fields, values, { derive });
  const m = modal(title, null, { wide });
  const body = $('.modal-b', m.box);
  const err = h('div', { class: 'form-err' });
  const save = h('button', { class: 'btn primary', type: 'submit' }, submitLabel);
  const bar = h('div', { class: 'row-end' }, err, h('button', { type: 'button', class: 'btn', onclick: m.close }, 'Cancel'), extra || '', save);
  F.el.append(bar); body.append(F.el);
  F.el.addEventListener('submit', async e => {
    e.preventDefault(); err.textContent = '';
    if (!F.validate()) { err.textContent = 'Please fix the highlighted fields.'; return; }
    try { const r = await onSubmit(F.values(), F); if (r !== false) m.close(); } catch (x) { err.textContent = x.message || String(x); }
  });
  return { m, F };
}

// ---------- data table ----------
export function dataTable({ cols, rows, onRow, search = true, pageSize = 25, filters = [], csv, actions, empty = 'No records', dense, foot }) {
  const st = { q: '', sort: null, dir: 1, page: 0, f: {} };
  const wrap = h('div', { class: 'dt' });
  const tools = h('div', { class: 'dt-tools' });
  const sIn = h('input', { type: 'search', placeholder: 'Search…', 'aria-label': 'Search', class: 'dt-search' });
  if (search) tools.append(sIn);
  const fSel = {};
  for (const f of filters) { const s = h('select', { 'aria-label': f.label }, h('option', { value: '' }, f.label + ': all'), f.options.map(o => h('option', { value: o.v ?? o }, o.l ?? o))); s.addEventListener('change', () => { st.f[f.k] = s.value; st.page = 0; draw(); }); tools.append(s); fSel[f.k] = s; }
  const cnt = h('span', { class: 'muted dt-count' });
  tools.append(h('span', { class: 'grow' }), cnt);
  if (csv) tools.append(h('button', { class: 'btn sm', onclick: () => downloadCSV(csv + '.csv', cols, current()) }, 'Export CSV'));
  if (actions) tools.append(actions);
  const tbl = h('table', { class: 'tbl' + (dense ? ' dense' : '') });
  const pager = h('div', { class: 'pager' });
  wrap.append(tools, h('div', { class: 'tbl-wrap' }, tbl), pager);
  const val = (c, r) => c.v ? c.v(r) : r[c.k];
  let filtered = [];
  function current() {
    let a = typeof rows === 'function' ? rows() : rows;
    for (const f of filters) { const x = st.f[f.k]; if (x) a = a.filter(r => String(f.get ? f.get(r) : r[f.k]) === x); }
    if (st.q) { const q = st.q.toLowerCase(); a = a.filter(r => cols.some(c => String(c.s ? c.s(r) : (val(c, r) ?? '')).toLowerCase().includes(q))); }
    if (st.sort != null) { const c = cols[st.sort]; a = [...a].sort((x, y) => { let p = val(c, x), q = val(c, y); if (typeof p === 'string' || typeof q === 'string') return String(p ?? '').localeCompare(String(q ?? ''), undefined, { numeric: true }) * st.dir; return ((p ?? 0) - (q ?? 0)) * st.dir; }); }
    return a;
  }
  function draw() {
    filtered = current(); const pages = Math.max(1, Math.ceil(filtered.length / pageSize)); st.page = Math.min(st.page, pages - 1);
    tbl.innerHTML = '';
    tbl.append(h('thead', null, h('tr', null, cols.map((c, i) => h('th', { class: (c.r ? 'r ' : '') + (c.nosort ? '' : 'sortable'), 'aria-sort': st.sort === i ? (st.dir > 0 ? 'ascending' : 'descending') : 'none', onclick: c.nosort ? null : () => { st.dir = st.sort === i ? -st.dir : 1; st.sort = i; draw(); } }, c.label, st.sort === i ? (st.dir > 0 ? ' ▲' : ' ▼') : '')))));
    const tb = h('tbody');
    const slice = filtered.slice(st.page * pageSize, (st.page + 1) * pageSize);
    if (!slice.length) tb.append(h('tr', null, h('td', { colspan: cols.length, class: 'empty' }, empty)));
    for (const r of slice) tb.append(h('tr', { class: onRow ? 'click' : '', tabindex: onRow ? 0 : null, onclick: onRow ? e => { if (!e.target.closest('button,a,input,select')) onRow(r); } : null, onkeydown: onRow ? e => { if (e.key === 'Enter') onRow(r); } : null }, cols.map(c => { const v = c.f ? c.f(r) : r[c.k]; return h('td', { class: c.r ? 'r' : '' }, v ?? ''); })));
    tbl.append(tb);
    if (foot) { const ft = foot(filtered); if (ft) tbl.append(h('tfoot', null, ft)); }
    cnt.textContent = filtered.length + ' record' + (filtered.length === 1 ? '' : 's');
    pager.innerHTML = '';
    if (pages > 1) pager.append(h('button', { class: 'btn sm', disabled: st.page === 0, onclick: () => { st.page--; draw(); } }, '‹ Prev'), h('span', null, `Page ${st.page + 1} of ${pages}`), h('button', { class: 'btn sm', disabled: st.page >= pages - 1, onclick: () => { st.page++; draw(); } }, 'Next ›'));
  }
  sIn.addEventListener('input', () => { st.q = sIn.value; st.page = 0; draw(); });
  draw(); wrap.redraw = draw; wrap.current = current;
  return wrap;
}
export function downloadCSV(name, cols, rows) {
  const q = v => { v = v == null ? '' : String(v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const cc = cols.filter(c => !c.nocsv && c.label);
  const lines = [cc.map(c => q(c.label)).join(',')];
  for (const r of rows) lines.push(cc.map(c => q(c.csv ? c.csv(r) : (c.v ? c.v(r) : r[c.k]))).join(','));
  download(name, '\ufeff' + lines.join('\n'), 'text/csv;charset=utf-8');
}
export function download(name, text, type = 'application/json') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name }); document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// ---------- charts (SVG) ----------
const PAL = ['#2563eb', '#0d9488', '#f59e0b', '#7c3aed', '#ef4444', '#0891b2', '#65a30d', '#db2777', '#475569', '#ea580c'];
export const pal = i => PAL[i % PAL.length];
export function barChart(data, { w = 560, hgt = 220, fmt = v => fmtN(v), horizontal = false, stacked = false, series } = {}) {
  // data: [{label, value}] or with series: [{label, values:[..]}]
  const pad = { l: 56, r: 12, t: 12, b: 34 };
  const vals = data.map(d => stacked ? d.values.reduce((a, b) => a + Math.max(0, b), 0) : (d.values ? Math.max(...d.values) : d.value));
  const max = Math.max(1e-9, ...vals) * 1.08, min0 = 0;
  const iw = w - pad.l - pad.r, ih = hgt - pad.t - pad.b;
  let g = `<svg viewBox="0 0 ${w} ${hgt}" class="chart" role="img" aria-label="Bar chart">`;
  for (let i = 0; i <= 4; i++) { const y = pad.t + ih - ih * i / 4; g += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y}" y2="${y}" class="grid"/><text x="${pad.l - 6}" y="${y + 4}" class="axis" text-anchor="end">${esc(compact(max * i / 4))}</text>`; }
  const bw = iw / data.length;
  data.forEach((d, i) => {
    const x0 = pad.l + bw * i;
    const arr = d.values || [d.value];
    if (stacked) { let acc = 0; arr.forEach((v, j) => { const hh = Math.max(0, v) / max * ih; g += `<rect x="${x0 + bw * .18}" y="${pad.t + ih - (acc + Math.max(0, v)) / max * ih}" width="${bw * .64}" height="${hh}" fill="${pal(j)}"><title>${esc(d.label)} · ${esc(series ? series[j] : '')}: ${esc(fmt(v))}</title></rect>`; acc += Math.max(0, v); }); }
    else arr.forEach((v, j) => { const k = arr.length; const bww = bw * .7 / k; const hh = Math.max(0, v) / max * ih; g += `<rect x="${x0 + bw * .15 + bww * j}" y="${pad.t + ih - hh}" width="${bww - 1}" height="${hh}" rx="2" fill="${pal(j)}"><title>${esc(d.label)}${series ? ' · ' + esc(series[j]) : ''}: ${esc(fmt(v))}</title></rect>`; });
    g += `<text x="${x0 + bw / 2}" y="${hgt - 14}" class="axis" text-anchor="middle">${esc(String(d.label).slice(0, 10))}</text>`;
  });
  g += '</svg>';
  const box = h('div', { class: 'chart-box', html: g });
  if (series) box.append(legend(series));
  return box;
}
export function lineChart(data, { w = 560, hgt = 220, fmt = v => fmtN(v), series = ['Value'] } = {}) {
  const pad = { l: 56, r: 12, t: 12, b: 30 };
  const all = data.flatMap(d => d.values); const max = Math.max(1e-9, ...all) * 1.08, min = Math.min(0, ...all);
  const iw = w - pad.l - pad.r, ih = hgt - pad.t - pad.b;
  const X = i => pad.l + (data.length < 2 ? iw / 2 : iw * i / (data.length - 1)), Y = v => pad.t + ih - (v - min) / (max - min) * ih;
  let g = `<svg viewBox="0 0 ${w} ${hgt}" class="chart" role="img" aria-label="Line chart">`;
  for (let i = 0; i <= 4; i++) { const v = min + (max - min) * i / 4, y = Y(v); g += `<line x1="${pad.l}" x2="${w - pad.r}" y1="${y}" y2="${y}" class="grid"/><text x="${pad.l - 6}" y="${y + 4}" class="axis" text-anchor="end">${esc(compact(v))}</text>`; }
  series.forEach((s, j) => { g += `<polyline fill="none" stroke="${pal(j)}" stroke-width="2.2" points="${data.map((d, i) => X(i) + ',' + Y(d.values[j])).join(' ')}"/>`; data.forEach((d, i) => g += `<circle cx="${X(i)}" cy="${Y(d.values[j])}" r="3" fill="${pal(j)}"><title>${esc(d.label)} · ${esc(s)}: ${esc(fmt(d.values[j]))}</title></circle>`); });
  const step = Math.ceil(data.length / 8);
  data.forEach((d, i) => { if (i % step === 0) g += `<text x="${X(i)}" y="${hgt - 10}" class="axis" text-anchor="middle">${esc(String(d.label).slice(0, 8))}</text>`; });
  g += '</svg>';
  const box = h('div', { class: 'chart-box', html: g }); if (series.length > 1) box.append(legend(series)); return box;
}
export function donut(data, { size = 180, fmt = v => fmtN(v) } = {}) {
  const tot = data.reduce((a, d) => a + Math.max(0, d.value), 0) || 1; let a0 = -Math.PI / 2; const R = 70, r = 44, c = size / 2;
  let g = `<svg viewBox="0 0 ${size} ${size}" class="donut" role="img" aria-label="Donut chart">`;
  data.forEach((d, i) => { const v = Math.max(0, d.value); if (!v) return; const a1 = a0 + v / tot * Math.PI * 2 - (data.length > 1 ? 0.012 : 0); const big = a1 - a0 > Math.PI ? 1 : 0; const p = (R_, a) => `${c + R_ * Math.cos(a)},${c + R_ * Math.sin(a)}`; if (v / tot > .9999) g += `<circle cx="${c}" cy="${c}" r="${(R + r) / 2}" fill="none" stroke="${pal(i)}" stroke-width="${R - r}"/>`; else g += `<path d="M${p(R, a0)} A${R},${R} 0 ${big} 1 ${p(R, a1)} L${p(r, a1)} A${r},${r} 0 ${big} 0 ${p(r, a0)}Z" fill="${pal(i)}"><title>${esc(d.label)}: ${esc(fmt(v))} (${(v / tot * 100).toFixed(1)}%)</title></path>`; a0 += v / tot * Math.PI * 2; });
  g += '</svg>';
  const box = h('div', { class: 'donut-box' }, h('div', { html: g }), h('ul', { class: 'legend v' }, data.map((d, i) => h('li', null, h('i', { style: 'background:' + pal(i) }), `${d.label} `, h('b', null, fmt(d.value))))));
  return box;
}
const legend = s => h('ul', { class: 'legend' }, s.map((n, i) => h('li', null, h('i', { style: 'background:' + pal(i) }), n)));
export function compact(v) { const a = Math.abs(v); const s = v < 0 ? '-' : ''; if (a >= 1e9) return s + (a / 1e9).toFixed(1).replace(/\.0$/, '') + 'B'; if (a >= 1e6) return s + (a / 1e6).toFixed(1).replace(/\.0$/, '') + 'M'; if (a >= 1e3) return s + (a / 1e3).toFixed(1).replace(/\.0$/, '') + 'K'; return s + (+a.toFixed(1)); }
export const kpi = (label, value, sub, kind) => h('div', { class: 'kpi ' + (kind || '') }, h('div', { class: 'kpi-l' }, label), h('div', { class: 'kpi-v' }, value), sub ? h('div', { class: 'kpi-s' }, sub) : '');
export const card = (title, body, tools) => h('section', { class: 'card' }, (title || tools) ? h('div', { class: 'card-h' }, h('h3', null, title || ''), tools || '') : '', h('div', { class: 'card-b' }, body));

// ---------- print ----------
export function printDoc(node, title = 'Document') {
  let a = $('#print-area'); if (!a) { a = h('div', { id: 'print-area' }); document.body.append(a); }
  a.innerHTML = ''; a.append(node.cloneNode(true));
  const old = document.title; document.title = title; document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); document.title = old; a.innerHTML = ''; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done); setTimeout(() => window.print(), 60);
}

// ---------- app shell / router ----------
export function createApp({ name, tagline, nav, routes, root = document.body, header, onRender, themeKey }) {
  const app = { name, route: '', params: new URLSearchParams() };
  const side = h('nav', { class: 'side', 'aria-label': 'Main' });
  const main = h('main', { class: 'main', id: 'main', tabindex: '-1' });
  const top = h('header', { class: 'top' });
  const shell = h('div', { class: 'shell' }, side, h('div', { class: 'col' }, top, main));
  root.append(h('a', { class: 'skip', href: '#main' }, 'Skip to content'), shell);
  const saved = localStorage.getItem(themeKey || 'theme'); if (saved) document.documentElement.dataset.theme = saved;
  function drawSide() {
    side.innerHTML = '';
    side.append(h('a', { class: 'brand', href: '#/' }, h('span', { class: 'logo', html: app.logo || '' }), h('span', null, h('b', null, name), h('small', null, tagline))));
    for (const g of nav) {
      if (g.items) { side.append(h('div', { class: 'ngrp' }, g.group)); for (const it of g.items) side.append(h('a', { class: 'nlink' + (isActive(it.to) ? ' on' : ''), href: '#' + it.to, onclick: () => document.body.classList.remove('menu') }, h('span', { class: 'ni' }, it.icon || '•'), it.label)); }
    }
  }
  const isActive = to => app.route === to || (to !== '/' && app.route.startsWith(to + '/'));
  function drawTop() {
    top.innerHTML = '';
    top.append(h('button', { class: 'burger', 'aria-label': 'Menu', onclick: () => document.body.classList.toggle('menu') }, '☰'), h('h1', { id: 'ptitle' }, ''), h('span', { class: 'grow' }), header ? header(app) : '', h('button', { class: 'btn ghost sm', 'aria-label': 'Toggle dark mode', onclick: () => { const d = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; document.documentElement.dataset.theme = d; localStorage.setItem(themeKey || 'theme', d); } }, '◐'));
  }
  app.title = t => { $('#ptitle').textContent = t; document.title = t + ' · ' + name; };
  async function render() {
    const hash = location.hash.slice(1) || '/'; const [path, q] = hash.split('?'); app.route = path; app.params = new URLSearchParams(q || '');
    drawSide(); main.innerHTML = '';
    let fn = routes[path]; let args = [];
    if (!fn) for (const k of Object.keys(routes)) { if (k.includes(':')) { const re = new RegExp('^' + k.replace(/:[a-z]+/gi, '([^/]+)') + '$'); const m = path.match(re); if (m) { fn = routes[k]; args = m.slice(1).map(decodeURIComponent); break; } } }
    if (!fn) { app.title('Not found'); main.append(h('div', { class: 'empty-state' }, h('h2', null, 'Page not found'), h('a', { class: 'btn primary', href: '#/' }, 'Go to dashboard'))); return; }
    try { const node = await fn(app, ...args); if (node) main.append(node); } catch (e) { console.error(e); main.append(h('div', { class: 'card' }, h('div', { class: 'card-b' }, h('h3', null, 'Something went wrong on this page'), h('p', { class: 'muted' }, e.message)))); }
    onRender && onRender(app); main.scrollTop = 0; window.scrollTo(0, 0);
  }
  app.render = render; app.refreshTop = drawTop;
  window.addEventListener('hashchange', render);
  app.start = () => { drawTop(); render(); };
  app.go = p => { location.hash = '#' + p; };
  return app;
}
export const link = (to, text) => h('a', { href: '#' + to, class: 'lnk' }, text);
export function tabs(items, active, onSel) {
  const box = h('div', { class: 'tabs', role: 'tablist' });
  items.forEach(it => box.append(h('button', { role: 'tab', class: 'tab' + (it.k === active ? ' on' : ''), 'aria-selected': it.k === active, onclick: () => onSel(it.k) }, it.l)));
  return box;
}
export const pageHead = (title, sub, ...actions) => h('div', { class: 'page-h' }, h('div', null, h('h2', null, title), sub ? h('p', { class: 'muted' }, sub) : ''), h('div', { class: 'acts' }, actions));

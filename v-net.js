// Kargolane TMS — carriers, rate cards, reports, compliance, settings, about
import { h, kpi, card, badge, dataTable, link, openForm, toast, barChart, lineChart, compact, fmtN, today, addDays, download, downloadCSV, confirmBox } from './core.js';
import { db, ops, S, saveS, dname, cname, catL, M, D, DT, cust, guard, vreg } from './ctx.js';
import { DEPOTS, CITIES, CATS, RULES } from './data.js';

// ---------- carriers ----------
export function carriers(app) {
  app.title('Carriers');
  const mk = () => openForm('New carrier', [
    { k: 'name', label: 'Carrier name', type: 'text', req: true },
    { k: 'base', label: 'Base depot', type: 'select', options: DEPOTS.map(d => ({ v: d.id, l: d.name })), noblank: true, def: 1 },
    { k: 'trucks', label: 'Fleet size', type: 'number', min: 1, def: 10 },
    { k: 'rating', label: 'Rating (0-5)', type: 'number', min: 0, max: 5, step: '0.1', def: 4 },
    { k: 'phone', label: 'Phone', type: 'text' },
  ], {}, guard(async v => { db.insert('carriers', { ...v, base: +v.base, trucks: +v.trucks, rating: +v.rating, lanes: 0 }); ops.audit('create', 'carrier', v.name); toast('Carrier added'); }));
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'Carriers'), h('p', { class: 'muted' }, 'Subcontractor network for overflow and spot capacity')), h('button', { class: 'btn primary', onclick: mk }, '+ New carrier')),
    dataTable({
      csv: 'carriers', search: true, pageSize: 25,
      rows: () => db.col('carriers'),
      cols: [
        { label: 'Carrier', k: 'name' }, { label: 'Base', f: r => dname(r.base), v: r => dname(r.base) },
        { label: 'Trucks', r: true, k: 'trucks' }, { label: 'Lanes', r: true, k: 'lanes' },
        { label: 'Rating', r: true, k: 'rating', f: r => r.rating.toFixed(1) + ' / 5' }, { label: 'Phone', v: r => r.phone, nocsv: false },
      ],
    }));
}

// ---------- rate cards ----------
export function rates(app) {
  app.title('Rate cards');
  const mk = () => openForm('New lane rate', [
    { k: 'from', label: 'From', type: 'select', options: CITIES.map(c => ({ v: c.id, l: c.name })), noblank: true, def: 1 },
    { k: 'to', label: 'To', type: 'select', options: CITIES.map(c => ({ v: c.id, l: c.name })), noblank: true, def: 6 },
    { k: 'cat', label: 'Category', type: 'select', options: ['van', 'rigid', 'artic'].map(k => ({ v: k, l: catL(k) })), noblank: true, def: 'artic' },
    { k: 'perKm', label: 'Rate per km (EUR)', type: 'number', req: true, min: 0.1, step: '0.01', def: 2.3 },
    { k: 'min', label: 'Minimum charge (EUR)', type: 'number', min: 0, def: 200 },
  ], {}, guard(async v => {
    if (+v.from === +v.to) throw new Error('Origin and destination must differ');
    const ex = db.col('rates').find(r => r.from === +v.from && r.to === +v.to && r.cat === v.cat);
    if (ex) Object.assign(ex, { perKm: +v.perKm, min: +v.min }); else db.insert('rates', { from: +v.from, to: +v.to, cat: v.cat, perKm: +v.perKm, min: +v.min });
    ops.audit('save', 'rate', cname(+v.from) + '-' + cname(+v.to) + ' ' + v.cat); toast('Rate saved');
  }));
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'Rate cards'), h('p', { class: 'muted' }, 'Contracted lane prices used for quoting')), h('button', { class: 'btn primary', onclick: mk }, '+ New lane rate')),
    dataTable({
      csv: 'rates', search: true, pageSize: 25,
      filters: [{ label: 'Category', options: ['van', 'rigid', 'artic'].map(k => ({ v: k, l: catL(k) })), fn: (r, v) => !v || r.cat === v }],
      rows: () => db.col('rates'),
      cols: [
        { label: 'From', f: r => cname(r.from), v: r => cname(r.from) }, { label: 'To', f: r => cname(r.to), v: r => cname(r.to) },
        { label: 'Category', f: r => catL(r.cat), v: r => catL(r.cat) },
        { label: 'EUR/km', r: true, k: 'perKm', f: r => M(r.perKm, 2) }, { label: 'Minimum', r: true, k: 'min', f: r => M(r.min) },
      ],
    }));
}

// ---------- reports ----------
export function reports(app) {
  app.title('Reports & KPIs');
  const k = ops.kpis(); const fuel = ops.fuelStats();
  const del = db.col('orders').filter(o => o.status === 'delivered');
  // margin + revenue by lane
  const lane = {};
  for (const o of del) { const c = ops.orderCost(o); const key = cname(o.from) + ' to ' + cname(o.to); const L = lane[key] = lane[key] || { rev: 0, cost: 0, n: 0, km: o.km }; L.rev += o.price || 0; L.cost += c ? c.cost : 0; L.n++; }
  const laneRows = Object.entries(lane).map(([l, v]) => ({ lane: l, orders: v.n, km: v.km, rev: v.rev, cost: v.cost, margin: v.rev - v.cost, pct: v.rev ? (v.rev - v.cost) / v.rev * 100 : 0, cpk: v.cost / (v.km * v.n) })).sort((a, b) => b.margin - a.margin);
  // cost per km by category
  const byCat = {};
  for (const t of db.col('trips').filter(t => t.status === 'closed')) { const v = db.get('vehicles', t.vehicle); if (!v) continue; const o = byCat[v.cat] = byCat[v.cat] || { km: 0, cost: 0 }; o.km += t.km; o.cost += t.cost?.total || 0; }
  const cpk = Object.entries(byCat).map(([c, v]) => ({ label: catL(c), value: Math.round(v.cost / Math.max(1, v.km) * 100) / 100 }));
  // weekly revenue
  const wk = {};
  for (const o of del) { const d = new Date(o.deliveredOn + 'T00:00:00Z'); const w = addDays(o.deliveredOn, -((d.getUTCDay() + 6) % 7)); wk[w] = (wk[w] || 0) + (o.price || 0); }
  const weeks = Object.keys(wk).sort().slice(-12);
  // top customers
  const byCust = {};
  for (const o of del) { const c = cust(o.customer); byCust[c?.name] = (byCust[c?.name] || 0) + (o.price || 0); }
  const topCust = Object.entries(byCust).map(([label, value]) => ({ label, value: Math.round(value) })).sort((a, b) => b.value - a.value).slice(0, 8);
  const dl = (pairs) => h('dl', { class: 'dl' }, ...pairs.flatMap(([k2, x]) => [h('dt', null, k2), h('dd', null, x)]));
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'Reports & KPIs'), h('p', { class: 'muted' }, 'Performance across the transport network (last 120 days of sample data)'))),
    h('div', { class: 'kpis' },
      kpi('On-time delivery', k.ontimePct + '%', k.delivered + ' delivered orders', k.ontimePct >= 92 ? 'good' : 'bad'),
      kpi('Fleet utilisation', k.utilPct + '%', 'powered units moving right now'),
      kpi('Revenue', M(k.revenue), 'delivered orders'),
      kpi('Total cost', M(k.cost), 'fuel + tolls + drivers'),
      kpi('Margin', M(k.margin), k.marginPct + '%', k.marginPct >= 15 ? 'good' : ''),
      kpi('CO2e', fmtN(fuel.co2, 0) + ' t', fmtN(fuel.liters) + ' L fuel')),
    h('div', { class: 'g2' },
      card('Revenue by week (EUR)', lineChart(weeks.map(w => ({ label: D(w), values: [Math.round(wk[w])] })), { series: ['Revenue'], fmt: v => compact(v) })),
      card('Cost per km by category (EUR)', barChart(cpk, { fmt: v => '€' + v })),
      card('Top customers by revenue', barChart(topCust, { horizontal: true, fmt: v => compact(v) })),
      card('Lane profitability', dataTable({
        dense: true, search: false, pageSize: 10, csv: 'lane-profitability',
        rows: () => laneRows,
        cols: [
          { label: 'Lane', k: 'lane' }, { label: 'Orders', r: true, k: 'orders' },
          { label: 'Revenue', r: true, k: 'rev', f: r => M(r.rev) }, { label: 'Cost', r: true, k: 'cost', f: r => M(r.cost) },
          { label: 'Margin', r: true, k: 'margin', f: r => M(r.margin) }, { label: 'Margin %', r: true, k: 'pct', f: r => r.pct.toFixed(1) + '%' },
          { label: 'Cost/km/order', r: true, k: 'cpk', f: r => M(r.cpk, 2) },
        ],
      }))),
  );
}

// ---------- compliance ----------
export function compliance(app) {
  app.title('Compliance');
  const alerts = ops.alerts();
  const t0 = today(); const weekStart = addDays(t0, -((new Date(t0 + 'T00:00:00Z').getUTCDay() + 6) % 7));
  const hours = db.col('drivers').filter(d => d.status === 'active').map(d => ({ d, h: db.col('trips').filter(t => t.driver === d.id && t.date >= weekStart && t.status !== 'cancelled').reduce((a, t) => a + t.hours, 0) })).filter(x => x.h > 0).sort((a, b) => b.h - a.h);
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'Compliance'), h('p', { class: 'muted' }, 'Document validity and driving-time monitoring (sample EU-style reference rules: max ' + RULES.maxDayH + ' h/day, ' + RULES.maxWeekH + ' h/week, ' + RULES.breakMin + ' min break after ' + RULES.maxContinuousH + ' h)'))),
    h('div', { class: 'kpis' },
      kpi('Open alerts', alerts.length, alerts.filter(a => a.sev === 'high').length + ' high priority', alerts.some(a => a.sev === 'high') ? 'bad' : 'good'),
      kpi('Drivers near weekly limit', hours.filter(x => x.h > RULES.warnWeekH).length, 'over ' + RULES.warnWeekH + ' h this week'),
      kpi('Licences expiring ≤ 30 days', db.col('drivers').filter(d => d.status === 'active' && d.licExp >= t0 && d.licExp <= addDays(t0, 30)).length, 'renewals to schedule')),
    h('div', { class: 'g2' },
      card('Alerts (' + alerts.length + ')', alerts.length ? h('ul', { class: 'attn' }, alerts.slice(0, 60).map(a => h('li', null, badge(a.sev === 'high' ? 'high' : 'medium', a.sev === 'high' ? 'r' : 'y'), ' ', h('b', null, a.kind), ' — ' + a.what))) : h('p', { class: 'muted' }, 'No open alerts.'),
        alerts.length > 60 ? h('p', { class: 'muted' }, 'Showing first 60 of ' + alerts.length) : ''),
      card('Driving hours this week', dataTable({
        dense: true, search: false, pageSize: 12, csv: 'driving-hours',
        rows: () => hours,
        cols: [
          { label: 'Driver', f: r => link('/drivers/' + r.d.id, r.d.name), v: r => r.d.name },
          { label: 'Licence', v: r => r.d.licCat },
          { label: 'Hours', r: true, k: 'h', f: r => r.h.toFixed(1) },
          { label: 'Status', f: r => badge(r.h > RULES.maxWeekH ? 'over limit' : r.h > RULES.warnWeekH ? 'near limit' : 'ok', r.h > RULES.maxWeekH ? 'r' : r.h > RULES.warnWeekH ? 'y' : 'g'), v: r => r.h > RULES.warnWeekH ? 'near/over' : 'ok' },
        ],
      }))));
}

// ---------- settings ----------
export function settings(app) {
  app.title('Settings & data');
  const dl = h('div', null);
  const save = guard(async () => { saveS(); toast('Settings saved'); });
  const exp = () => { download('kargolane-backup-' + today() + '.json', db.exportJSON()); toast('Backup downloaded'); };
  const imp = () => {
    const inp = h('input', { type: 'file', accept: 'application/json' });
    inp.onchange = guard(async () => { const f = inp.files[0]; if (!f) return; await db.importJSON(await f.text()); toast('Backup restored'); });
    inp.click();
  };
  const reseed = async () => { if (await confirmBox('Replace all current data with a fresh set of fictional sample data? Your changes will be lost.', 'Re-seed')) { await db.reset(); toast('Sample data regenerated'); } };
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'Settings & data'), h('p', { class: 'muted' }, 'Tariffs, data management and audit trail'))),
    h('div', { class: 'g2' },
      card('Costing parameters', h('div', { class: 'form' }, h('div', { class: 'grid' },
        h('div', { class: 'fld' }, h('span', { class: 'lbl' }, 'Fuel price (EUR/L)'), h('input', { class: 'inp', type: 'number', step: '0.01', min: '0', value: S.fuelPrice, onchange: e => { S.fuelPrice = +e.target.value; save(); } })),
        h('div', { class: 'fld' }, h('span', { class: 'lbl' }, 'Driver cost (EUR/h)'), h('input', { class: 'inp', type: 'number', step: '0.5', min: '0', value: S.driverRate, onchange: e => { S.driverRate = +e.target.value; save(); } })),
        h('div', { class: 'fld' }, h('span', { class: 'lbl' }, 'Currency'), h('span', { class: 'disp' }, 'EUR')),
        h('div', { class: 'fld' }, h('span', { class: 'lbl' }, 'Operating region'), h('span', { class: 'disp' }, S.region)))),
        h('p', { class: 'muted' }, 'Used when costing new trips. Existing trips keep their recorded cost.')),
      card('Data management', h('p', { class: 'muted' }, 'All data is stored locally in this browser (IndexedDB). Export a backup before switching devices or clearing site data.'),
        h('div', { style: 'display:flex;gap:8px;flex-wrap:wrap' },
          h('button', { class: 'btn', onclick: exp }, 'Export backup (JSON)'),
          h('button', { class: 'btn', onclick: imp }, 'Restore backup'),
          h('button', { class: 'btn danger', onclick: reseed }, 'Re-seed sample data')))),
    h('div', { style: 'margin-top:16px' }, card('Audit trail', dataTable({
      dense: true, search: false, pageSize: 12, rows: () => db.col('audit').slice(-50).reverse(),
      cols: [{ label: 'Time', f: r => DT(r.ts), v: r => r.ts }, { label: 'User', v: r => r.user }, { label: 'Action', v: r => r.action }, { label: 'Entity', v: r => r.entity }, { label: 'Reference', v: r => r.ref }],
    }))));
}

// ---------- about ----------
export function about(app) {
  app.title('About & honest limits');
  const li = (...x) => h('li', null, x);
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'About Kargolane TMS'), h('p', { class: 'muted' }, 'What this system is, and what it honestly is not'))),
    h('div', { class: 'g2' },
      card('What it does', h('ul', { class: 'attn' },
        li('Fleet register for ~1,000 vehicles across vans, rigids, artics and trailers'),
        li('Driver records with licence categories and validity'),
        li('Order booking with tariff quoting, trip planning with capacity and licence checks'),
        li('Dispatch workflow: plan, depart, arrive, POD with signature, close'),
        li('Live-style fleet map over OpenStreetMap with route lines'),
        li('Costing (fuel, tolls, driver), margins per order and lane, rate cards'),
        li('Maintenance work orders, fuel logs, consumption and CO2e'),
        li('Compliance alerts: licences, inspections, services, driving time'),
        li('Reports: on-time %, utilisation, revenue, margin, cost per km'))),
      card('Honest limits', h('ul', { class: 'attn' },
        li(h('b', null, 'Single-browser data: '), 'everything is stored in this browser (IndexedDB). A real multi-user fleet deployment needs a server backend with accounts and permissions.'),
        li(h('b', null, 'Simulated telemetry: '), 'map positions are generated by a deterministic simulation along planned routes. Real GPS tracking needs vehicle devices or a driver app streaming positions to a server.'),
        li(h('b', null, 'Reference rules only: '), 'driving-time checks follow simplified EU-style values for demonstration and are not legal advice.'),
        li(h('b', null, 'Sample data: '), 'all companies, people, vehicles and events are fictional.'),
        li(h('b', null, 'No payments or invoicing: '), 'commercial figures are for costing and margin analysis only.')))),
    h('p', { class: 'muted', style: 'margin-top:12px' }, 'Kargolane TMS · independent demonstration software · not affiliated with any transport-software vendor · map tiles © OpenStreetMap contributors · map library: Leaflet (BSD 2-Clause)'));
}

// Kargolane TMS — fleet, drivers, maintenance, fuel
import { h, kpi, card, badge, dataTable, link, openForm, toast, fmtN, today, addDays, barChart } from './core.js';
import { db, ops, dname, catL, M, D, DT, veh, drv, vreg, guard, VS, cust, cname } from './ctx.js';
import { DEPOTS, CATS, MAKES, RULES } from './data.js';

const depotOpts = () => DEPOTS.map(d => ({ v: d.id, l: d.name }));

// ---------- vehicles ----------
export function vehicles(app) {
  app.title('Fleet');
  const mk = () => openForm('Register vehicle', [
    { k: 'cat', label: 'Category', type: 'select', req: true, options: Object.keys(CATS).map(k => ({ v: k, l: catL(k) })), noblank: true, def: 'van' },
    { k: 'reg', label: 'Registration', type: 'text', req: true, ph: 'e.g. KL-1001' },
    { k: 'make', label: 'Make', type: 'text', req: true },
    { k: 'model', label: 'Model', type: 'text', req: true },
    { k: 'year', label: 'Year', type: 'number', req: true, min: 1990, max: 2027, def: 2024 },
    { k: 'fuel', label: 'Fuel', type: 'select', options: ['Diesel', 'LNG', 'Electric'].map(x => ({ v: x, l: x })), noblank: true, def: 'Diesel' },
    { k: 'homeDepot', label: 'Home depot', type: 'select', options: depotOpts(), noblank: true, def: 1 },
    { k: 'odo', label: 'Odometer (km)', type: 'number', min: 0, def: 0 },
    { k: 'inspExp', label: 'Inspection valid until', type: 'date', req: true, def: addDays(today(), 365) },
    { k: 'insExp', label: 'Insurance valid until', type: 'date', req: true, def: addDays(today(), 365) },
  ], {}, guard(async v => {
    if (db.col('vehicles').some(x => x.reg.toLowerCase() === v.reg.toLowerCase())) throw new Error('A vehicle with this registration already exists');
    db.insert('vehicles', { ...v, year: +v.year, odo: +v.odo, status: 'active', lastDepot: +v.homeDepot, homeDepot: +v.homeDepot, svcEvery: v.cat === 'van' ? 30000 : 45000, svcOdo: +v.odo + 40000, svcDate: addDays(today(), 180) });
    ops.audit('create', 'vehicle', v.reg); toast('Vehicle registered');
  }));

  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'Fleet'), h('p', { class: 'muted' }, db.col('vehicles').length + ' vehicles across ' + Object.keys(CATS).length + ' categories and ' + DEPOTS.length + ' depots')),
      h('button', { class: 'btn primary', onclick: mk }, '+ Register vehicle')),
    dataTable({
      csv: 'fleet', search: true, pageSize: 25, dense: true,
      filters: [
        { label: 'Category', options: Object.keys(CATS).map(k => ({ v: k, l: catL(k) })), fn: (r, v) => !v || r.cat === v },
        { label: 'Status', options: ['active', 'standby', 'maintenance', 'retired'], fn: (r, v) => !v || r.status === v },
        { label: 'Depot', options: DEPOTS.map(d => ({ v: String(d.id), l: d.name })), fn: (r, v) => !v || r.homeDepot === +v },
      ],
      rows: () => db.col('vehicles'),
      onRow: r => app.go('/vehicles/' + r.id),
      cols: [
        { label: 'Reg', f: r => link('/vehicles/' + r.id, r.reg), v: r => r.reg },
        { label: 'Category', f: r => catL(r.cat), v: r => catL(r.cat) },
        { label: 'Vehicle', f: r => r.make + ' ' + r.model, v: r => r.make + ' ' + r.model },
        { label: 'Year', r: true, k: 'year' },
        { label: 'Fuel', v: r => r.fuel },
        { label: 'Depot', f: r => dname(r.homeDepot), v: r => dname(r.homeDepot) },
        { label: 'Odometer', r: true, k: 'odo', f: r => r.cat === 'trailer' ? '—' : fmtN(r.odo) },
        { label: 'Status', f: r => badge(r.status), v: r => r.status },
      ],
    }));
}

export function vehicleDetail(app, id) {
  const v = veh(+id); if (!v) return h('div', null, 'Vehicle not found');
  app.title(v.reg);
  const d = db.col('drivers').find(x => x.vehicle === v.id);
  const cur = db.col('trips').find(t => t.vehicle === v.id && t.status === 'in transit');
  const fuelLogs = db.col('fuel').filter(f => f.vehicle === v.id).slice().reverse();
  const maints = db.col('maints').filter(m => m.vehicle === v.id).slice().reverse();
  const cons = ops.consumption(v.id);
  const dl = pairs => h('dl', { class: 'dl' }, ...pairs.flatMap(([k, x]) => [h('dt', null, k), h('dd', null, x)]));
  const setStatus = s => guard(async () => { v.status = s; db.touch('vehicles'); ops.audit('status', 'vehicle', v.reg + ' → ' + s); toast('Status: ' + s); });
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, v.reg, ' ', badge(v.status)), h('p', { class: 'muted' }, v.make + ' ' + v.model + ' · ' + catL(v.cat))),
      h('div', { class: 'acts' },
        v.cat !== 'trailer' ? h('button', { class: 'btn', onclick: () => fuelForm(app, v) }, 'Log fuel') : '',
        h('button', { class: 'btn', onclick: () => maintForm(app, v) }, 'New work order'),
        v.status !== 'retired' ? h('button', { class: 'btn danger', onclick: setStatus('retired') }, 'Retire') : h('button', { class: 'btn', onclick: setStatus('active') }, 'Reactivate'))),
    h('div', { class: 'g2' },
      card('Vehicle', dl([['Category', catL(v.cat)], ['Capacity', fmtN(CATS[v.cat].capKg) + ' kg · ' + CATS[v.cat].capM3 + ' m3'], ['Year', v.year], ['Fuel', v.fuel], ['Home depot', dname(v.homeDepot)], ['Odometer', v.cat === 'trailer' ? '—' : fmtN(v.odo) + ' km'], ['Assigned driver', d ? d.name : 'unassigned'], ['Current trip', cur ? link('/trips/' + cur.id, cur.no) : '—']])),
      card('Compliance & service', dl([['Inspection valid until', D(v.inspExp) + (v.inspExp < today() ? ' (overdue)' : '')], ['Insurance valid until', D(v.insExp)], ['Next service at', v.cat === 'trailer' ? '—' : fmtN(v.svcOdo) + ' km or ' + D(v.svcDate)], ['Consumption (logged)', cons ? cons + ' L/100km' : 'not enough fuel data'], ['Reference figure', CATS[v.cat].l100 ? CATS[v.cat].l100 + ' L/100km' : '—']]))),
    h('div', { class: 'g2', style: 'margin-top:16px' },
      card('Fuel log', dataTable({ dense: true, search: false, pageSize: 8, rows: () => fuelLogs, cols: [{ label: 'Date', f: r => D(r.date), v: r => r.date }, { label: 'Litres', r: true, f: r => fmtN(r.liters, 0) }, { label: 'Odometer', r: true, f: r => fmtN(r.odo) }, { label: 'Cost', r: true, f: r => M(r.cost) }] })),
      card('Maintenance', dataTable({ dense: true, search: false, pageSize: 8, rows: () => maints, cols: [{ label: 'WO', v: r => r.no }, { label: 'Type', v: r => r.type }, { label: 'Date', f: r => D(r.date), v: r => r.date }, { label: 'Cost', r: true, f: r => M(r.cost) }, { label: 'Status', f: r => badge(r.status), v: r => r.status }] })),
    ));
}

function fuelForm(app, v) {
  openForm('Log fuel · ' + v.reg, [
    { k: 'date', label: 'Date', type: 'date', req: true, def: today() },
    { k: 'liters', label: 'Litres', type: 'number', req: true, min: 1 },
    { k: 'odo', label: 'Odometer (km)', type: 'number', req: true, min: 0, def: v.odo || 0 },
    { k: 'priceL', label: 'Price per litre (EUR, blank = default)', type: 'number', min: 0, step: '0.001' },
  ], {}, guard(async x => { ops.logFuel({ vehicle: v.id, date: x.date, liters: x.liters, odo: x.odo, priceL: x.priceL }); toast('Fuel logged'); }));
}

function maintForm(app, v) {
  openForm('New work order · ' + v.reg, [
    { k: 'type', label: 'Type', type: 'select', options: ['Service', 'Repair', 'Inspection', 'Tires', 'Brakes'].map(x => ({ v: x, l: x })), noblank: true, def: 'Service' },
    { k: 'date', label: 'Date', type: 'date', req: true, def: today() },
    { k: 'cost', label: 'Estimated cost (EUR)', type: 'number', min: 0, def: 250 },
    { k: 'notes', label: 'Notes', type: 'textarea' },
  ], {}, guard(async x => { ops.saveMaint({ vehicle: v.id, type: x.type, date: x.date, cost: +x.cost, odo: v.odo || 0, notes: x.notes }); toast('Work order opened'); }));
}

// ---------- drivers ----------
export function drivers(app) {
  app.title('Drivers');
  const mk = () => openForm('New driver', [
    { k: 'name', label: 'Full name', type: 'text', req: true },
    { k: 'phone', label: 'Phone', type: 'text', req: true },
    { k: 'licCat', label: 'Licence category', type: 'select', options: ['B', 'C', 'CE'].map(x => ({ v: x, l: x })), noblank: true, def: 'CE' },
    { k: 'licExp', label: 'Licence valid until', type: 'date', req: true, def: addDays(today(), 720) },
    { k: 'homeDepot', label: 'Home depot', type: 'select', options: depotOpts(), noblank: true, def: 1 },
    { k: 'hired', label: 'Hired on', type: 'date', def: today() },
  ], {}, guard(async v => { db.insert('drivers', { ...v, homeDepot: +v.homeDepot, status: 'active', vehicle: null }); ops.audit('create', 'driver', v.name); toast('Driver added'); }));
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'Drivers'), h('p', { class: 'muted' }, db.col('drivers').length + ' drivers')), h('button', { class: 'btn primary', onclick: mk }, '+ New driver')),
    dataTable({
      csv: 'drivers', search: true, pageSize: 25, dense: true,
      filters: [
        { label: 'Licence', options: ['B', 'C', 'CE'], fn: (r, v) => !v || r.licCat === v },
        { label: 'Status', options: ['active', 'leave', 'off'], fn: (r, v) => !v || r.status === v },
      ],
      rows: () => db.col('drivers'),
      onRow: r => app.go('/drivers/' + r.id),
      cols: [
        { label: 'Name', f: r => link('/drivers/' + r.id, r.name), v: r => r.name },
        { label: 'Licence', v: r => r.licCat },
        { label: 'Licence expiry', f: r => D(r.licExp), v: r => r.licExp },
        { label: 'Depot', f: r => dname(r.homeDepot), v: r => dname(r.homeDepot) },
        { label: 'Vehicle', v: r => r.vehicle ? vreg(r.vehicle) : 'float' },
        { label: 'Status', f: r => badge(r.status), v: r => r.status },
      ],
    }));
}

export function driverDetail(app, id) {
  const d = drv(+id); if (!d) return h('div', null, 'Driver not found');
  app.title(d.name);
  const t0 = today(); const weekStart = addDays(t0, -((new Date(t0 + 'T00:00:00Z').getUTCDay() + 6) % 7));
  const trips = db.col('trips').filter(t => t.driver === d.id).slice().reverse();
  const wk = trips.filter(t => t.date >= weekStart && t.status !== 'cancelled').reduce((a, t) => a + t.hours, 0);
  const dl = pairs => h('dl', { class: 'dl' }, ...pairs.flatMap(([k, x]) => [h('dt', null, k), h('dd', null, x)]));
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, d.name, ' ', badge(d.status)), h('p', { class: 'muted' }, 'Licence ' + d.licCat + ' · ' + dname(d.homeDepot)))),
    h('div', { class: 'g2' },
      card('Driver', dl([['Phone', d.phone], ['Licence', d.licCat + ' · valid until ' + D(d.licExp) + (d.licExp < t0 ? ' (expired)' : '')], ['Hired', D(d.hired)], ['Assigned vehicle', d.vehicle ? link('/vehicles/' + d.vehicle, vreg(d.vehicle)) : 'float pool']])),
      card('Driving time (sample EU-style reference rules)', dl([['This week', Math.round(wk * 10) / 10 + ' h of max ' + RULES.maxWeekH + ' h'], ['Daily reference limit', RULES.maxDayH + ' h driving'], ['Break rule', RULES.breakMin + ' min after ' + RULES.maxContinuousH + ' h continuous driving'], ['Trips (all time)', trips.length]]))),
    h('div', { style: 'margin-top:16px' },
      card('Recent trips', dataTable({ dense: true, search: false, pageSize: 10, rows: () => trips.slice(0, 10), onRow: r => app.go('/trips/' + r.id), cols: [{ label: 'Trip', f: r => link('/trips/' + r.id, r.no), v: r => r.no }, { label: 'Lane', f: r => cname(r.from) + ' to ' + cname(r.to) }, { label: 'Date', f: r => D(r.date), v: r => r.date }, { label: 'Hours', r: true, v: r => r.hours }, { label: 'Status', f: r => badge(r.status), v: r => r.status }] }))));
}

// ---------- maintenance ----------
export function maintenance(app) {
  app.title('Maintenance');
  const rows = () => db.col('maints').slice().reverse();
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'Maintenance'), h('p', { class: 'muted' }, 'Work orders and workshop history')),
      h('button', { class: 'btn primary', onclick: () => openForm('New work order', [
        { k: 'vehicle', label: 'Vehicle', type: 'select', req: true, options: db.col('vehicles').filter(v => v.cat !== 'trailer' && v.status !== 'retired').map(v => ({ v: v.id, l: v.reg + ' · ' + catL(v.cat) })) },
        { k: 'type', label: 'Type', type: 'select', options: ['Service', 'Repair', 'Inspection', 'Tires', 'Brakes'].map(x => ({ v: x, l: x })), noblank: true, def: 'Service' },
        { k: 'date', label: 'Date', type: 'date', req: true, def: today() },
        { k: 'cost', label: 'Estimated cost (EUR)', type: 'number', min: 0, def: 250 },
        { k: 'notes', label: 'Notes', type: 'textarea' },
      ], {}, guard(async x => { ops.saveMaint({ vehicle: +x.vehicle, type: x.type, date: x.date, cost: +x.cost, odo: veh(+x.vehicle)?.odo || 0, notes: x.notes }); toast('Work order opened'); })) }, '+ New work order')),
    dataTable({
      csv: 'maintenance', search: true, pageSize: 25, dense: true,
      filters: [{ label: 'Status', options: ['open', 'done'], fn: (r, v) => !v || r.status === v }, { label: 'Type', options: ['Service', 'Repair', 'Inspection', 'Tires', 'Brakes'], fn: (r, v) => !v || r.type === v }],
      rows,
      onRow: r => app.go('/vehicles/' + r.vehicle),
      cols: [
        { label: 'WO', v: r => r.no }, { label: 'Vehicle', f: r => link('/vehicles/' + r.vehicle, vreg(r.vehicle)), v: r => vreg(r.vehicle) },
        { label: 'Type', v: r => r.type }, { label: 'Date', f: r => D(r.date), v: r => r.date },
        { label: 'Cost', r: true, k: 'cost', f: r => M(r.cost) }, { label: 'Notes', v: r => r.notes },
        { label: 'Status', f: r => badge(r.status), v: r => r.status },
        { label: '', nosort: true, nocsv: true, f: r => r.status === 'open' ? h('button', { class: 'btn sm', onclick: e => { e.stopPropagation(); guard(async () => { ops.closeMaint(r.id); toast('Work order closed; vehicle back in service'); })(); } }, 'Close') : '' },
      ],
    }));
}

// ---------- fuel ----------
export function fuel(app) {
  app.title('Fuel & energy');
  const fs = ops.fuelStats();
  const bars = Object.entries(fs.byCat).map(([c, v], i) => ({ label: catL(c), value: Math.round(v.l) }));
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'Fuel & energy'), h('p', { class: 'muted' }, 'Fuel logs, consumption and CO2e estimate'))),
    h('div', { class: 'kpis' },
      kpi('Fuel logged', fmtN(fs.liters) + ' L', 'all powered vehicles'),
      kpi('Fuel spend', M(fs.cost), 'sample price €' + db.col('fuel')[0]?.priceL?.toFixed(2) + '/L area'),
      kpi('CO2e estimate', fmtN(fs.co2, 0) + ' t', '2.68 kg per litre diesel equivalent')),
    h('div', { class: 'g2' },
      card('Litres by category', barChart(bars, { fmt: v => fmtN(v) })),
      card('Recent fuel logs', dataTable({
        dense: true, search: false, pageSize: 12, rows: () => db.col('fuel').slice(-60).reverse(),
        cols: [{ label: 'Date', f: r => D(r.date), v: r => r.date }, { label: 'Vehicle', f: r => link('/vehicles/' + r.vehicle, vreg(r.vehicle)), v: r => vreg(r.vehicle) }, { label: 'Litres', r: true, f: r => fmtN(r.liters, 0) }, { label: 'Odometer', r: true, f: r => fmtN(r.odo) }, { label: 'Cost', r: true, f: r => M(r.cost) }],
      }))));
}

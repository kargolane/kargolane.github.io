// Kargolane TMS — operations engine (dispatch, tracking simulation, costing, compliance)
import { r2, num, today, addDays } from './core.js';
import { CITIES, DEPOTS, CATS, roadKm, RULES, CO2_PER_L } from './data.js';

export class Tms {
  constructor(db, S) { this.db = db; this.S = S; this.user = 'dispatcher'; }
  city(id) { return CITIES.find(c => c.id === +id); }
  depot(id) { return DEPOTS.find(d => d.id === +id); }
  veh(id) { return this.db.get('vehicles', id); }
  drv(id) { return this.db.get('drivers', id); }
  cat(v) { return CATS[v.cat]; }
  km(from, to) { return roadKm(this.city(from), this.city(to)); }
  audit(action, entity, ref) { this.db.insert('audit', { ts: new Date().toISOString(), user: this.user, action, entity, ref }); }

  // ---------- rating & costing ----------
  laneRate(from, to, catKey) {
    const km = this.km(from, to); const c = CATS[catKey];
    const card = this.db.col('rates').find(r => r.from === +from && r.to === +to && r.cat === catKey);
    if (card) return { price: Math.max(card.min, r2(km * card.perKm)), km, perKm: card.perKm, source: 'rate card' };
    const base = { van: 1.35, rigid: 1.85, artic: 2.30 }[catKey] || 2.0;
    return { price: Math.max(90, r2(km * base)), km, perKm: base, source: 'standard tariff' };
  }
  tripCost(vehicle, km, hours) {
    const c = this.cat(vehicle);
    const fuel = r2(km / 100 * c.l100 * this.S.fuelPrice);
    const toll = r2(km * c.tollKm);
    const driver = r2(hours * this.S.driverRate);
    return { fuel, toll, driver, total: r2(fuel + toll + driver) };
  }
  orderCost(o) {
    const t = o.trip ? this.db.get('trips', o.trip) : null;
    if (!t) return null;
    const v = this.veh(t.vehicle); const share = o.weight / Math.max(1, t.orders.reduce((a, id) => a + (this.db.get('orders', id)?.weight || 0), 0));
    const c = t.cost || this.tripCost(v, t.km, t.hours);
    return { share: r2(share * 100), cost: r2(c.total * share), margin: r2((o.price || 0) - c.total * share) };
  }

  // ---------- orders & dispatch ----------
  saveOrder(rec) {
    if (!rec.customer || !rec.from || !rec.to) throw new Error('Customer, origin and destination are required');
    if (rec.from === rec.to) throw new Error('Origin and destination must differ');
    if (num(rec.weight) <= 0) throw new Error('Weight must be greater than zero');
    const r = this.laneRate(rec.from, rec.to, rec.cat || 'artic');
    rec.price = rec.price != null && rec.price !== '' ? r2(num(rec.price)) : r.price;
    rec.km = r.km;
    if (rec.id) { const o = this.db.get('orders', rec.id); if (!['booked'].includes(o.status)) throw new Error('Only booked orders can be edited'); Object.assign(o, rec); this.db.touch('orders'); return o; }
    const o = this.db.insert('orders', { ...rec, no: 'SH-' + String(this.db.nextId('ordno')).padStart(6, '0'), status: 'booked', trip: null, pod: null });
    this.audit('create', 'order', o.no); return o;
  }
  cancelOrder(id) {
    const o = this.db.get('orders', id);
    if (!['booked'].includes(o.status)) throw new Error('Only unplanned orders can be cancelled');
    o.status = 'cancelled'; this.db.touch('orders'); this.audit('cancel', 'order', o.no);
  }
  planTrip({ vehicle, driver, orders, date, departH }) {
    const v = this.veh(vehicle), d = this.drv(driver);
    if (!v || v.status === 'retired') throw new Error('Choose an available vehicle');
    if (v.cat === 'trailer') throw new Error('A trailer cannot run a trip on its own');
    if (!d || d.status !== 'active') throw new Error('Choose an active driver');
    if (d.licCat === 'B' && v.cat !== 'van') throw new Error('Driver licence ' + d.licCat + ' does not cover ' + CATS[v.cat].label);
    if ((d.licCat === 'C') && v.cat === 'artic') throw new Error('An articulated truck needs a CE licence');
    const os = orders.map(id => this.db.get('orders', id));
    if (!os.length) throw new Error('Add at least one order');
    for (const o of os) { if (o.status !== 'booked') throw new Error(o.no + ' is not available for planning'); }
    const from = os[0].from, to = os[0].to;
    for (const o of os) if (o.from !== from || o.to !== to) throw new Error('All orders on a trip must share the same lane (' + this.city(from).name + ' to ' + this.city(to).name + ')');
    const w = os.reduce((a, o) => a + o.weight, 0), cap = CATS[v.cat].capKg;
    if (w > cap) throw new Error(`Overloaded: ${w.toLocaleString()} kg exceeds ${v.reg} capacity of ${cap.toLocaleString()} kg`);
    const km = this.km(from, to);
    const hours = r2(km / CATS[v.cat].kmh + 1.2); // driving + handling allowance
    this.checkDrivingTime(d, date, hours);
    const busy = this.db.col('trips').find(t => t.date === date && t.status === 'planned' && (t.vehicle === v.id || t.driver === d.id));
    if (busy) throw new Error((busy.vehicle === v.id ? v.reg : d.name) + ' already has a planned trip on ' + date);
    const t = this.db.insert('trips', {
      no: 'TR-' + String(this.db.nextId('tripno')).padStart(6, '0'), vehicle: v.id, driver: d.id, orders: os.map(o => o.id),
      from, to, date, departH: departH || '06:00', km, hours, status: 'planned', cost: this.tripCost(v, km, hours),
      departAt: null, arriveAt: null, events: [{ ts: date + 'T' + (departH || '06:00'), what: 'Trip planned' }],
    });
    for (const o of os) { o.status = 'planned'; o.trip = t.id; }
    this.db.touch('orders'); this.audit('plan', 'trip', t.no + ' · ' + v.reg + ' · ' + os.length + ' orders');
    return t;
  }
  checkDrivingTime(d, date, addH) {
    const weekStart = addDays(date, -((new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7));
    const wk = this.db.col('trips').filter(t => t.driver === d.id && t.date >= weekStart && t.date <= date && t.status !== 'cancelled').reduce((a, t) => a + t.hours, 0);
    if (addH > RULES.maxDayH) throw new Error(`Planned ${addH} h exceeds the ${RULES.maxDayH} h daily driving-time reference limit`);
    if (wk + addH > RULES.maxWeekH) throw new Error(`Weekly driving-time reference limit would be exceeded (${r2(wk)} h + ${addH} h > ${RULES.maxWeekH} h)`);
    return { weekH: r2(wk) };
  }
  tripAction(id, act, ts) {
    const t = this.db.get('trips', id); ts = ts || new Date().toISOString().slice(0, 16);
    if (act === 'depart') {
      if (t.status !== 'planned') throw new Error('Only planned trips can depart');
      t.status = 'in transit'; t.departAt = ts; t.events.push({ ts, what: 'Departed ' + this.city(t.from).name });
      this.veh(t.vehicle).lat = null; // live position computed by tracker
    } else if (act === 'arrive') {
      if (t.status !== 'in transit') throw new Error('Only trips in transit can arrive');
      t.status = 'arrived'; t.arriveAt = ts; t.events.push({ ts, what: 'Arrived ' + this.city(t.to).name });
      const v = this.veh(t.vehicle); v.odo = (v.odo || 0) + t.km; v.lastDepot = DEPOTS.find(dp => dp.city === t.to)?.id || v.lastDepot;
      this.db.touch('vehicles');
    } else if (act === 'close') {
      if (t.status !== 'arrived') throw new Error('Arrive the trip before closing');
      t.status = 'closed';
      for (const oid of t.orders) { const o = this.db.get('orders', oid); if (o.status === 'in transit') { o.status = 'delivered'; o.deliveredOn = ts.slice(0, 10); } }
      this.db.touch('orders');
    } else if (act === 'cancel') {
      if (!['planned'].includes(t.status)) throw new Error('Only planned trips can be cancelled');
      t.status = 'cancelled';
      for (const oid of t.orders) { const o = this.db.get('orders', oid); o.status = 'booked'; o.trip = null; }
      this.db.touch('orders');
    } else throw new Error('Unknown action');
    for (const oid of t.orders) { const o = this.db.get('orders', oid); if (act === 'depart') o.status = 'in transit'; }
    this.db.touch('trips'); this.audit(act, 'trip', t.no); return t;
  }
  savePod(tripId, { receiver, note, sig, ts }) {
    const t = this.db.get('trips', tripId);
    if (t.status !== 'arrived') throw new Error('The trip must have arrived before a proof of delivery can be captured');
    if (!receiver) throw new Error('Receiver name is required');
    if (!sig || sig.length < 100) throw new Error('A signature is required');
    const pod = this.db.insert('pods', { trip: t.id, orders: [...t.orders], receiver, note: note || '', sig, ts: ts || new Date().toISOString() });
    for (const oid of t.orders) { const o = this.db.get('orders', oid); o.pod = pod.id; }
    this.db.touch('orders'); this.audit('pod', 'trip', t.no + ' · ' + receiver); return pod;
  }

  // ---------- live tracking (SIMULATED telemetry — demonstration only) ----------
  position(v, now = Date.now()) {
    const t = this.db.col('trips').find(x => x.vehicle === v.id && x.status === 'in transit');
    if (!t || !t.departAt) { const dp = this.depot(v.lastDepot || v.homeDepot); const c = this.city(dp.city); const j = (v.id % 97) / 97; return { lat: c.lat + (j - .5) * .06, lon: c.lon + ((v.id % 53) / 53 - .5) * .06, state: v.status === 'maintenance' ? 'maintenance' : 'parked', trip: null }; }
    const a = this.city(t.from), b2 = this.city(t.to);
    const dep = new Date(t.departAt).getTime(); const durMs = t.hours * 3600e3;
    let p = (now - dep) / durMs; p = Math.max(0, Math.min(1, p));
    const wob = Math.sin(v.id * 12.9898) * .02;
    return { lat: a.lat + (b2.lat - a.lat) * p + wob, lon: a.lon + (b2.lon - a.lon) * p + wob, state: 'moving', trip: t, progress: Math.round(p * 100), speed: p > 0 && p < 1 ? CATS[v.cat].kmh : 0 };
  }
  fleetPositions() { return this.db.col('vehicles').filter(v => v.cat !== 'trailer' && v.status !== 'retired').map(v => ({ v, pos: this.position(v) })); }

  // ---------- maintenance & fuel ----------
  saveMaint(rec) {
    if (!rec.vehicle) throw new Error('Choose a vehicle');
    if (num(rec.cost) < 0) throw new Error('Cost cannot be negative');
    const v = this.veh(rec.vehicle);
    const m = this.db.insert('maints', { ...rec, status: rec.status || 'open', no: 'WO-' + String(this.db.nextId('wono')).padStart(5, '0') });
    if (m.status === 'open' && v.status !== 'retired') { v.status = 'maintenance'; this.db.touch('vehicles'); }
    this.audit('create', 'work order', m.no + ' · ' + v.reg); return m;
  }
  closeMaint(id, odo) {
    const m = this.db.get('maints', id); if (m.status !== 'open') throw new Error('Already closed');
    m.status = 'done'; m.closedOn = today(); const v = this.veh(m.vehicle);
    if (odo && odo > (v.odo || 0)) v.odo = odo;
    if (v.status === 'maintenance' && !this.db.col('maints').some(x => x.vehicle === v.id && x.status === 'open' && x.id !== m.id)) v.status = 'active';
    v.svcOdo = (v.odo || 0) + v.svcEvery; v.svcDate = addDays(today(), 180);
    this.db.touch('vehicles'); this.db.touch('maints'); this.audit('close', 'work order', m.no);
  }
  logFuel({ vehicle, date, liters, odo, priceL }) {
    liters = num(liters); if (liters <= 0) throw new Error('Litres must be greater than zero');
    const v = this.veh(vehicle); if (!v) throw new Error('Choose a vehicle');
    odo = num(odo); if (odo && odo < (v.odo || 0)) throw new Error('Odometer is lower than the current reading');
    const f = this.db.insert('fuel', { vehicle: v.id, date: date || today(), liters, odo: odo || v.odo || 0, priceL: num(priceL) || this.S.fuelPrice, cost: r2(liters * (num(priceL) || this.S.fuelPrice)) });
    if (odo) { v.odo = odo; this.db.touch('vehicles'); }
    this.audit('fuel', 'vehicle', v.reg + ' · ' + liters + ' L'); return f;
  }
  consumption(vehicle) { // L/100km between consecutive fuel logs
    const logs = this.db.col('fuel').filter(f => f.vehicle === vehicle).sort((a, b) => a.odo - b.odo);
    if (logs.length < 2) return null;
    let l = 0, km = 0; for (let i = 1; i < logs.length; i++) { const d = logs[i].odo - logs[i - 1].odo; if (d > 0) { l += logs[i].liters; km += d; } }
    return km > 0 ? r2(l / km * 100) : null;
  }

  // ---------- compliance & alerts ----------
  alerts() {
    const out = []; const t0 = today(); const soon = addDays(t0, 30);
    for (const d of this.db.col('drivers')) {
      if (d.status !== 'active') continue;
      if (d.licExp < t0) out.push({ sev: 'high', kind: 'Licence expired', what: d.name + ' · licence ' + d.licCat + ' expired ' + d.licExp });
      else if (d.licExp <= soon) out.push({ sev: 'med', kind: 'Licence expiring', what: d.name + ' · expires ' + d.licExp });
    }
    for (const v of this.db.col('vehicles')) {
      if (v.status === 'retired') continue;
      if (v.inspExp < t0) out.push({ sev: 'high', kind: 'Inspection overdue', what: v.reg + ' · inspection due ' + v.inspExp });
      else if (v.inspExp <= soon) out.push({ sev: 'med', kind: 'Inspection due', what: v.reg + ' · due ' + v.inspExp });
      if (v.cat !== 'trailer' && (v.odo || 0) >= (v.svcOdo || 1e15) - 1500) out.push({ sev: 'med', kind: 'Service due', what: v.reg + ' · service at ' + (v.svcOdo || 0).toLocaleString() + ' km, now ' + (v.odo || 0).toLocaleString() });
    }
    for (const d of this.db.col('drivers').filter(d => d.status === 'active')) {
      const weekStart = addDays(t0, -((new Date(t0 + 'T00:00:00Z').getUTCDay() + 6) % 7));
      const wk = this.db.col('trips').filter(t => t.driver === d.id && t.date >= weekStart && ['planned', 'in transit', 'arrived', 'closed'].includes(t.status)).reduce((a, t) => a + t.hours, 0);
      if (wk > RULES.warnWeekH) out.push({ sev: wk > RULES.maxWeekH ? 'high' : 'med', kind: 'Driving hours', what: d.name + ' · ' + r2(wk) + ' h this week (reference limit ' + RULES.maxWeekH + ' h)' });
    }
    return out.sort((a, b) => (a.sev === 'high' ? 0 : 1) - (b.sev === 'high' ? 0 : 1));
  }

  // ---------- KPIs ----------
  kpis() {
    const vs = this.db.col('vehicles').filter(v => v.status !== 'retired');
    const powered = vs.filter(v => v.cat !== 'trailer');
    const orders = this.db.col('orders').filter(o => o.status !== 'cancelled');
    const del = orders.filter(o => o.status === 'delivered');
    const ontime = del.filter(o => !o.eta || o.deliveredOn <= o.eta);
    const moving = this.db.col('trips').filter(t => t.status === 'in transit').length;
    const rev = r2(del.reduce((a, o) => a + (o.price || 0), 0));
    let cost = 0; for (const o of del) { const c = this.orderCost(o); if (c) cost += c.cost; }
    cost = r2(cost);
    return {
      fleet: vs.length, powered: powered.length, active: vs.filter(v => v.status === 'active').length,
      maint: vs.filter(v => v.status === 'maintenance').length, moving,
      drivers: this.db.col('drivers').filter(d => d.status === 'active').length,
      orders: orders.length, openOrders: orders.filter(o => o.status === 'booked').length,
      delivered: del.length, ontimePct: del.length ? Math.round(ontime.length / del.length * 1000) / 10 : 100,
      utilPct: powered.length ? Math.round(moving / powered.length * 1000) / 10 : 0,
      revenue: rev, cost, margin: r2(rev - cost), marginPct: rev ? Math.round((rev - cost) / rev * 1000) / 10 : 0,
    };
  }
  fuelStats() {
    const byCat = {}; let liters = 0, cost = 0;
    for (const f of this.db.col('fuel')) { const v = this.veh(f.vehicle); if (!v) continue; liters += f.liters; cost += f.cost; const o = byCat[v.cat] || (byCat[v.cat] = { l: 0 }); o.l += f.liters; }
    return { liters: r2(liters), cost: r2(cost), co2: r2(liters * CO2_PER_L / 1000), byCat };
  }
}

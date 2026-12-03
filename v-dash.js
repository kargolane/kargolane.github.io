// Kargolane TMS — dashboard & live tracking map
import { h, kpi, card, badge, dataTable, barChart, lineChart, donut, compact, fmtN, pal, link, today, addDays } from './core.js';
import { db, ops, cname, catL, M, N, D, DT, vreg, dname2, banner, VS, OS, TS, cust } from './ctx.js';
import { CITIES, DEPOTS, CATS } from './data.js';

export function dashboard(app) {
  app.title('Dashboard');
  const k = ops.kpis(); const fuel = ops.fuelStats(); const alerts = ops.alerts();
  const byCat = ['van', 'rigid', 'artic', 'trailer'].map((c, i) => ({ label: catL(c), value: db.col('vehicles').filter(v => v.cat === c && v.status !== 'retired').length, color: pal(i) }));
  const stOrder = ['booked', 'planned', 'in transit', 'delivered', 'cancelled'];
  const oByStatus = stOrder.map((s, i) => ({ label: s, value: db.col('orders').filter(o => o.status === s).length, color: ['#3b82f6', '#94a3b8', '#f59e0b', '#22c55e', '#ef4444'][i] }));
  // margin by lane (top 8)
  const lane = {};
  for (const o of db.col('orders').filter(o => o.status === 'delivered')) {
    const c = ops.orderCost(o); const key = cname(o.from) + ' to ' + cname(o.to);
    const L = lane[key] = lane[key] || { rev: 0, cost: 0 }; L.rev += o.price || 0; L.cost += c ? c.cost : 0;
  }
  const lanes = Object.entries(lane).map(([label, v]) => ({ label, value: Math.round(v.rev - v.cost) })).sort((a, b) => b.value - a.value).slice(0, 8);
  // deliveries per week (12 weeks)
  const wk = {};
  for (const t of db.col('trips').filter(t => t.status === 'closed')) { const d = new Date(t.date + 'T00:00:00Z'); const w = addDays(t.date, -((d.getUTCDay() + 6) % 7)); wk[w] = (wk[w] || 0) + t.orders.length; }
  const weeks = Object.keys(wk).sort().slice(-12);
  const recent = db.col('trips').slice(-8).reverse();
  const fuelBars = Object.entries(fuel.byCat).map(([c, v], i) => ({ label: catL(c), value: Math.round(v.l), color: pal(i) }));

  return h('div', null,
    banner(),
    h('div', { class: 'kpis' },
      kpi('Fleet vehicles', N(k.fleet), k.powered + ' powered · ' + (k.fleet - k.powered) + ' trailers'),
      kpi('Moving now', N(k.moving), 'trips in transit', k.moving ? 'good' : ''),
      kpi('Open orders', N(k.openOrders), 'booked, awaiting planning', k.openOrders > 30 ? 'bad' : ''),
      kpi('On-time delivery', k.ontimePct + '%', k.delivered + ' delivered orders', k.ontimePct >= 92 ? 'good' : 'bad'),
      kpi('Fleet utilisation', k.utilPct + '%', 'share of powered fleet moving'),
      kpi('Revenue', M(k.revenue), 'delivered orders, 120 days'),
      kpi('Margin', M(k.margin), k.marginPct + '% of revenue', k.marginPct >= 15 ? 'good' : ''),
      kpi('Fuel CO2e', fmtN(fuel.co2, 0) + ' t', N(fuel.liters) + ' L logged'),
    ),
    h('div', { class: 'g2' },
      card('Fleet by category', donut(byCat)),
      card('Orders by status', donut(oByStatus)),
      card('Margin by lane (top 8, EUR)', barChart(lanes, { horizontal: true, fmt: v => compact(v) })),
      card('Delivered orders per week', lineChart(weeks.map(w => ({ label: D(w), values: [wk[w]] })), { series: ['Orders'] })),
    ),
    h('div', { class: 'g2', style: 'margin-top:16px' },
      card('Latest trips', dataTable({
        dense: true, search: false, pageSize: 8, rows: () => recent,
        cols: [
          { label: 'Trip', f: r => link('/trips/' + r.id, r.no), v: r => r.no },
          { label: 'Lane', f: r => cname(r.from) + ' to ' + cname(r.to), v: r => cname(r.from) + '-' + cname(r.to) },
          { label: 'Vehicle', v: r => vreg(r.vehicle) },
          { label: 'Date', f: r => D(r.date), v: r => r.date },
          { label: 'Status', f: r => badge(r.status), v: r => r.status },
        ],
      })),
      card('Compliance alerts (' + alerts.length + ')', alerts.length
        ? h('ul', { class: 'attn' }, alerts.slice(0, 8).map(a => h('li', null, badge(a.sev === 'high' ? 'high' : 'medium', a.sev === 'high' ? 'r' : 'y'), ' ', h('b', null, a.kind), ' — ' + a.what)), alerts.length > 8 ? h('li', null, link('/compliance', 'View all ' + alerts.length + ' alerts')) : '')
        : h('p', { class: 'muted' }, 'No open alerts.')),
    ),
  );
}

// ---------- live tracking (simulated telemetry + optional real GPS test vehicle) ----------
let mapInst = null, mapTimer = null, feedTimer = null, gpsWatch = null, gpsLayer = null;
function stopGps() { if (gpsWatch != null) { navigator.geolocation.clearWatch(gpsWatch); gpsWatch = null; } gpsLayer = null; }
export function tracking(app) {
  app.title('Live tracking');
  const wrap = h('div', null, banner());
  const stats = h('div', { class: 'kpis' });
  const feedUl = h('ul', { class: 'attn', style: 'max-height:200px;overflow:auto;margin-top:6px' });
  const filter = { cat: '', state: '' };
  const mapBox = h('div', { id: 'map' });
  const legend = h('div', { class: 'muted', style: 'margin-top:8px;font-size:.82rem' },
    h('span', { style: 'color:#f59e0b' }, '●'), ' moving · ', h('span', { style: 'color:#22c55e' }, '●'), ' parked at depot · ', h('span', { style: 'color:#ef4444' }, '●'), ' in maintenance',
    ' · tiles © OpenStreetMap contributors · positions are simulated demonstration telemetry, refreshed every 20 seconds');
  const sel = (k, blank, pairs) => h('select', {
    class: 'inp', style: 'max-width:190px', onchange: e => { filter[k] = e.target.value; draw(); }
  }, h('option', { value: '' }, blank), ...pairs.map(([v, l]) => h('option', { value: v }, l)));

  function draw() {
    if (!mapInst) return;
    const rows = ops.fleetPositions().filter(r => (!filter.cat || r.v.cat === filter.cat) && (!filter.state || r.pos.state === filter.state));
    if (mapInst._layer) mapInst.removeLayer(mapInst._layer);
    const grp = L.layerGroup();
    let moving = 0;
    for (const r of rows) {
      const col = r.pos.state === 'moving' ? '#f59e0b' : r.pos.state === 'maintenance' ? '#ef4444' : '#22c55e';
      if (r.pos.state === 'moving') moving++;
      const mk = L.circleMarker([r.pos.lat, r.pos.lon], { radius: 5, color: col, weight: 1.5, fillColor: col, fillOpacity: .75 });
      const t = r.pos.trip;
      const drvRec = db.col('drivers').find(d => d.vehicle === r.v.id);
      mk.bindPopup('<b>' + r.v.reg + '</b> · ' + catL(r.v.cat) + '<br>' + r.v.make + ' ' + r.v.model + ' (' + r.v.year + ')<br>Driver: ' + (drvRec ? drvRec.name : 'unassigned') +
        (t ? '<br>Trip ' + t.no + ': ' + cname(t.from) + ' to ' + cname(t.to) + '<br>Progress: ' + r.pos.progress + '% · ~' + r.pos.speed + ' km/h' : '<br>Status: ' + r.pos.state));
      grp.addLayer(mk);
      if (t) { const a = t.from, b = t.to; grp.addLayer(L.polyline([[CITIES.find(c => c.id === a).lat, CITIES.find(c => c.id === a).lon], [CITIES.find(c => c.id === b).lat, CITIES.find(c => c.id === b).lon]], { color: '#f59e0b', weight: 1, opacity: .35 })); }
    }
    grp.addTo(mapInst); mapInst._layer = grp;
    stats.innerHTML = '';
    stats.append(
      kpi('Vehicles shown', fmtN(rows.length), 'of ' + fmtN(db.col('vehicles').filter(v => v.cat !== 'trailer' && v.status !== 'retired').length) + ' powered units'),
      kpi('Moving', fmtN(moving), 'on an active trip', 'good'),
      kpi('Parked', fmtN(rows.length - moving - rows.filter(r => r.pos.state === 'maintenance').length), 'at depots'),
      kpi('In maintenance', fmtN(rows.filter(r => r.pos.state === 'maintenance').length), 'workshop'));
  }

  setTimeout(() => {
    if (mapInst) { mapInst.remove(); mapInst = null; }
    clearInterval(mapTimer);
    mapInst = L.map(mapBox, { attributionControl: true }).setView([42.6, 12.5], 6);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 12, attribution: '&copy; OpenStreetMap contributors' }).addTo(mapInst);
    draw();
    mapTimer = setInterval(() => { if (!location.hash.startsWith('#/tracking')) { clearInterval(mapTimer); clearInterval(feedTimer); stopGps(); return; } draw(); }, 20000);
    feedTimer = setInterval(feedTick, 5000); feedTick();
  }, 30);

  wrap.append(
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'Live tracking'), h('p', { class: 'muted' }, 'Simulated GPS telemetry across the fleet (demonstration)')),
      h('div', { class: 'acts' },
        sel('cat', 'All categories', Object.keys(CATS).filter(k => k !== 'trailer').map(k => [k, catL(k)])),
        sel('state', 'All states', [['moving', 'Moving'], ['parked', 'Parked'], ['maintenance', 'In maintenance']]))),
    stats, mapBox, legend,
    h('div', { class: 'g2', style: 'margin-top:14px' }, gpsCard(), feedCard()));

  // ---- optional real GPS: this device becomes one clearly marked TEST VEHICLE ----
  function gpsCard() {
    const readout = h('div', { class: 'muted', style: 'font-size:.85rem;margin-top:10px' }, 'Off. Your position never leaves this browser.');
    const btn = h('button', { class: 'btn primary', onclick: toggle }, 'Enable my real GPS as test vehicle');
    function toggle() {
      if (gpsWatch != null) {
        stopGps(); btn.textContent = 'Enable my real GPS as test vehicle';
        readout.textContent = 'Off. Your position never leaves this browser.';
        draw(); return;
      }
      if (!('geolocation' in navigator)) { readout.textContent = 'This browser does not support geolocation.'; return; }
      btn.textContent = 'Locating…';
      let firstFix = true;
      gpsWatch = navigator.geolocation.watchPosition(p => {
        const { latitude: lat, longitude: lon, accuracy, speed } = p.coords;
        btn.textContent = 'Disable real GPS test vehicle';
        readout.innerHTML = '';
        readout.append(h('b', null, 'TEST VEHICLE (your real position)'), ' · lat ' + lat.toFixed(5) + ', lon ' + lon.toFixed(5) + ' · ±' + Math.round(accuracy || 0) + ' m' + (speed != null && !isNaN(speed) ? ' · ' + Math.round(speed * 3.6) + ' km/h' : '') + ' · updated ' + new Date().toLocaleTimeString());
        if (mapInst) {
          if (gpsLayer) mapInst.removeLayer(gpsLayer);
          gpsLayer = L.layerGroup([
            L.circle([lat, lon], { radius: accuracy || 60, color: '#2563eb', weight: 1.5, opacity: .45, fillOpacity: .08 }),
            L.circleMarker([lat, lon], { radius: 9, color: '#1d4ed8', weight: 3, fillColor: '#3b82f6', fillOpacity: 1 })
              .bindPopup('<b>TEST VEHICLE — real GPS</b><br>This is the actual position of the device running this browser (not simulated).<br>Accuracy ±' + Math.round(accuracy || 0) + ' m · updated ' + new Date().toLocaleTimeString()),
          ]).addTo(mapInst);
          if (firstFix) { mapInst.setView([lat, lon], 9); firstFix = false; }
        }
      }, e => {
        stopGps(); btn.textContent = 'Enable my real GPS as test vehicle';
        readout.textContent = 'GPS unavailable: ' + e.message + ' Allow location access for this site and try again.';
      }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 25000 });
    }
    return card('Real GPS test vehicle (optional)',
      h('p', { class: 'muted' }, 'Makes this device one clearly marked TEST VEHICLE on the map, using the browser\'s real geolocation. The rest of the fleet stays simulated and labelled. Nothing is uploaded or stored: the position is only read locally in this browser.'),
      btn, readout);
  }

  // ---- simulated live telematics feed ----
  function feedTick() {
    if (!location.hash.startsWith('#/tracking')) return;
    const moving = ops.fleetPositions().filter(r => r.pos.state === 'moving').slice(0, 4);
    if (!moving.length) return;
    const evts = ['position ping', 'position ping', 'speed update', 'position ping', 'geofence: depot exit', 'position ping', 'idle flag cleared'];
    const t = new Date().toLocaleTimeString();
    moving.forEach((m, i) => feedUl.prepend(h('li', null, h('b', null, t), ' · ' + m.v.reg + ' · ' + evts[(m.v.id + i) % evts.length] + ' · ' + m.pos.lat.toFixed(3) + ', ' + m.pos.lon.toFixed(3) + ' · ~' + m.pos.speed + ' km/h · trip ' + m.pos.trip.no + ' (' + m.pos.progress + '%)')));
    while (feedUl.children.length > 28) feedUl.lastChild.remove();
  }
  function feedCard() {
    return card('Live telematics feed (simulated)',
      h('p', { class: 'muted' }, 'A live-style stream of device pings from the fleet, refreshed every 5 seconds. This feed is simulated demonstration data, not real GPS devices.'),
      feedUl);
  }
  return wrap;
}

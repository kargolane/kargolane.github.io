// Kargolane TMS — orders, trips, dispatch, proof of delivery
import { h, card, badge, dataTable, link, openForm, modal, toast, printDoc, fmtN, today, addDays } from './core.js';
import { db, ops, cname, dname, catL, M, D, DT, veh, drv, vreg, cust, guard, err, OS, TS } from './ctx.js';
import { CITIES, CATS } from './data.js';

const cityOpts = () => CITIES.map(c => ({ v: c.id, l: c.name }));
const catOpts = () => ['van', 'rigid', 'artic'].map(k => ({ v: k, l: catL(k) }));

// ---------- orders ----------
export function orders(app) {
  app.title('Transport orders');
  const f = { status: '', customer: '', lane: '' };
  const mk = () => openForm('New transport order', [
    { k: 'customer', label: 'Customer', type: 'select', req: true, noblank: true, options: db.col('customers').map(c => ({ v: c.id, l: c.name })) },
    { k: 'from', label: 'Origin', type: 'select', req: true, options: cityOpts(), noblank: true, def: 1 },
    { k: 'to', label: 'Destination', type: 'select', req: true, options: cityOpts(), noblank: true, def: 6 },
    { k: 'cat', label: 'Vehicle category', type: 'select', req: true, options: catOpts(), noblank: true, def: 'artic' },
    { k: 'cargo', label: 'Cargo', type: 'text', req: true, ph: 'e.g. Olive oil pallets' },
    { k: 'weight', label: 'Weight (kg)', type: 'number', req: true, min: 1 },
    { k: 'pallets', label: 'Pallets', type: 'number', min: 0, def: 1 },
    { k: 'm3', label: 'Volume (m3)', type: 'number', min: 0 },
    { k: 'bookDate', label: 'Booking date', type: 'date', req: true, def: today() },
    { k: 'eta', label: 'Promised delivery', type: 'date', req: true, def: addDays(today(), 2) },
    { k: 'price', label: 'Quoted price (EUR, blank = tariff)', type: 'number', min: 0 },
    { k: 'quote', label: 'Tariff estimate', type: 'display' },
  ], {}, guard(async v => {
    ops.saveOrder({ ...v, customer: +v.customer, from: +v.from, to: +v.to, weight: +v.weight, pallets: +v.pallets, m3: +v.m3, price: v.price === '' ? null : +v.price });
    toast('Order booked');
  }), { derive: s => s.from && s.to && +s.from !== +s.to ? { quote: M(ops.laneRate(+s.from, +s.to, s.cat || 'artic').price) + ' (' + ops.laneRate(+s.from, +s.to, s.cat || 'artic').source + ', ' + ops.laneRate(+s.from, +s.to, s.cat || 'artic').km + ' km)' } : { quote: '' } });

  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'Transport orders'), h('p', { class: 'muted' }, 'Book, plan, track and deliver customer shipments')),
      h('button', { class: 'btn primary', onclick: mk }, '+ New order')),
    dataTable({
      csv: 'orders', search: true, pageSize: 25,
      filters: [
        { label: 'Status', options: ['booked', 'planned', 'in transit', 'delivered', 'cancelled'], fn: (r, v) => !v || r.status === v },
        { label: 'Category', options: ['van', 'rigid', 'artic'].map(k => ({ v: k, l: catL(k) })), fn: (r, v) => !v || r.cat === v },
      ],
      rows: () => db.col('orders').slice().reverse(),
      onRow: r => app.go('/orders/' + r.id),
      cols: [
        { label: 'Order', f: r => link('/orders/' + r.id, r.no), v: r => r.no },
        { label: 'Customer', v: r => cust(r.customer)?.name, f: r => cust(r.customer)?.name },
        { label: 'Lane', f: r => cname(r.from) + ' to ' + cname(r.to), v: r => cname(r.from) + '-' + cname(r.to) },
        { label: 'Cargo', v: r => r.cargo },
        { label: 'kg', r: true, k: 'weight', f: r => fmtN(r.weight) },
        { label: 'Price', r: true, k: 'price', f: r => M(r.price) },
        { label: 'ETA', f: r => D(r.eta), v: r => r.eta },
        { label: 'Status', f: r => badge(r.status), v: r => r.status },
      ],
    }));
}

export function orderDetail(app, id) {
  const o = db.get('orders', +id); if (!o) return h('div', null, 'Order not found');
  app.title(o.no);
  const t = o.trip ? db.get('trips', o.trip) : null;
  const c = ops.orderCost(o);
  const pod = o.pod ? db.get('pods', o.pod) : null;
  const acts = [];
  if (o.status === 'booked') {
    acts.push(h('button', { class: 'btn', onclick: () => { app.go('/dispatch?order=' + o.id); } }, 'Plan on a trip'));
    acts.push(h('button', { class: 'btn danger', onclick: guard(async () => { ops.cancelOrder(o.id); toast('Cancelled'); }) }, 'Cancel order'));
  }
  acts.push(h('button', { class: 'btn', onclick: () => printDoc(doc(), 'Delivery note ' + o.no) }, 'Print delivery note'));
  const dl = (pairs) => h('dl', { class: 'dl' }, ...pairs.flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
  function doc() {
    return h('div', { class: 'doc' },
      h('h2', null, 'Delivery note (DDT)'), h('p', { class: 'muted' }, o.no + ' · Kargolane TMS · fictional sample document'),
      h('div', { class: 'two' }, h('div', null, h('b', null, 'Consignee'), h('br'), cust(o.customer)?.name || '', h('br'), cname(o.to)), h('div', null, h('b', null, 'From'), h('br'), 'Kargolane depot, ' + cname(o.from))),
      h('table', null, h('tr', null, h('th', null, 'Cargo'), h('th', { class: 'r' }, 'kg'), h('th', { class: 'r' }, 'Pallets'), h('th', { class: 'r' }, 'm3')),
        h('tr', null, h('td', null, o.cargo), h('td', { class: 'r' }, fmtN(o.weight)), h('td', { class: 'r' }, o.pallets), h('td', { class: 'r' }, o.m3))),
      h('p', null, 'Booked: ' + D(o.bookDate) + ' · Promised: ' + D(o.eta) + (o.deliveredOn ? ' · Delivered: ' + D(o.deliveredOn) : '')),
      pod ? h('p', null, h('b', null, 'Received by: '), pod.receiver + ' on ' + DT(pod.ts)) : h('p', null, 'Received by: ______________________  Date: ____________'));
  }
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, o.no, ' ', badge(o.status)), h('p', { class: 'muted' }, cust(o.customer)?.name + ' · ' + o.cargo)), h('div', { class: 'acts' }, acts)),
    h('div', { class: 'g2' },
      card('Shipment', dl([['Lane', cname(o.from) + ' to ' + cname(o.to) + ' (' + o.km + ' km)'], ['Category', catL(o.cat)], ['Weight', fmtN(o.weight) + ' kg'], ['Pallets', o.pallets], ['Volume', o.m3 + ' m3'], ['Booked', D(o.bookDate)], ['Promised', D(o.eta)], o.deliveredOn ? ['Delivered', D(o.deliveredOn) + (o.deliveredOn <= o.eta ? ' (on time)' : ' (late)')] : ['Delivered', '—'], ['Trip', t ? link('/trips/' + t.id, t.no) : 'not planned']])),
      card('Commercials', dl([['Quoted price', M(o.price)], ['Estimated cost', c ? M(c.cost) : '—'], ['Margin', c ? M(c.margin) + ' (' + c.share + '% of trip)' : '—'], ['Customer terms', (cust(o.customer)?.terms || 30) + ' days']]),
        pod ? h('p', { style: 'margin-top:10px' }, h('b', null, 'Proof of delivery: '), pod.receiver + ' · ' + DT(pod.ts)) : ''),
    ));
}

// ---------- trips & dispatch ----------
export function trips(app) {
  app.title('Trips & dispatch');
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'Trips & dispatch'), h('p', { class: 'muted' }, 'Plan vehicles and drivers onto lanes, run and close trips')),
      h('button', { class: 'btn primary', onclick: () => app.go('/dispatch') }, '+ Plan a trip')),
    dataTable({
      csv: 'trips', search: true, pageSize: 25,
      filters: [{ label: 'Status', options: ['planned', 'in transit', 'arrived', 'closed', 'cancelled'], fn: (r, v) => !v || r.status === v }],
      rows: () => db.col('trips').slice().reverse(),
      onRow: r => app.go('/trips/' + r.id),
      cols: [
        { label: 'Trip', f: r => link('/trips/' + r.id, r.no), v: r => r.no },
        { label: 'Lane', f: r => cname(r.from) + ' to ' + cname(r.to), v: r => cname(r.from) + '-' + cname(r.to) },
        { label: 'Vehicle', v: r => vreg(r.vehicle) },
        { label: 'Driver', v: r => drv(r.driver)?.name },
        { label: 'Orders', r: true, v: r => r.orders.length },
        { label: 'km', r: true, k: 'km', f: r => fmtN(r.km) },
        { label: 'Date', f: r => D(r.date), v: r => r.date },
        { label: 'Status', f: r => badge(r.status), v: r => r.status },
      ],
    }));
}

export function dispatch(app) {
  app.title('Plan a trip');
  const st = { from: 1, to: 6, date: today(), departH: '06:00', vehicle: '', driver: '', orders: new Set() };
  const wrap = h('div', null);
  function draw() {
    wrap.innerHTML = '';
    const laneOrders = db.col('orders').filter(o => o.status === 'booked' && o.from === +st.from && o.to === +st.to);
    const vehs = db.col('vehicles').filter(v => v.status === 'active' && v.cat !== 'trailer');
    const drvs = db.col('drivers').filter(d => d.status === 'active');
    const selW = laneOrders.filter(o => st.orders.has(o.id)).reduce((a, o) => a + o.weight, 0);
    const v = st.vehicle ? veh(+st.vehicle) : null;
    const km = st.from !== st.to ? ops.km(+st.from, +st.to) : 0;
    wrap.append(
      h('div', { class: 'page-h' }, h('div', null, h('h2', null, 'Plan a trip'), h('p', { class: 'muted' }, 'Pick a lane, assign vehicle and driver, load booked orders'))),
      h('div', { class: 'g2' },
        card('Lane & schedule', h('div', { class: 'form' }, h('div', { class: 'grid' },
          fld('From', h('select', { class: 'inp', onchange: e => { st.from = +e.target.value; st.orders.clear(); draw(); } }, cityOpts().map(o => h('option', { value: o.v, selected: +st.from === +o.v }, o.l)))),
          fld('To', h('select', { class: 'inp', onchange: e => { st.to = +e.target.value; st.orders.clear(); draw(); } }, cityOpts().map(o => h('option', { value: o.v, selected: +st.to === +o.v }, o.l)))),
          fld('Date', h('input', { class: 'inp', type: 'date', value: st.date, onchange: e => st.date = e.target.value })),
          fld('Departure', h('input', { class: 'inp', type: 'time', value: st.departH, onchange: e => st.departH = e.target.value })),
        )), km ? h('p', { class: 'muted' }, 'Distance ' + fmtN(km) + ' km · est. ' + (v ? Math.round(km / CATS[v.cat].kmh * 10) / 10 + 1.2 : '—') + ' h incl. handling') : h('p', { class: 'muted' }, 'Choose two different cities.')),
        card('Vehicle & driver', h('div', { class: 'form' }, h('div', { class: 'grid' },
          fld('Vehicle (' + vehs.length + ' active)', h('select', { class: 'inp', onchange: e => { st.vehicle = e.target.value; draw(); } }, h('option', { value: '' }, 'Choose…'), vehs.map(x => h('option', { value: x.id, selected: +st.vehicle === x.id }, x.reg + ' · ' + catL(x.cat) + ' · ' + fmtN(CATS[x.cat].capKg) + ' kg')))),
          fld('Driver', h('select', { class: 'inp', onchange: e => st.driver = e.target.value }, h('option', { value: '' }, 'Choose…'), drvs.map(x => h('option', { value: x.id, selected: +st.driver === x.id }, x.name + ' · licence ' + x.licCat)))),
          v ? fld('Load vs capacity', h('span', { class: 'disp' }, fmtN(selW) + ' / ' + fmtN(CATS[v.cat].capKg) + ' kg', selW > CATS[v.cat].capKg ? h('b', { style: 'color:var(--bad)' }, ' — overloaded') : '')) : '',
        )))),
      card('Booked orders on this lane (' + laneOrders.length + ')', laneOrders.length
        ? h('div', null, laneOrders.slice(0, 40).map(o => h('label', { style: 'display:flex;gap:8px;align-items:center;padding:5px 0;border-bottom:1px solid var(--line)' },
            h('input', { type: 'checkbox', checked: st.orders.has(o.id), onchange: e => { e.target.checked ? st.orders.add(o.id) : st.orders.delete(o.id); draw(); } }),
            h('span', null, h('b', null, o.no), ' · ' + (cust(o.customer)?.name || '') + ' · ' + o.cargo + ' · ' + fmtN(o.weight) + ' kg · ETA ' + D(o.eta)))) ,
          laneOrders.length > 40 ? h('p', { class: 'muted' }, 'Showing first 40') : '')
        : h('p', { class: 'muted' }, 'No booked orders waiting on this lane. Book one from the Orders page.')),
      h('div', { style: 'margin-top:14px;display:flex;gap:8px' },
        h('button', { class: 'btn primary lg', onclick: guard(async () => {
          const t = ops.planTrip({ vehicle: +st.vehicle, driver: +st.driver, orders: [...st.orders], date: st.date, departH: st.departH });
          if (t) { toast('Trip ' + t.no + ' planned'); app.go('/trips/' + t.id); }
        }) }, 'Plan trip'),
        h('button', { class: 'btn', onclick: () => app.go('/trips') }, 'Back')),
    );
  }
  const fld = (label, inp) => h('div', { class: 'fld' }, h('span', { class: 'lbl' }, label), inp);
  draw();
  return wrap;
}

export function tripDetail(app, id) {
  const t = db.get('trips', +id); if (!t) return h('div', null, 'Trip not found');
  app.title(t.no);
  const v = veh(t.vehicle), d = drv(t.driver);
  const pod = db.col('pods').find(p => p.trip === t.id);
  const act = (a, label, kind) => h('button', { class: 'btn ' + (kind || ''), onclick: guard(async () => { ops.tripAction(t.id, a); toast(label + ' recorded'); }) }, label);
  const acts = [];
  if (t.status === 'planned') { acts.push(act('depart', 'Depart', 'primary'), act('cancel', 'Cancel trip', 'danger')); }
  if (t.status === 'in transit') acts.push(act('arrive', 'Arrive at destination', 'primary'));
  if (t.status === 'arrived' && !pod) acts.push(h('button', { class: 'btn primary', onclick: () => podCapture(app, t) }, 'Capture proof of delivery'));
  if (t.status === 'arrived') acts.push(act('close', 'Close trip & deliver orders', 'primary'));
  acts.push(h('button', { class: 'btn', onclick: () => printDoc(manifest(), 'Manifest ' + t.no) }, 'Print manifest'));
  const dl = pairs => h('dl', { class: 'dl' }, ...pairs.flatMap(([k, x]) => [h('dt', null, k), h('dd', null, x)]));
  function manifest() {
    return h('div', { class: 'doc' }, h('h2', null, 'Trip manifest'), h('p', { class: 'muted' }, t.no + ' · Kargolane TMS · fictional sample document'),
      h('p', null, h('b', null, cname(t.from) + ' to ' + cname(t.to)), ' · ' + D(t.date) + ' ' + t.departH + ' · ' + fmtN(t.km) + ' km', h('br'), (v ? v.reg + ' · ' + v.make + ' ' + v.model : '') + ' · Driver: ' + (d?.name || '')),
      h('table', null, h('tr', null, h('th', null, 'Order'), h('th', null, 'Customer'), h('th', null, 'Cargo'), h('th', { class: 'r' }, 'kg')),
        t.orders.map(oid => { const o = db.get('orders', oid); return h('tr', null, h('td', null, o.no), h('td', null, cust(o.customer)?.name || ''), h('td', null, o.cargo), h('td', { class: 'r' }, fmtN(o.weight))); })),
      pod ? h('p', null, h('b', null, 'POD: '), pod.receiver + ' · ' + DT(pod.ts)) : '');
  }
  return h('div', null,
    h('div', { class: 'page-h' }, h('div', null, h('h2', null, t.no, ' ', badge(t.status)), h('p', { class: 'muted' }, cname(t.from) + ' to ' + cname(t.to) + ' · ' + D(t.date))), h('div', { class: 'acts' }, acts)),
    h('div', { class: 'g2' },
      card('Assignment', dl([['Vehicle', v ? v.reg + ' · ' + catL(v.cat) + ' · ' + v.make + ' ' + v.model : '—'], ['Driver', d ? d.name + ' · licence ' + d.licCat : '—'], ['Distance', fmtN(t.km) + ' km'], ['Planned duration', t.hours + ' h'], ['Departed', t.departAt ? DT(t.departAt) : '—'], ['Arrived', t.arriveAt ? DT(t.arriveAt) : '—']])),
      card('Trip cost', dl([['Fuel', M(t.cost?.fuel)], ['Tolls', M(t.cost?.toll)], ['Driver', M(t.cost?.driver)], ['Total', h('b', null, M(t.cost?.total))], ['Revenue (orders)', M(t.orders.reduce((a, oid) => a + (db.get('orders', oid)?.price || 0), 0))]])),
    ),
    h('div', { class: 'g2', style: 'margin-top:16px' },
      card('Orders on this trip', dataTable({
        dense: true, search: false, pageSize: 10, rows: () => t.orders.map(oid => db.get('orders', oid)),
        onRow: r => app.go('/orders/' + r.id),
        cols: [{ label: 'Order', f: r => link('/orders/' + r.id, r.no), v: r => r.no }, { label: 'Customer', v: r => cust(r.customer)?.name }, { label: 'kg', r: true, f: r => fmtN(r.weight) }, { label: 'Status', f: r => badge(r.status), v: r => r.status }],
      })),
      card('Events', h('ul', { class: 'attn' }, t.events.map(e => h('li', null, h('b', null, DT(e.ts)), ' — ' + e.what))),
        pod ? h('p', null, h('b', null, 'Proof of delivery'), h('br'), pod.receiver + ' · ' + DT(pod.ts), pod.note ? h('br') : '', pod.note || '', h('br'), pod.sig && pod.sig.startsWith('data:') ? h('img', { src: pod.sig, style: 'max-width:220px;border:1px solid var(--line);border-radius:6px;margin-top:6px' }) : h('span', { class: 'muted' }, 'signature on file (sample)')) : ''),
    ));
}

function podCapture(app, t) {
  const cvs = h('canvas', { class: 'sigbox', width: 560, height: 160 });
  const g = cvs.getContext('2d'); g.lineWidth = 2.4; g.strokeStyle = '#1e293b'; let drawing = false, used = false;
  const pos = e => { const r = cvs.getBoundingClientRect(); const p = e.touches ? e.touches[0] : e; return [ (p.clientX - r.left) * (cvs.width / r.width), (p.clientY - r.top) * (cvs.height / r.height) ]; };
  const start = e => { drawing = true; used = true; const [x, y] = pos(e); g.beginPath(); g.moveTo(x, y); e.preventDefault(); };
  const move = e => { if (!drawing) return; const [x, y] = pos(e); g.lineTo(x, y); g.stroke(); e.preventDefault(); };
  const end = () => drawing = false;
  cvs.onmousedown = start; cvs.onmousemove = move; cvs.onmouseup = end; cvs.onmouseleave = end;
  cvs.ontouchstart = start; cvs.ontouchmove = move; cvs.ontouchend = end;
  const recv = h('input', { class: 'inp', placeholder: 'Receiver full name' });
  const note = h('input', { class: 'inp', placeholder: 'Delivery note (optional)' });
  const { close } = modal('Proof of delivery · ' + t.no, h('div', null,
    h('div', { class: 'form' }, h('div', { class: 'grid' }, h('div', { class: 'fld span4' }, h('span', { class: 'lbl' }, 'Receiver *'), recv), h('div', { class: 'fld span4' }, h('span', { class: 'lbl' }, 'Note'), note))),
    h('p', { class: 'muted', style: 'margin:10px 0 6px' }, 'Receiver signature (draw below) *'),
    cvs,
    h('div', { style: 'margin-top:12px;display:flex;gap:8px' },
      h('button', { class: 'btn primary', onclick: guard(async () => {
        const pod = ops.savePod(t.id, { receiver: recv.value.trim(), note: note.value.trim(), sig: used ? cvs.toDataURL('image/png') : '' });
        if (pod) { toast('POD captured'); close(); }
      }) }, 'Save POD'),
      h('button', { class: 'btn', onclick: () => { g.clearRect(0, 0, cvs.width, cvs.height); used = false; } }, 'Clear signature'),
      h('button', { class: 'btn', onclick: () => close() }, 'Cancel')),
  ));
}

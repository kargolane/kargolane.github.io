// Kargolane TMS — fictional sample data generator (deterministic). All names, companies and events are invented.
import { rng, today, addDays, r2 } from './core.js';
import { CITIES, DEPOTS, CATS, MAKES, FUELS } from './data.js';

const FIRST = ['Marco', 'Luca', 'Andrea', 'Giovanni', 'Francesco', 'Alessandro', 'Stefano', 'Davide', 'Simone', 'Matteo', 'Giulia', 'Chiara', 'Francesca', 'Elena', 'Sara', 'Paolo', 'Roberto', 'Giuseppe', 'Antonio', 'Salvatore', 'Valentina', 'Alessia', 'Martina', 'Federico', 'Lorenzo', 'Tommaso', 'Riccardo', 'Gabriele', 'Nicola', 'Daniele', 'Carmine', 'Vincenzo', 'Rosario', 'Domenico', 'Silvia', 'Laura', 'Anna', 'Marta', 'Ilaria', 'Beatrice'];
const LAST = ['Rossi', 'Russo', 'Ferrari', 'Esposito', 'Bianchi', 'Romano', 'Colombo', 'Ricci', 'Marino', 'Greco', 'Bruno', 'Gallo', 'Conti', 'De Luca', 'Mancini', 'Costa', 'Giordano', 'Rizzo', 'Lombardi', 'Moretti', 'Barbieri', 'Fontana', 'Santoro', 'Mariani', 'Rinaldi', 'Caruso', 'Ferrara', 'Galli', 'Martini', 'Leone', 'Longo', 'Gentile', 'Martinelli', 'Vitale', 'Lombardo', 'Serra', 'Coppola', 'De Santis', 'Parisi', 'Villa'];
const CUST = ['Vesuvio Foods', 'Alpi Fresh', 'Tiber Retail Group', 'Dolomiti Beverages', 'Sicilia Sole', 'Lombardia Market', 'Adriatica Home', 'Etna Ceramiche', 'Lago Wines', 'Piemonte Tartufi', 'Toscana Oli', 'Veneto Vetro', 'Umbria Legno', 'Marche Calzature', 'Liguria Fiori', 'Puglia Frutta', 'Calabria Agrumi', 'Sardegna Pecorino', 'Emilia Parmigiana', 'Riviera Fiorita', 'Garda Ortofrutta', 'Salento Olivicola', 'Brianza Arredi', 'Valpadana Latticini', 'Iride Elettronica', 'Mediterraneo Carta', 'Appennino Funghi', 'Tirreno Ittica', 'Adige Meccanica', 'Etruria Vini', 'Ionio Conservato', 'Stelvio Sport', 'Mugello Motoricambi', 'Chianti Classico Co.', 'Versilia Marmi', 'Langhe Nocciole', 'Monferrato Vini', 'Ciociaria Casearia', 'Irpinia Castagne', 'Tavoliere Grano'];
const CARGO = ['Pasta & dry goods', 'Bottled water', 'Pharma parcels (ambient)', 'Ceramic tiles', 'Olive oil pallets', 'Auto parts', 'Fashion garments', 'Consumer electronics', 'Coffee beans', 'Wine cases', 'UHT dairy', 'Flat-pack furniture', 'Paper reels', 'Detergents', 'Canned tomatoes', 'Fresh produce', 'Cheese wheels', 'Ceramic sanitaryware', 'Bicycle kits', 'Pet food'];
const CARR = ['TransAlp Logistica', 'SudCargo', 'ViaEmilia Trasporti', 'Tirrenia Haul', 'Padana Express', 'Appia Trasporti', 'Aurelia Cargo', 'Flaminia Logistica', 'Casilina Freight', 'Salaria Movers', 'Nomentana Lines', 'Tiburtina Cargo', 'Ostiense Transport', 'Cassia Haulage', 'Pontina Freight', 'Domitiana Cargo', 'Adriatica Lines', 'Jonica Trasporti', 'Etna Express', 'Elba Freight'];

export function seed() {
  const R = rng(2026120301);
  const pick = a => a[Math.floor(R() * a.length)];
  const between = (a, b) => a + R() * (b - a);
  const int = (a, b) => Math.floor(between(a, b + 1));
  const t0 = today();
  const data = { vehicles: [], drivers: [], customers: [], carriers: [], rates: [], orders: [], trips: [], maints: [], fuel: [], pods: [], audit: [] };
  const seq = { ordno: 0, tripno: 0, wono: 0 };
  const cityById = id => CITIES.find(c => c.id === id);

  // customers & carriers
  CUST.forEach((n, i) => data.customers.push({ id: i + 1, name: n, city: pick(CITIES).id, email: 'orders' + (i + 1) + '@example.invalid', terms: int(15, 60) }));
  CARR.forEach((n, i) => data.carriers.push({ id: i + 1, name: n, base: pick(DEPOTS).id, trucks: int(4, 40), rating: int(30, 50) / 10, lanes: int(2, 8), phone: '+39 02 ' + int(1000000, 9999999) }));

  // vehicles: 250 vans, 300 rigids, 350 artics, 100 trailers = 1000
  let vid = 0;
  const mix = [...Array(250).fill('van'), ...Array(300).fill('rigid'), ...Array(350).fill('artic'), ...Array(100).fill('trailer')];
  for (const cat of mix) {
    vid++;
    const [mk, md] = pick(MAKES[cat]);
    const st = R() < .035 ? 'maintenance' : R() < .04 ? 'standby' : 'active';
    const odo = cat === 'trailer' ? 0 : int(20000, 620000);
    const insp = addDays(t0, int(-40, 380)); // a few overdue / expiring on purpose (drives compliance alerts)
    data.vehicles.push({
      id: vid, reg: 'KL-' + String(vid).padStart(4, '0'), cat, make: mk, model: md,
      year: int(2016, 2026), fuel: cat === 'van' && R() < .1 ? 'Electric' : cat === 'artic' && R() < .06 ? 'LNG' : 'Diesel',
      status: st, homeDepot: pick(DEPOTS).id, lastDepot: null, odo, svcEvery: cat === 'van' ? 30000 : 45000,
      svcOdo: odo + int(-2500, 20000), svcDate: addDays(t0, int(10, 200)), inspExp: insp, insExp: addDays(t0, int(20, 365)),
    });
  }
  for (const v of data.vehicles) v.lastDepot = v.homeDepot;

  // drivers: one per powered vehicle + 40 floaters
  let did = 0;
  const powered = data.vehicles.filter(v => v.cat !== 'trailer');
  const mkDriver = (vehId, cat) => {
    did++;
    const lic = cat === 'van' ? 'B' : cat === 'rigid' ? 'C' : 'CE';
    return {
      id: did, name: pick(FIRST) + ' ' + pick(LAST), phone: '+39 3' + int(10, 99) + ' ' + int(1000000, 9999999),
      licCat: lic, licExp: addDays(t0, int(-25, 720)), status: R() < .04 ? 'leave' : 'active',
      vehicle: vehId, homeDepot: vehId ? data.vehicles[vehId - 1].homeDepot : pick(DEPOTS).id, hired: addDays(t0, -int(60, 4000)),
    };
  };
  for (const v of powered) data.drivers.push(mkDriver(v.id, v.cat));
  for (let i = 0; i < 40; i++) data.drivers.push(mkDriver(null, pick(['B', 'C', 'CE'])));

  // rate cards per depot lane and category
  for (const a of DEPOTS) for (const b of DEPOTS) if (a.id < b.id) {
    for (const cat of ['van', 'rigid', 'artic']) {
      const base = { van: 1.35, rigid: 1.85, artic: 2.30 }[cat];
      const perKm = r2(base * between(.88, 1.18));
      data.rates.push({ id: data.rates.length + 1, from: a.city, to: b.city, cat, perKm, min: cat === 'van' ? 60 : cat === 'rigid' ? 120 : 200 });
      data.rates.push({ id: data.rates.length + 1, from: b.city, to: a.city, cat, perKm, min: cat === 'van' ? 60 : cat === 'rigid' ? 120 : 200 });
    }
  }

  // helpers mirroring logic.js rating (kept local to stay dependency-free)
  const hav = (a, b) => { const Rr = 6371, dLa = (b.lat - a.lat) * Math.PI / 180, dLo = (b.lon - a.lon) * Math.PI / 180; const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLo / 2) ** 2; return 2 * Rr * Math.asin(Math.sqrt(x)); };
  const kmOf = (f, t) => Math.round(hav(cityById(f), cityById(t)) * 1.27);
  const priceOf = (f, t, cat) => { const km = kmOf(f, t); const card = data.rates.find(r => r.from === f && r.to === t && r.cat === cat); const base = { van: 1.35, rigid: 1.85, artic: 2.3 }[cat]; return { price: Math.max(card ? card.min : 90, r2(km * (card ? card.perKm : base))), km }; };

  const FUEL_PRICE = 1.78, DRIVER_RATE = 16;
  const costOf = (cat, km, hours) => { const c = CATS[cat]; const fuel = r2(km / 100 * c.l100 * FUEL_PRICE), toll = r2(km * c.tollKm), driver = r2(hours * DRIVER_RATE); return { fuel, toll, driver, total: r2(fuel + toll + driver) }; };

  // 120 days of trips & orders
  const vehByDepotCat = {};
  for (const v of powered) { const k = v.homeDepot + '|' + v.cat; (vehByDepotCat[k] = vehByDepotCat[k] || []).push(v); }
  const drvByVeh = Object.fromEntries(data.drivers.filter(d => d.vehicle).map(d => [d.vehicle, d]));
  const depCities = DEPOTS.map(d => d.city);

  let late = 0;
  for (let day = -120; day <= 0; day++) {
    const date = addDays(t0, day);
    const nTrips = day === 0 ? 150 : int(9, 15);
    for (let i = 0; i < nTrips; i++) {
      const from = pick(depCities); let to = pick(depCities); if (to === from) to = depCities[(depCities.indexOf(from) + 3) % depCities.length];
      const cat = pick(['van', 'van', 'rigid', 'rigid', 'artic', 'artic', 'artic']);
      const pool = vehByDepotCat[(DEPOTS.find(d => d.city === from)?.id || 1) + '|' + cat];
      const v = pool && pool.length ? pick(pool) : pick(powered.filter(x => x.cat === cat));
      const d = drvByVeh[v.id] || pick(data.drivers.filter(x => x.licCat === (cat === 'van' ? 'B' : cat === 'rigid' ? 'C' : 'CE')));
      const km = kmOf(from, to); const hours = r2(km / CATS[cat].kmh + 1.2);
      const depH = String(int(4, 9)).padStart(2, '0') + ':' + pick(['00', '15', '30', '45']);
      const nOrders = int(1, 3);
      const orderIds = [];
      for (let k = 0; k < nOrders; k++) {
        const pr = priceOf(from, to, cat);
        const etaOff = int(1, 3);
        const isLate = day <= -2 && R() < .07; if (isLate) late++;
        const deliveredOn = day <= -1 ? addDays(date, isLate ? etaOff + int(1, 2) : etaOff - int(0, 1)) : null;
        const o = {
          id: data.orders.length + 1, no: 'SH-' + String(++seq.ordno).padStart(6, '0'), customer: int(1, CUST.length),
          from, to, cargo: pick(CARGO), weight: Math.min(int(200, CATS[cat].capKg / nOrders), CATS[cat].capKg), pallets: int(1, 20),
          m3: int(2, Math.min(60, CATS[cat].capM3)), cat, status: day === 0 ? 'in transit' : 'delivered',
          bookDate: addDays(date, -int(1, 4)), etd: date, eta: addDays(date, etaOff), deliveredOn, trip: null,
          price: r2(pr.price / nOrders), km: pr.km, pod: null,
        };
        data.orders.push(o); orderIds.push(o.id);
      }
      const t = {
        id: data.trips.length + 1, no: 'TR-' + String(++seq.tripno).padStart(6, '0'), vehicle: v.id, driver: d.id, orders: orderIds,
        from, to, date, departH: depH, km, hours, cost: costOf(cat, km, hours),
        status: day === 0 ? (i < 110 ? 'in transit' : 'planned') : 'closed',
        departAt: null, arriveAt: null, events: [],
      };
      if (day < 0) {
        t.departAt = date + 'T' + depH; t.arriveAt = addDays(date, Math.ceil(hours / 9)) + 'T' + String(int(10, 19)).padStart(2, '0') + ':00';
        t.events = [{ ts: t.departAt, what: 'Departed ' + cityById(from).name }, { ts: t.arriveAt, what: 'Arrived ' + cityById(to).name }];
        v.odo += Math.round(km * between(.6, 1.4));
      } else if (t.status === 'in transit') {
        const durMs = hours * 3600e3; const dep = Date.now() - between(.15, .75) * durMs;
        t.departAt = new Date(dep).toISOString().slice(0, 16);
        t.events = [{ ts: t.departAt, what: 'Departed ' + cityById(from).name }];
        for (const oid of orderIds) data.orders[oid - 1].status = 'in transit';
      } else {
        for (const oid of orderIds) { const o = data.orders[oid - 1]; o.status = 'planned'; }
        t.events = [{ ts: date + 'T' + depH, what: 'Trip planned' }];
      }
      for (const oid of orderIds) data.orders[oid - 1].trip = t.id;
      data.trips.push(t);
      if (day < -1 && R() < .55) {
        const pod = { id: data.pods.length + 1, trip: t.id, orders: [...orderIds], receiver: pick(FIRST) + ' ' + pick(LAST), note: '', sig: 'sample-on-file', ts: t.arriveAt };
        data.pods.push(pod);
        for (const oid of orderIds) data.orders[oid - 1].pod = pod.id;
      }
    }
  }

  // a pool of booked, not-yet-planned orders so dispatch has work to do
  for (let i = 0; i < 46; i++) {
    const from = pick(depCities); let to = pick(depCities); if (to === from) to = depCities[(depCities.indexOf(from) + 3) % depCities.length];
    const cat = pick(['van', 'rigid', 'artic', 'artic']);
    const pr = priceOf(from, to, cat);
    data.orders.push({
      id: data.orders.length + 1, no: 'SH-' + String(++seq.ordno).padStart(6, '0'), customer: int(1, CUST.length),
      from, to, cargo: pick(CARGO), weight: int(200, Math.min(12000, CATS[cat].capKg * .8)), pallets: int(1, 18),
      m3: int(2, Math.min(60, CATS[cat].capM3)), cat, status: 'booked',
      bookDate: addDays(t0, -int(0, 2)), etd: addDays(t0, int(0, 2)), eta: addDays(t0, int(2, 4)), deliveredOn: null, trip: null,
      price: pr.price, km: pr.km, pod: null,
    });
  }

  // maintenance history + open work orders
  for (let i = 0; i < 130; i++) {
    const v = pick(data.vehicles.filter(x => x.cat !== 'trailer'));
    const open = i >= 112;
    data.maints.push({
      id: i + 1, no: 'WO-' + String(++seq.wono).padStart(5, '0'), vehicle: v.id, type: pick(['Service', 'Repair', 'Inspection', 'Tires', 'Brakes']),
      status: open ? 'open' : 'done', date: addDays(t0, -int(0, 150)), closedOn: open ? null : addDays(t0, -int(0, 60)),
      odo: Math.max(0, v.odo - int(0, 30000)), cost: int(80, 3200), notes: pick(['Scheduled maintenance', 'Brake pads replaced', 'Oil and filters', 'Tire set replaced', 'Light cluster repair', 'Clutch inspection', '']),
    });
    if (open) v.status = 'maintenance';
  }

  // fuel logs
  let fid = 0;
  for (const v of powered) {
    const n = int(3, 6); let odo = Math.max(5000, v.odo - n * int(1500, 4000));
    for (let k = 0; k < n; k++) {
      odo += int(1200, 3800); const liters = int(40, cat2tank(v.cat));
      data.fuel.push({ id: ++fid, vehicle: v.id, date: addDays(t0, -int(0, 90)), liters, odo: Math.min(odo, v.odo), priceL: r2(FUEL_PRICE * between(.96, 1.08)), cost: r2(liters * FUEL_PRICE) });
    }
  }
  function cat2tank(c) { return c === 'van' ? 70 : c === 'rigid' ? 260 : 480; }

  data.audit.push({ id: 1, ts: new Date().toISOString(), user: 'system', action: 'seed', entity: 'database', ref: 'Fictional sample data generated (' + data.vehicles.length + ' vehicles, ' + data.orders.length + ' orders, ' + data.trips.length + ' trips)' });
  return { data, seq };
}

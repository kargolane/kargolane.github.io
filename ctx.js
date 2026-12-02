// Kargolane TMS — shared context
import { DB, h, fmtM, fmtN, fmtD, fmtDT, toast } from './core.js';
import { CITIES, DEPOTS, CATS } from './data.js';
import { seed } from './seed.js';
import { Tms } from './logic.js';

export const S = Object.assign({ fuelPrice: 1.78, driverRate: 16, currency: 'EUR', region: 'Italy (sample)' },
  JSON.parse(localStorage.getItem('kl-settings') || '{}'));
export const saveS = () => localStorage.setItem('kl-settings', JSON.stringify(S));
export const db = new DB('kargolane-tms', seed, 2);
export const ops = new Tms(db, S);
export const err = e => toast(e.message || String(e), 'err');
export const guard = fn => async (...a) => { try { const r = await fn(...a); db.emit(); return r; } catch (e) { err(e); return false; } };

export const city = id => CITIES.find(c => c.id === +id);
export const cname = id => city(id)?.name || '—';
export const depot = id => DEPOTS.find(d => d.id === +id);
export const dname = id => depot(id)?.name || '—';
export const catL = k => CATS[k]?.label || k;
export const M = (v, d = 0) => fmtM(v, '€', d);
export const N = fmtN; export const D = fmtD; export const DT = fmtDT;
export const veh = id => db.get('vehicles', id);
export const drv = id => db.get('drivers', id);
export const cust = id => db.get('customers', id);
export const vreg = id => veh(id)?.reg || '—';
export const dname2 = id => drv(id)?.name || '—';
export const tripOf = o => o.trip ? db.get('trips', o.trip) : null;

export const VS = { active: 'ok', standby: '', maintenance: 'warn', retired: 'danger' };
export const OS = { booked: 'info', planned: '', 'in transit': 'warn', delivered: 'ok', cancelled: 'danger' };
export const TS = { planned: '', 'in transit': 'warn', arrived: 'info', closed: 'ok', cancelled: 'danger' };

export const logo = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M1 8h12v9H1zM13 11h5l3 3v3h-8z"/><circle cx="6" cy="18" r="1.6"/><circle cx="17" cy="18" r="1.6"/></svg>';

export function banner() {
  return h('div', { class: 'note', style: 'margin-bottom:14px' },
    h('b', null, 'Demonstration system with fictional sample data. '),
    'All companies, people, vehicles, orders and events are invented. Map positions are simulated telemetry, not live GPS. Data is stored only in this browser.');
}

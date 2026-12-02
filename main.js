// Kargolane TMS — app shell, navigation, routes
import { createApp, h, badge } from './core.js';
import { db, ops, logo } from './ctx.js';
import { dashboard, tracking } from './v-dash.js';
import { orders, orderDetail, trips, tripDetail, dispatch } from './v-ops.js';
import { vehicles, vehicleDetail, drivers, driverDetail, maintenance, fuel } from './v-fleet.js';
import { carriers, rates, reports, compliance, settings, about } from './v-net.js';

await db.init();

const routes = {
  '/': dashboard,
  '/tracking': tracking,
  '/orders': orders, '/orders/:id': orderDetail,
  '/trips': trips, '/trips/:id': tripDetail, '/dispatch': dispatch,
  '/vehicles': vehicles, '/vehicles/:id': vehicleDetail,
  '/drivers': drivers, '/drivers/:id': driverDetail,
  '/maintenance': maintenance, '/fuel': fuel,
  '/carriers': carriers, '/rates': rates,
  '/reports': reports, '/compliance': compliance,
  '/settings': settings, '/about': about,
};
const nav = [
  { items: [
    { to: '/', label: 'Dashboard', icon: '▦' },
    { to: '/tracking', label: 'Live tracking', icon: '◎' },
  ], group: 'Overview' },
  { items: [
    { to: '/orders', label: 'Orders', icon: '📦' },
    { to: '/trips', label: 'Trips & dispatch', icon: '🗺' },
  ], group: 'Operations' },
  { items: [
    { to: '/vehicles', label: 'Fleet', icon: '🚛' },
    { to: '/drivers', label: 'Drivers', icon: '👤' },
    { to: '/maintenance', label: 'Maintenance', icon: '🔧' },
    { to: '/fuel', label: 'Fuel & energy', icon: '⛽' },
  ], group: 'Fleet' },
  { items: [
    { to: '/carriers', label: 'Carriers', icon: '🤝' },
    { to: '/rates', label: 'Rate cards', icon: '€' },
  ], group: 'Network' },
  { items: [
    { to: '/reports', label: 'Reports & KPIs', icon: '📊' },
    { to: '/compliance', label: 'Compliance', icon: '🛡' },
    { to: '/settings', label: 'Settings & data', icon: '⚙' },
    { to: '/about', label: 'About & limits', icon: 'ⓘ' },
  ], group: 'Insights' },
];

const app = createApp({
  name: 'Kargolane TMS', tagline: 'Transport management', nav, routes, themeKey: 'kl-theme',
  header: () => h('span', { class: 'muted', style: 'font-size:.8rem' }, badge('sample data', 'y')),
});
app.logo = logo;
window.__app = app; window.__dbg = { db, ops };
db.on(() => { if (location.hash.slice(1).split('?')[0] !== '/tracking') app.render(); });
app.start();

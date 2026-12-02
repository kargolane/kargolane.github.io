// Kargolane TMS — reference geography and constants (fictional demonstration region: Italy)
export const CITIES = [
  { id: 1, name: 'Milan', lat: 45.4642, lon: 9.1900 },
  { id: 2, name: 'Turin', lat: 45.0703, lon: 7.6869 },
  { id: 3, name: 'Verona', lat: 45.4384, lon: 10.9916 },
  { id: 4, name: 'Bologna', lat: 44.4949, lon: 11.3426 },
  { id: 5, name: 'Florence', lat: 43.7696, lon: 11.2558 },
  { id: 6, name: 'Rome', lat: 41.9028, lon: 12.4964 },
  { id: 7, name: 'Naples', lat: 40.8518, lon: 14.2681 },
  { id: 8, name: 'Bari', lat: 41.1171, lon: 16.8719 },
  { id: 9, name: 'Genoa', lat: 44.4056, lon: 8.9463 },
  { id: 10, name: 'Venice', lat: 45.4408, lon: 12.3155 },
  { id: 11, name: 'Ancona', lat: 43.6158, lon: 13.5189 },
  { id: 12, name: 'Pescara', lat: 42.4618, lon: 14.2161 },
  { id: 13, name: 'Salerno', lat: 40.6824, lon: 14.7681 },
  { id: 14, name: 'Catania', lat: 37.5079, lon: 15.0830 },
  { id: 15, name: 'Palermo', lat: 38.1157, lon: 13.3615 },
  { id: 16, name: 'Cagliari', lat: 39.2238, lon: 9.1217 },
];
export const DEPOTS = [ // city ids that host a Kargolane depot
  { id: 1, name: 'Milan Hub (HQ)', city: 1 },
  { id: 2, name: 'Turin Depot', city: 2 },
  { id: 3, name: 'Verona Depot', city: 3 },
  { id: 4, name: 'Bologna Depot', city: 4 },
  { id: 5, name: 'Florence Depot', city: 5 },
  { id: 6, name: 'Rome Depot', city: 6 },
  { id: 7, name: 'Naples Depot', city: 7 },
  { id: 8, name: 'Bari Depot', city: 8 },
];
export const CATS = {
  van: { label: 'City van', capKg: 1200, capM3: 8, kmh: 55, l100: 8.5, tollKm: 0.05 },
  rigid: { label: 'Rigid truck', capKg: 9000, capM3: 42, kmh: 70, l100: 22, tollKm: 0.09 },
  artic: { label: 'Articulated truck', capKg: 24000, capM3: 90, kmh: 75, l100: 30, tollKm: 0.12 },
  trailer: { label: 'Trailer', capKg: 24000, capM3: 90, kmh: 0, l100: 0, tollKm: 0 },
};
export const MAKES = {
  van: [['Fiat', 'Ducato'], ['Ford', 'Transit'], ['Iveco', 'Daily'], ['Mercedes', 'Sprinter'], ['Renault', 'Master']],
  rigid: [['Iveco', 'Eurocargo'], ['DAF', 'LF'], ['MAN', 'TGM'], ['Volvo', 'FL'], ['Scania', 'P280']],
  artic: [['Scania', 'R450'], ['Volvo', 'FH460'], ['DAF', 'XF480'], ['Mercedes', 'Actros 1845'], ['MAN', 'TGX 18.470'], ['Iveco', 'S-Way 490']],
  trailer: [['Schmitz', 'S.CS'], ['Krone', 'Profi Liner'], ['Kögel', 'Cargo'], ['Lamberet', 'Reefer']],
};
export const FUELS = ['Diesel', 'Diesel', 'Diesel', 'Diesel', 'LNG', 'Electric'];
export const haversine = (a, b) => {
  const R = 6371, dLa = (b.lat - a.lat) * Math.PI / 180, dLo = (b.lon - a.lon) * Math.PI / 180;
  const x = Math.sin(dLa / 2) ** 2 + Math.cos(a.lat * Math.PI / 180) * Math.cos(b.lat * Math.PI / 180) * Math.sin(dLo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
};
export const roadKm = (fromCity, toCity) => Math.round(haversine(fromCity, toCity) * 1.27);
// Sample EU-style driving-time reference rules used for the compliance alerts (informational demonstration values)
export const RULES = { maxContinuousH: 4.5, breakMin: 45, maxDayH: 9, maxWeekH: 56, warnWeekH: 45 };
export const CO2_PER_L = 2.68; // kg CO2 per litre of diesel (standard conversion factor)

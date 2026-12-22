// The demo: a fire protection contractor in Toronto with two client buildings, last year's
// inspections, an open deficiency and an inspection under way. Used by the in-browser demo
// on GitHub Pages, the tests and the screenshots. All made up.

export const DEMO_NOW = Date.parse('2026-12-16T15:05:00Z'); // a Wednesday, 10:05 in Toronto

const FLOORS = (n) => Array.from({ length: n }, (_, i) => `${i + 1}F`);

export async function demoSetup(f) {
  f.saveSettings({ company: 'Northline Fire Protection', address: '45 Industry St, Toronto ON M6M 4L4', phone: '416-555-0140', email: 'service@northline.example', tz: 'America/Toronto' });
  const raj = f.addTech({ name: 'R. Singh', cert: 'CFAA 20417' });
  const dee = f.addTech({ name: 'D. Okafor', cert: 'CFAA 18822' });
  const kestrel = f.saveClient(null, { name: 'Kestrel Living', contact: 'Maria Lopez, property manager', email: 'maria.lopez@kestrel.example', phone: '416-555-0175' });
  const maple = f.saveClient(null, { name: 'Maple & Pine Properties', contact: 'Sam Chen', email: 'sam.chen@mapleandpine.example', phone: '647-555-0112' });
  const hv = f.saveBuilding(null, { client: kestrel.id, name: 'Harbourview Towers', address: '1180 Harbour St', city: 'Toronto', province: 'ON', notes: 'Superintendent on site 8 to 4. Keys for the electrical room are in the lock box by the loading dock.', visits: ['extinguisher_annual', 'alarm_annual', 'light_annual', 'sprinkler_annual'] });
  const ks = f.saveBuilding(null, { client: maple.id, name: '220 King St W', address: '220 King St W', city: 'Toronto', province: 'ON', visits: ['extinguisher_annual', 'alarm_annual', 'light_annual'] });
  const add = (b, type, kind, location, extra = {}) => f.saveAsset(null, { building: b.id, type, kind, location, ...extra });
  FLOORS(12).forEach((fl, i) => {
    add(hv, 'extinguisher', 'ABC dry chemical', `${fl} east stair`, { size: '5 lb', make: 'Amerex', made: String(2021 + (i % 5)) });
    add(hv, 'extinguisher', 'ABC dry chemical', `${fl} west corridor`, { size: '5 lb', make: 'Badger', made: String(2022 + (i % 4)) });
    add(hv, 'alarm', 'Pull station', `${fl} east stair door`);
    add(hv, 'alarm', 'Smoke detector', `${fl} corridor`);
    add(hv, 'light', i % 2 ? 'Exit sign' : 'Combination unit', `${fl} corridor`);
  });
  add(hv, 'extinguisher', 'CO2', 'Electrical room, P1', { size: '10 lb', make: 'Amerex', made: '2021' });
  add(hv, 'extinguisher', 'Wet chemical (K)', 'Party room kitchen', { size: '6 L', make: 'Amerex', made: '2019' });
  add(hv, 'panel', 'Control unit', 'Ground floor fire alarm room', { make: 'Edwards', model: 'iO1000' });
  add(hv, 'panel', 'Annunciator', 'Main lobby', { make: 'Edwards' });
  add(hv, 'sprinkler', 'Control valve', 'P1 sprinkler room');
  add(hv, 'sprinkler', 'Alarm valve', 'P1 sprinkler room');
  add(hv, 'sprinkler', 'Fire department connection', 'Harbour St entrance');
  add(hv, 'sprinkler', 'Hose cabinet', '1F lobby');
  FLOORS(6).forEach((fl) => {
    add(ks, 'extinguisher', 'ABC dry chemical', `${fl} by the lifts`, { size: '10 lb', make: 'Amerex', made: '2018' });
    add(ks, 'alarm', 'Pull station', `${fl} north exit`);
    add(ks, 'alarm', 'Heat detector', `${fl} kitchenette`);
    add(ks, 'light', 'Battery unit', `${fl} stairwell`);
  });
  add(ks, 'panel', 'Control unit', 'Lobby electrical closet', { make: 'Mircom', model: 'FX-2000' });

  // last year's visits
  const run = (b, visit, date, tech, fails = {}) => {
    const i = f.start({ building: b.id, visit, date, tech: tech.id });
    for (const aid of i.assets) {
      const a = f.data.assets.find((x) => x.id === aid);
      if (fails[a.tag]) {
        const items = f.state().visits[visit].types[a.type].map((_, n) => (n === fails[a.tag].item ? 'fail' : 'pass'));
        f.record(i.id, aid, { items, note: fails[a.tag].note, severity: fails[a.tag].severity });
      } else f.record(i.id, aid, { all: 'pass' });
    }
    f.complete(i.id, {});
    return i;
  };
  run(hv, 'extinguisher_annual', '2025-12-18', raj, { 'EX-0007': { item: 2, note: 'Gauge reading low. Recharged on site.', severity: 'deficiency' } });
  run(hv, 'alarm_annual', '2026-01-21', dee, { 'AL-0016': { item: 2, note: 'Smoke detector on 8F not reporting to the panel. Needs replacing.', severity: 'impairment' } });
  run(hv, 'light_annual', '2026-01-22', raj, { 'EL-0009': { item: 0, note: 'Battery ran 12 minutes of its 30. New battery ordered.', severity: 'deficiency' } });
  run(hv, 'sprinkler_annual', '2026-03-05', dee);
  run(ks, 'extinguisher_annual', '2025-12-02', raj);
  run(ks, 'alarm_annual', '2025-12-03', dee);
  run(ks, 'light_annual', '2026-06-10', raj);
  const fixed = f.data.deficiencies.find((d) => /Gauge reading low/.test(d.note));
  f.fix(fixed.id, { tech: raj.id, date: '2025-12-18', note: 'Recharged and re-tagged.' });
  const bat = f.data.deficiencies.find((d) => /Battery ran/.test(d.note));
  f.fix(bat.id, { tech: raj.id, date: '2026-02-03', note: 'Battery replaced. Ran 34 minutes on test.' });
  const ex = f.data.assets.find((a) => a.building === hv.id && a.tag === 'EX-0003');
  f.saveAsset(ex.id, { made: '2019' });
  f.logService(ex.id, { service: 'six_year', tech: raj.id, date: '2025-05-12', note: 'Six-year maintenance done in the shop.' });

  // today's inspection, under way
  const now = f.start({ building: hv.id, visit: 'extinguisher_annual', tech: raj.id });
  now.assets.slice(0, 10).forEach((aid, n) => {
    if (n === 6) f.record(now.id, aid, { items: [null, 'pass', 'fail', 'pass', 'pass', 'pass', null, null, null], note: 'Gauge below the green.' });
    else f.record(now.id, aid, { all: 'pass' });
  });
  f.share(hv.id, true);
  f.log('ok', 'Demo set up: Northline Fire Protection, with 2 buildings.');
}

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demo, by, tag } from './helpers.js';
import { addMonths } from '../src/standards.js';
import { dashboard } from '../src/core.js';

test('an inspection from start to signed report, with a deficiency found and fixed', async () => {
  const { f } = await demo();
  const ks = by(f, '220 King St W');
  const tech = f.data.technicians[0];
  const i = f.start({ building: ks.id, visit: 'extinguisher_annual', tech: tech.id });
  assert.equal(i.assets.length, 6);
  assert.equal(i.date, '2026-12-16', 'today in Toronto');
  assert.throws(() => f.start({ building: ks.id, visit: 'extinguisher_annual', tech: tech.id }), /already one of these open/);
  const ex = tag(f, ks, 'EX-0003');
  assert.throws(() => f.record(i.id, ex.id, { items: ['pass', 'fail', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass'] }), /Say what's wrong/);
  f.record(i.id, ex.id, { items: ['pass', 'fail', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass', 'pass'], note: 'Blocked by a stack of chairs.' });
  for (const a of i.assets.slice(0, 4)) if (a !== ex.id) f.record(i.id, a, { all: 'pass' });
  assert.throws(() => f.complete(i.id), /2 pieces of equipment aren't done/);
  f.complete(i.id, { allowMissing: true, notes: 'Two units behind locked doors.' });
  assert.throws(() => f.record(i.id, ex.id, { all: 'pass' }), /finished/);
  const r = f.reportData(i);
  assert.deepEqual(r.counts, { pass: 3, fail: 1, na: 0, missed: 2, total: 6 });
  assert.deepEqual(r.deficiencies[0].items, ['Mounted, visible and not blocked']);
  assert.equal(r.rows.filter((x) => x.result === 'missed').length, 2);
  assert.equal(ex.history[0].result, 'fail');
  const d = f.data.deficiencies.find((x) => x.inspection === i.id);
  assert.throws(() => f.fix(d.id, { tech: tech.id }), /what was done/);
  f.fix(d.id, { tech: tech.id, note: 'Chairs moved, sign added.' });
  assert.equal(ex.history[0].service, 'repair');
  assert.equal(f.reportByKey(i.reportKey).deficiencies[0].status, 'fixed');
  assert.throws(() => f.discard(i.id), /record, so it stays/);
});

test('what is due: annual visits, six-year maintenance and hydrostatic tests', async () => {
  const { f } = await demo();
  const due = f.due();
  const ks = by(f, '220 King St W'), hv = by(f, 'Harbourview Towers');
  const alarm = due.find((d) => d.building === ks.id && d.what === 'alarm_annual');
  assert.equal(alarm.date, '2026-12-03');
  assert.equal(alarm.status, 'overdue');
  assert.equal(due.find((d) => d.building === hv.id && d.what === 'extinguisher_annual').status, 'soon');
  const hydro = due.find((d) => d.building === hv.id && d.what === 'hydro');
  assert.deepEqual(hydro.tags, ['EX-0025', 'EX-0026'], 'CO2 and wet chemical units are on a 5-year test');
  assert.equal(due.find((d) => d.building === hv.id && d.what === 'six_year').tags.includes('EX-0003'), false, 'a six-year done in 2025 resets the clock');
  f.saveSettings({ months: { alarm_annual: 6 } });
  assert.equal(f.due().find((d) => d.building === hv.id && d.what === 'alarm_annual').date, '2026-07-21');
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
  assert.equal(due[0].status, 'overdue', 'overdue first');
});

test('equipment is checked, tagged and imported', async () => {
  const { f } = await demo();
  const ks = by(f, '220 King St W');
  const a = f.saveAsset(null, { building: ks.id, type: 'extinguisher', kind: 'CO2', location: 'Server room' });
  assert.equal(a.tag, 'EX-0007');
  assert.throws(() => f.saveAsset(null, { building: ks.id, type: 'extinguisher', location: 'x', tag: 'EX-0007' }), /already used/);
  assert.throws(() => f.saveAsset(null, { building: ks.id, type: 'rocket', location: 'x' }), /kind of equipment/);
  assert.throws(() => f.saveAsset(tag(f, ks, 'EX-0001').id, { type: 'light' }), /has a history/);
  assert.throws(() => f.logService(a.id, { service: 'battery', tech: f.data.technicians[0].id }), /fits this equipment/);
  const x = f.importAssets(ks.id, 'type,kind,location,make,year\nextinguisher,ABC dry chemical,"7F, by the lifts",Amerex,2023\nExit sign,,7F north exit,,\nlaser,,roof,,\n');
  assert.equal(x.added, 2);
  assert.match(x.skipped[0], /Row 4/);
  assert.equal(f.data.assets.find((y) => y.location === '7F north exit').type, 'light');
  f.retire(a.id, { note: 'Removed by the owner' });
  assert.equal(f.start({ building: ks.id, visit: 'extinguisher_annual', tech: f.data.technicians[0].id }).assets.includes(a.id), false, 'retired equipment isn\'t inspected');
  assert.throws(() => f.removeBuilding(ks.id), /records are kept/);
});

test('client records page and the dashboard routes', async () => {
  const { f } = await demo();
  const hv = by(f, 'Harbourview Towers');
  const page = f.buildingByKey(hv.shareKey);
  assert.equal(page.reports.length, 4);
  assert.equal(page.open, 1);
  f.share(hv.id, false);
  assert.throws(() => f.buildingByKey('x'.repeat(24)), /isn't here/);
  const r = await dashboard(f, 'POST', '/api/inspections', { building: hv.id, visit: 'alarm_annual', tech: 'tc_nope' });
  assert.equal(r.status, 400);
  const s = await dashboard(f, 'GET', '/api/state');
  assert.equal(s.data.due.length > 3, true);
  assert.equal(s.data.inspections.find((i) => i.status === 'open').counts.pass, 9);
});

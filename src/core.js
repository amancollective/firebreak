// Firebreak: clients, buildings and their equipment, inspections done on a phone, the
// deficiencies they find, what's due when, signed reports, and the dashboard's routes
// (shared by the server and the in-browser demo).
import { newId, newSecret } from './crypto.js';
import { InputError } from './store.js';
import { TYPES, VISITS, SERVICES, PROVINCES, addMonths, daysBetween } from './standards.js';
import { parseCsv } from './csv.js';

const clean = (s, max = 120) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanBlock = (s, max = 2000) => String(s ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
const RESULTS = ['pass', 'fail', 'na'];
export const DEFAULT_VISITS = ['extinguisher_annual', 'alarm_annual', 'light_annual', 'sprinkler_annual'];

export class Firebreak {
  constructor({ store, now = () => Date.now(), log = () => {}, publicUrl = '' }) {
    Object.assign(this, { store, now, logger: log, publicUrl: publicUrl.replace(/\/$/, '') });
  }
  static async create(opts) { return new Firebreak(opts); }
  get settings() { return this.store.settings; }
  get data() { return this.store.data; }
  log(level, text) { this.store.log(level, text); this.logger(level, text); }
  today() { return new Intl.DateTimeFormat('en-CA', { timeZone: this.settings.tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(this.now())); }
  months(visit) { return Number(this.settings.months[visit]) || VISITS[visit].months; }
  date(d, what = 'date') { const v = String(d ?? '').trim() || this.today(); if (!isDate(v)) throw new InputError(`Write the ${what} as YYYY-MM-DD.`); return v; }

  /* ------------------------------------------------------------ settings and people */
  saveSettings(b) {
    const s = this.settings;
    for (const k of ['company', 'address', 'phone', 'email', 'licence']) if (k in b) s[k] = clean(b[k], k === 'address' ? 200 : 100);
    if (!s.company) s.company = 'Your company';
    if ('tz' in b) { const tz = clean(b.tz, 60); try { new Intl.DateTimeFormat('en', { timeZone: tz }); } catch { throw new InputError(`"${tz}" isn't a time zone. Use one like America/Toronto or America/Vancouver.`); } s.tz = tz; }
    if ('dueSoonDays' in b) { const n = Number(b.dueSoonDays); if (!(n >= 1 && n <= 120)) throw new InputError('Choose from 1 to 120 days.'); s.dueSoonDays = n; }
    if (b.months) {
      for (const [k, v] of Object.entries(b.months)) {
        if (!VISITS[k]) continue;
        const n = Number(v);
        if (!(Number.isInteger(n) && n >= 1 && n <= 60)) throw new InputError('Write each interval as a whole number of months, from 1 to 60.');
        if (n === VISITS[k].months) delete s.months[k]; else s.months[k] = n;
      }
    }
    this.store.save();
  }
  addTech(b) {
    const name = clean(b.name, 80);
    if (!name) throw new InputError('Give the technician\'s name.');
    const t = { id: newId('tc_'), name, cert: clean(b.cert, 60), on: true };
    this.data.technicians.push(t);
    this.store.save();
    return t;
  }
  updateTech(id, b) {
    const t = this.data.technicians.find((x) => x.id === id);
    if (!t) throw new InputError('That technician isn\'t here any more.', 404);
    if ('name' in b) t.name = clean(b.name, 80) || t.name;
    if ('cert' in b) t.cert = clean(b.cert, 60);
    if ('on' in b) t.on = Boolean(b.on);
    this.store.save();
  }
  tech(id) { const t = this.data.technicians.find((x) => x.id === id && x.on); if (!t) throw new InputError('Choose the technician doing this.'); return t; }

  /* ------------------------------------------------------------ clients and buildings */
  saveClient(id, b) {
    const c = id ? this.store.client(id) : { id: newId('cl_') };
    c.name = clean(b.name ?? c.name, 100);
    if (!c.name) throw new InputError('Give the client\'s name.');
    c.contact = clean(b.contact ?? c.contact, 100);
    c.email = clean(b.email ?? c.email, 200);
    c.phone = clean(b.phone ?? c.phone, 40);
    if (!id) this.data.clients.push(c);
    this.store.save();
    return c;
  }
  removeClient(id) {
    const c = this.store.client(id);
    if (this.data.buildings.some((b) => b.client === id)) throw new InputError('Move or remove this client\'s buildings first.');
    this.data.clients = this.data.clients.filter((x) => x !== c);
    this.store.save();
  }
  saveBuilding(id, b) {
    const bl = id ? this.store.building(id) : { id: newId('bl_'), visits: [...DEFAULT_VISITS], shareKey: null, createdAt: this.store.iso() };
    if ('client' in b || !id) { this.store.client(b.client); bl.client = b.client; }
    bl.name = clean(b.name ?? bl.name, 100);
    if (!bl.name) throw new InputError('Give the building a name.');
    bl.address = clean(b.address ?? bl.address, 200);
    bl.city = clean(b.city ?? bl.city, 80);
    const prov = String(b.province ?? bl.province ?? 'ON').toUpperCase();
    if (!PROVINCES.includes(prov)) throw new InputError('Choose a province or territory.');
    bl.province = prov;
    bl.notes = cleanBlock(b.notes ?? bl.notes ?? '', 2000);
    if (b.visits) {
      const v = b.visits.filter((k) => VISITS[k]);
      if (!v.length) throw new InputError('Choose at least one kind of inspection you do here.');
      bl.visits = v;
    }
    if (!id) this.data.buildings.push(bl);
    this.store.save();
    return bl;
  }
  removeBuilding(id) {
    const bl = this.store.building(id);
    if (this.data.inspections.some((i) => i.building === id && i.status === 'done')) throw new InputError('This building has finished inspections, so its records are kept. Remove its equipment instead if it\'s no longer yours.');
    this.data.buildings = this.data.buildings.filter((x) => x !== bl);
    this.data.assets = this.data.assets.filter((a) => a.building !== id);
    this.data.inspections = this.data.inspections.filter((i) => i.building !== id);
    this.store.save();
  }
  share(id, on) {
    const bl = this.store.building(id);
    bl.shareKey = on ? (bl.shareKey || newSecret(18)) : null;
    this.store.save();
    return bl;
  }

  /* ------------------------------------------------------------ equipment */
  nextTag(building, type) {
    const pre = TYPES[type].prefix;
    let n = 0;
    for (const a of this.data.assets) if (a.building === building && a.tag.startsWith(`${pre}-`)) n = Math.max(n, Number(a.tag.slice(pre.length + 1)) || 0);
    return `${pre}-${String(n + 1).padStart(4, '0')}`;
  }
  saveAsset(id, b) {
    const a = id ? this.store.asset(id) : { id: newId('as_'), history: [], retired: false };
    if (!id) { this.store.building(b.building); a.building = b.building; }
    const type = b.type ?? a.type;
    if (!TYPES[type]) throw new InputError('Choose the kind of equipment.');
    if (id && type !== a.type && a.history.length) throw new InputError('This equipment has a history, so its kind can\'t change. Retire it and add a new one.');
    a.type = type;
    a.kind = clean(b.kind ?? a.kind ?? TYPES[type].kinds[0], 60);
    a.location = clean(b.location ?? a.location, 100);
    if (!a.location) throw new InputError('Say where it is, such as "3F east stair".');
    const tag = clean(b.tag ?? a.tag, 30).toUpperCase() || this.nextTag(a.building, type);
    if (this.data.assets.some((x) => x !== a && x.building === a.building && x.tag === tag)) throw new InputError(`${tag} is already used in this building.`);
    a.tag = tag;
    for (const k of ['make', 'model', 'size', 'serial']) a[k] = clean(b[k] ?? a[k], 60);
    const made = String(b.made ?? a.made ?? '').trim();
    if (made && !(/^\d{4}$/.test(made) && Number(made) >= 1950 && Number(made) <= Number(this.today().slice(0, 4)))) throw new InputError('Write the year it was made, like 2019.');
    a.made = made;
    if (!id) this.data.assets.push(a);
    this.store.save();
    return a;
  }
  retire(id, { note = '', date } = {}) {
    const a = this.store.asset(id);
    a.retired = true;
    a.history.unshift({ date: this.date(date), kind: 'service', service: 'retired', note: clean(note, 200) || 'Taken out of service' });
    this.store.save();
  }
  importAssets(building, text) {
    this.store.building(building);
    const rows = parseCsv(text);
    if (!rows.length) throw new InputError('That file has no rows under its header row.');
    if (rows.length > 5000) throw new InputError('Import up to 5,000 rows at a time.');
    const byLabel = Object.fromEntries(Object.entries(TYPES).flatMap(([k, t]) => [[k, k], [t.label.toLowerCase(), k], [t.prefix.toLowerCase(), k]]));
    const r = { added: 0, skipped: [] };
    rows.forEach((row, i) => {
      try {
        const t = byLabel[String(row.type ?? '').toLowerCase()] ?? Object.entries(TYPES).find(([, x]) => x.kinds.some((k) => k.toLowerCase() === String(row.kind || row.type || '').toLowerCase()))?.[0];
        if (!t) throw new InputError('Its type isn\'t one Firebreak knows. Use extinguisher, alarm, panel, light, sprinkler or suppression.');
        this.saveAsset(null, { building, type: t, kind: row.kind, tag: row.tag ?? row.id, location: row.location ?? row.where, make: row.make, model: row.model, size: row.size, serial: row.serial, made: row.made ?? row.year });
        r.added++;
      } catch (e) { r.skipped.push(`Row ${i + 2}: ${e.message}`); }
    });
    return r;
  }
  logService(id, b) {
    const a = this.store.asset(id);
    const sv = SERVICES[b.service];
    if (!sv || !sv.applies(a)) throw new InputError('Choose a service that fits this equipment.');
    const by = this.tech(b.tech);
    a.history.unshift({ date: this.date(b.date), kind: 'service', service: b.service, by: by.name, note: clean(b.note, 300) });
    a.history.sort((x, y) => y.date.localeCompare(x.date));
    this.store.save();
  }

  /* ------------------------------------------------------------ inspections */
  start(b) {
    const bl = this.store.building(b.building);
    if (!VISITS[b.visit]) throw new InputError('Choose the kind of inspection.');
    const tech = this.tech(b.tech);
    const date = this.date(b.date);
    const types = Object.keys(VISITS[b.visit].types);
    const assets = this.data.assets.filter((a) => a.building === bl.id && !a.retired && types.includes(a.type));
    if (!assets.length) throw new InputError(`${bl.name} has no ${types.map((t) => TYPES[t].label.toLowerCase()).join(' or ')} equipment on file yet. Add it first.`);
    const open = this.data.inspections.find((i) => i.building === bl.id && i.visit === b.visit && i.status === 'open');
    if (open) throw new InputError('There\'s already one of these open for this building. Carry on with that one.');
    const i = { id: newId('in_'), building: bl.id, visit: b.visit, date, tech: tech.id, status: 'open', assets: assets.map((a) => a.id), results: {}, notes: '', startedAt: this.store.iso() };
    this.data.inspections.unshift(i);
    this.store.save();
    return i;
  }
  record(id, assetId, b) {
    const i = this.store.inspection(id);
    if (i.status !== 'open') throw new InputError('This inspection is finished, so it can\'t change. Start a new one if something needs doing again.');
    if (!i.assets.includes(assetId)) throw new InputError('That equipment isn\'t part of this inspection.');
    const a = this.store.asset(assetId);
    const list = VISITS[i.visit].types[a.type];
    let items;
    if (b.all === 'pass') items = list.map(() => 'pass');
    else {
      items = list.map((_, n) => (b.items?.[n] === undefined ? null : b.items[n]));
      if (items.some((x) => x !== null && !RESULTS.includes(x))) throw new InputError('Each item is pass, fail or not applicable.');
    }
    const note = cleanBlock(b.note ?? i.results[assetId]?.note ?? '', 500);
    if (items.some((x) => x === 'fail') && !note) throw new InputError('Say what\'s wrong, so the deficiency can be fixed.');
    const done = items.every((x) => x !== null);
    const result = !done ? 'partial' : items.includes('fail') ? 'fail' : items.every((x) => x === 'na') ? 'na' : 'pass';
    i.results[assetId] = { items, note, result, at: this.store.iso(), severity: b.severity === 'impairment' ? 'impairment' : 'deficiency' };
    this.store.save();
    return i.results[assetId];
  }
  complete(id, { allowMissing = false, notes = '' } = {}) {
    const i = this.store.inspection(id);
    if (i.status !== 'open') throw new InputError('This inspection is already finished.');
    const missing = i.assets.filter((a) => !['pass', 'fail', 'na'].includes(i.results[a]?.result));
    if (missing.length && !allowMissing) throw new InputError(`${missing.length} pieces of equipment aren't done yet. Finish them, or finish anyway and the report lists them as not inspected.`);
    const tech = this.data.technicians.find((t) => t.id === i.tech);
    i.status = 'done';
    i.notes = cleanBlock(notes, 2000);
    i.completedAt = this.store.iso();
    i.completedBy = tech ? { name: tech.name, cert: tech.cert } : { name: 'Unknown', cert: '' };
    i.reportKey = newSecret(18);
    const visit = VISITS[i.visit];
    for (const aid of i.assets) {
      const r = i.results[aid];
      const a = this.data.assets.find((x) => x.id === aid);
      if (!a) continue;
      if (!r || !['pass', 'fail', 'na'].includes(r.result)) { a.history.unshift({ date: i.date, kind: 'visit', visit: i.visit, inspection: i.id, result: 'missed', by: i.completedBy.name }); continue; }
      a.history.unshift({ date: i.date, kind: 'visit', visit: i.visit, inspection: i.id, result: r.result, by: i.completedBy.name, note: r.note });
      a.history.sort((x, y) => y.date.localeCompare(x.date));
      if (r.result === 'fail') {
        const failed = visit.types[a.type].filter((_, n) => r.items[n] === 'fail');
        this.data.deficiencies.unshift({ id: newId('df_'), building: i.building, asset: aid, inspection: i.id, items: failed, note: r.note, severity: r.severity, status: 'open', opened: i.date });
      }
    }
    const bl = this.data.buildings.find((b) => b.id === i.building);
    const n = this.counts(i);
    this.log('ok', `${visit.label} at ${bl?.name ?? 'a building'} finished by ${i.completedBy.name}: ${n.pass} passed, ${n.fail} failed${n.missed ? `, ${n.missed} not inspected` : ''}.`);
    this.store.save();
    return i;
  }
  discard(id) {
    const i = this.store.inspection(id);
    if (i.status !== 'open') throw new InputError('A finished inspection is a record, so it stays.');
    this.data.inspections = this.data.inspections.filter((x) => x !== i);
    this.store.save();
  }
  counts(i) {
    const n = { pass: 0, fail: 0, na: 0, missed: 0, total: i.assets.length };
    for (const a of i.assets) { const r = i.results[a]?.result; if (r === 'pass' || r === 'fail' || r === 'na') n[r]++; else n.missed++; }
    return n;
  }
  fix(id, b) {
    const d = this.store.deficiency(id);
    if (d.status === 'fixed') throw new InputError('That one is already fixed.');
    const by = this.tech(b.tech);
    const note = clean(b.note, 300);
    if (!note) throw new InputError('Say what was done to fix it.');
    Object.assign(d, { status: 'fixed', fixed: this.date(b.date), fixedBy: by.name, fixNote: note });
    const a = this.data.assets.find((x) => x.id === d.asset);
    a?.history.unshift({ date: d.fixed, kind: 'service', service: 'repair', by: by.name, note });
    a?.history.sort((x, y) => y.date.localeCompare(x.date));
    this.store.save();
  }

  /* ------------------------------------------------------------ what's due */
  /** Every inspection and service coming up, per building, soonest first. */
  due() {
    const today = this.today();
    const soon = this.settings.dueSoonDays;
    const out = [];
    const status = (date) => { const d = daysBetween(today, date); return d < 0 ? 'overdue' : d <= soon ? 'soon' : 'later'; };
    for (const bl of this.data.buildings) {
      const assets = this.data.assets.filter((a) => a.building === bl.id && !a.retired);
      for (const v of bl.visits) {
        const types = Object.keys(VISITS[v].types);
        const list = assets.filter((a) => types.includes(a.type));
        if (!list.length) continue;
        const last = this.data.inspections.filter((i) => i.building === bl.id && i.visit === v && i.status === 'done').map((i) => i.date).sort().pop() ?? null;
        const date = last ? addMonths(last, this.months(v)) : today;
        out.push({ building: bl.id, what: v, label: VISITS[v].label, assets: list.length, last, date, status: last ? status(date) : 'never' });
      }
      const svc = {};
      for (const a of assets) {
        for (const [k, sv] of Object.entries(SERVICES)) {
          if (!sv.months || !sv.applies(a)) continue;
          const months = typeof sv.months === 'function' ? sv.months(a) : sv.months;
          const done = a.history.filter((h) => h.kind === 'service' && (h.service === k || (k === 'six_year' && h.service === 'hydro'))).map((h) => h.date).sort().pop();
          const from = done ?? (a.made ? `${a.made}-01-01` : null);
          if (!from) continue;
          const date = addMonths(from, months);
          const st = status(date);
          if (st === 'later') continue;
          const row = (svc[k] ??= { building: bl.id, what: k, label: sv.label, tags: [], assetIds: [], assets: 0, last: null, date, status: st });
          row.tags.push(a.tag); row.assetIds.push(a.id); row.assets++;
          if (date < row.date) row.date = date;
          if (st === 'overdue') row.status = 'overdue';
        }
      }
      out.push(...Object.values(svc));
    }
    const rank = { overdue: 0, never: 1, soon: 2, later: 3 };
    return out.sort((x, y) => rank[x.status] - rank[y.status] || x.date.localeCompare(y.date));
  }

  /* ------------------------------------------------------------ reports and state */
  reportData(i) {
    const bl = this.data.buildings.find((b) => b.id === i.building);
    const cl = this.data.clients.find((c) => c.id === bl?.client);
    const visit = VISITS[i.visit];
    const rows = i.assets.map((aid) => {
      const a = this.data.assets.find((x) => x.id === aid) ?? { tag: '?', type: 'alarm', kind: '', location: '' };
      const r = i.results[aid];
      const items = visit.types[a.type] ?? [];
      return { tag: a.tag, type: TYPES[a.type].label, kind: a.kind, location: a.location, result: r && ['pass', 'fail', 'na'].includes(r.result) ? r.result : 'missed', note: r?.note ?? '', failed: r ? items.filter((_, n) => r.items[n] === 'fail') : [], severity: r?.severity };
    });
    const defs = this.data.deficiencies.filter((d) => d.inspection === i.id).map((d) => ({ ...d, asset: this.data.assets.find((a) => a.id === d.asset)?.tag ?? '' }));
    return { company: { name: this.settings.company, address: this.settings.address, phone: this.settings.phone, email: this.settings.email, licence: this.settings.licence }, building: bl, client: cl, visit: { key: i.visit, label: visit.label, basis: visit.basis, checklists: visit.types }, inspection: i, counts: this.counts(i), rows, deficiencies: defs };
  }
  reportByKey(key) {
    const i = key && this.data.inspections.find((x) => x.reportKey === key && x.status === 'done');
    if (!i) throw new InputError('This report isn\'t here.', 404);
    return this.reportData(i);
  }
  buildingByKey(key) {
    const bl = key && this.data.buildings.find((b) => b.shareKey === key);
    if (!bl) throw new InputError('This page isn\'t here.', 404);
    return {
      company: this.settings.company, building: bl, client: this.data.clients.find((c) => c.id === bl.client),
      reports: this.data.inspections.filter((i) => i.building === bl.id && i.status === 'done').map((i) => ({ key: i.reportKey, label: VISITS[i.visit].label, date: i.date, by: i.completedBy.name, counts: this.counts(i) })),
      open: this.data.deficiencies.filter((d) => d.building === bl.id && d.status === 'open').length,
    };
  }
  state() {
    return {
      settings: this.settings, today: this.today(), publicUrl: this.publicUrl,
      types: Object.fromEntries(Object.entries(TYPES).map(([k, t]) => [k, { label: t.label, kinds: t.kinds }])),
      visits: Object.fromEntries(Object.entries(VISITS).map(([k, v]) => [k, { label: v.label, basis: v.basis, types: v.types, months: this.months(k), defaultMonths: v.months }])),
      services: Object.fromEntries(Object.entries(SERVICES).map(([k, v]) => [k, { label: v.label }])),
      serviceFits: Object.fromEntries(this.data.assets.map((a) => [a.id, Object.keys(SERVICES).filter((k) => SERVICES[k].applies(a))])),
      provinces: PROVINCES,
      technicians: this.data.technicians, clients: this.data.clients,
      buildings: this.data.buildings.map((b) => ({ ...b, shareUrl: b.shareKey ? `${this.publicUrl}/b/${b.shareKey}` : null })),
      assets: this.data.assets,
      inspections: this.data.inspections.map((i) => ({ ...i, counts: this.counts(i), reportUrl: i.reportKey ? `${this.publicUrl}/r/${i.reportKey}` : null })),
      deficiencies: this.data.deficiencies,
      due: this.due(),
      logs: this.data.logs.slice(0, 200),
    };
  }
}

/** The dashboard's routes. */
export async function dashboard(f, method, path, body = {}) {
  let m;
  const ok = (data, status = 200) => ({ status, data });
  const st = (extra = {}) => ok({ ...f.state(), ...extra });
  try {
    if (path === '/api/state' && method === 'GET') return st();
    if (path === '/api/settings' && method === 'POST') { f.saveSettings(body); return st({ message: 'Saved.' }); }
    if (path === '/api/technicians' && method === 'POST') { const t = f.addTech(body); return st({ message: `Added ${t.name}.` }); }
    if ((m = path.match(/^\/api\/technicians\/(tc_[a-z0-9]+)$/)) && method === 'POST') { f.updateTech(m[1], body); return st({ message: 'Saved.' }); }
    if (path === '/api/clients' && method === 'POST') { const c = f.saveClient(null, body); return st({ client: c.id, message: `Added ${c.name}.` }); }
    if ((m = path.match(/^\/api\/clients\/(cl_[a-z0-9]+)$/))) {
      if (method === 'POST') { f.saveClient(m[1], body); return st({ message: 'Saved.' }); }
      if (method === 'DELETE') { f.removeClient(m[1]); return st({ message: 'Client removed.' }); }
    }
    if (path === '/api/buildings' && method === 'POST') { const b = f.saveBuilding(null, body); return st({ building: b.id, message: `Added ${b.name}. Add its equipment next.` }); }
    if ((m = path.match(/^\/api\/buildings\/(bl_[a-z0-9]+)(?:\/(share|import))?$/))) {
      if (!m[2] && method === 'POST') { f.saveBuilding(m[1], body); return st({ message: 'Saved.' }); }
      if (!m[2] && method === 'DELETE') { f.removeBuilding(m[1]); return st({ message: 'Building removed.' }); }
      if (m[2] === 'share' && method === 'POST') { const b = f.share(m[1], Boolean(body.on)); return st({ message: b.shareKey ? 'The client\'s records page is on. Send them its link.' : 'The records page is off. Its old link no longer works.' }); }
      if (m[2] === 'import' && method === 'POST') { const x = f.importAssets(m[1], body.csv); return st({ import: x, message: `Added ${x.added} pieces of equipment${x.skipped.length ? `, skipped ${x.skipped.length}` : ''}.` }); }
    }
    if (path === '/api/assets' && method === 'POST') { const a = f.saveAsset(null, body); return st({ asset: a.id, message: `Added ${a.tag}.` }); }
    if ((m = path.match(/^\/api\/assets\/(as_[a-z0-9]+)(?:\/(retire|service))?$/)) && method === 'POST') {
      if (!m[2]) { f.saveAsset(m[1], body); return st({ message: 'Saved.' }); }
      if (m[2] === 'retire') { f.retire(m[1], body); return st({ message: 'Taken out of service. Its history is kept.' }); }
      f.logService(m[1], body); return st({ message: 'Added to its history.' });
    }
    if (path === '/api/inspections' && method === 'POST') { const i = f.start(body); return st({ inspection: i.id, message: `Started, with ${i.assets.length} pieces of equipment.` }); }
    if ((m = path.match(/^\/api\/inspections\/(in_[a-z0-9]+)(?:\/(assets\/(as_[a-z0-9]+)|complete))?$/))) {
      if (m[3] && method === 'POST') { const r = f.record(m[1], m[3], body); return st({ result: r }); }
      if (m[2] === 'complete' && method === 'POST') { f.complete(m[1], body); return st({ message: 'Finished. The report is ready to send.' }); }
      if (!m[2] && method === 'DELETE') { f.discard(m[1]); return st({ message: 'Discarded.' }); }
      if (!m[2] && method === 'GET') return ok({ report: f.reportData(f.store.inspection(m[1])) });
    }
    if ((m = path.match(/^\/api\/deficiencies\/(df_[a-z0-9]+)\/fix$/)) && method === 'POST') { f.fix(m[1], body); return st({ message: 'Marked fixed, and added to the equipment\'s history.' }); }
    return null;
  } catch (e) {
    if (e instanceof InputError) return { status: e.status ?? 400, data: { error: e.message } };
    throw e;
  }
}

// Made from src/ by scripts/build.mjs. Don't edit this copy; run "npm run build".
(function () {
'use strict';
var mods = {};
mods["crypto"] = (function () {
// Random ids and hashes, with WebCrypto, so the same code runs in Node and in the browser
// demo.
const subtle = () => globalThis.crypto.subtle;
const enc = new TextEncoder();
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

const ABC = 'abcdefghijklmnopqrstuvwxyz0123456789';
/** A random id such as acc_k3j9x2m1q8w4. */
function newId(prefix, n = 12) {
  const a = new Uint8Array(n);
  globalThis.crypto.getRandomValues(a);
  return prefix + Array.from(a, (b) => ABC[b % 36]).join('');
}
/** A long random secret, as URL-safe base64. */
function newSecret(n = 32) {
  const a = new Uint8Array(n);
  globalThis.crypto.getRandomValues(a);
  let s = '';
  for (const b of a) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sha256Hex(text) { return hex(await subtle().digest('SHA-256', enc.encode(String(text)))); }

async function hmacHex(secret, text) {
  const key = await subtle().importKey('raw', enc.encode(String(secret)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await subtle().sign('HMAC', key, enc.encode(String(text))));
}

const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

return { newId, newSecret, sha256Hex, hmacHex };
})();
mods["store"] = (function () {
// Clients, buildings, equipment, inspections and deficiencies, kept in one JSON file (or in
// memory, for the demo).
class InputError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const DEFAULT_SETTINGS = {
  company: 'Your company', address: '', phone: '', email: '', licence: '', tz: 'America/Toronto', dueSoonDays: 30, months: {},
};

class Store {
  constructor({ now = () => Date.now(), persist = null } = {}) {
    this.now = now;
    this.persist = persist;
    const saved = persist?.load() ?? null;
    this.data = { version: 1, settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)), technicians: [], clients: [], buildings: [], assets: [], inspections: [], deficiencies: [], logs: [], ...(saved ?? {}) };
  }
  save() { this.persist?.save(this.data); }
  iso() { return new Date(this.now()).toISOString(); }
  get settings() { return this.data.settings; }
  find(kind, id, what) { const x = this.data[kind].find((y) => y.id === id); if (!x) throw new InputError(`That ${what} isn't here any more.`, 404); return x; }
  client(id) { return this.find('clients', id, 'client'); }
  building(id) { return this.find('buildings', id, 'building'); }
  asset(id) { return this.find('assets', id, 'asset'); }
  inspection(id) { return this.find('inspections', id, 'inspection'); }
  deficiency(id) { return this.find('deficiencies', id, 'deficiency'); }
  log(level, text) {
    this.data.logs.unshift({ at: this.iso(), level, text: String(text).slice(0, 500) });
    if (this.data.logs.length > 500) this.data.logs.length = 500;
    this.save();
  }
}

/** Keeps the store in firebreak.json in a folder. Writes are gathered for a second. */
async function fileStore(dir, opts = {}) {
  const fs = await import('node:fs');
  const path = await import('node:path');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'firebreak.json');
  let timer = null, latest = null;
  const flush = () => { if (!latest) return; const tmp = `${file}.${process.pid}.tmp`; fs.writeFileSync(tmp, JSON.stringify(latest), { mode: 0o600 }); fs.renameSync(tmp, file); latest = null; clearTimeout(timer); timer = null; };
  const store = new Store({ ...opts, persist: {
    load: () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } },
    save: (d) => { latest = d; if (!timer) { timer = setTimeout(flush, 1000); timer.unref?.(); } },
  } });
  store.flush = flush;
  return store;
}

return { InputError, DEFAULT_SETTINGS, Store, fileStore };
})();
mods["standards"] = (function () {
// The kinds of equipment Firebreak keeps, the inspections done on them, and how often.
//
// The checklists hold the items that are common to the standards named. They are a starting
// point, not a copy of the standards: your firm's own forms, the edition of the National
// Fire Code (or your province's code) in force where the building is, and the authority
// having jurisdiction may need more. Every interval can be changed in Settings.

const TYPES = {
  extinguisher: { label: 'Extinguisher', prefix: 'EX', kinds: ['ABC dry chemical', 'BC dry chemical', 'CO2', 'Water', 'Wet chemical (K)', 'Clean agent'] },
  alarm: { label: 'Alarm device', prefix: 'AL', kinds: ['Pull station', 'Smoke detector', 'Heat detector', 'Bell or horn', 'Strobe', 'Duct detector', 'Waterflow switch', 'Supervisory switch'] },
  panel: { label: 'Alarm panel', prefix: 'FP', kinds: ['Control unit', 'Annunciator', 'Transponder'] },
  light: { label: 'Emergency light', prefix: 'EL', kinds: ['Battery unit', 'Remote heads', 'Exit sign', 'Combination unit'] },
  sprinkler: { label: 'Sprinkler and standpipe', prefix: 'SP', kinds: ['Control valve', 'Alarm valve', 'Dry valve', 'Riser', 'Fire department connection', 'Hose cabinet', 'Fire pump', 'Backflow preventer'] },
  suppression: { label: 'Kitchen suppression', prefix: 'KS', kinds: ['Wet chemical system'] },
};

const ext = [
  'Right type for the hazard, in its marked place',
  'Mounted, visible and not blocked',
  'Pressure gauge in the operable range',
  'Safety pin and tamper seal in place',
  'No damage, corrosion, leaks or blocked nozzle',
  'Hose and nozzle in good condition',
  'Full charge, checked by weight',
  'Instructions legible and facing out',
  'Service tag filled in, signed and dated',
];
const alarm = [
  'In place and not damaged or covered',
  'Tested by an approved method',
  'Signal received at the control unit',
  'Right zone or address shown',
  'Restored to normal after the test',
];
const panel = [
  'Lamp and display test',
  'AC power and battery voltage within the maker\'s range',
  'Trouble and supervisory signals operate',
  'Alarm signal received by the monitoring station',
  'Audible and visual signals operate throughout',
  'Event log reviewed',
];
const lightMonthly = ['Lights when tested', 'Charging light on', 'Heads aimed at the exit path', 'Exit sign lit and legible'];
const lightAnnual = ['Runs for its rated time on battery', 'Battery and connections in good condition', 'Lamps bright, dim ones replaced', 'Exit sign lit and legible'];
const sprQuarterly = ['Valves in the right position, sealed or supervised', 'Gauges show normal pressure', 'No leaks, corrosion or damage', 'Fire department connection caps on, clear and reachable', 'Hose cabinet accessible, hose and nozzle in place'];
const sprAnnual = ['Valves in the right position, sealed or supervised', 'Gauges show normal pressure', 'Waterflow alarm operated', 'Main drain test done and recorded', 'Sprinkler heads clear, not painted or loaded', 'Spare heads and wrench on hand', 'No leaks, corrosion or damage', 'Fire department connection caps on, clear and reachable'];
const supp = ['Nozzles clean, caps in place', 'Fusible links replaced', 'Manual pull station reachable', 'Fuel or power shut-off operates', 'Agent cylinder pressure or weight correct', 'Service tag filled in, signed and dated'];

/** The inspections. Each covers some kinds of equipment, and has a checklist per kind. */
const VISITS = {
  extinguisher_annual: { label: 'Annual extinguisher inspection', basis: 'NFPA 10, as the National Fire Code of Canada calls for', types: { extinguisher: ext }, months: 12 },
  alarm_annual: { label: 'Annual fire alarm inspection and test', basis: 'CAN/ULC-S536', types: { alarm, panel }, months: 12 },
  light_monthly: { label: 'Monthly emergency lighting test', basis: 'National Fire Code of Canada', types: { light: lightMonthly }, months: 1 },
  light_annual: { label: 'Annual emergency lighting test', basis: 'National Fire Code of Canada', types: { light: lightAnnual }, months: 12 },
  sprinkler_quarterly: { label: 'Quarterly sprinkler and standpipe inspection', basis: 'NFPA 25', types: { sprinkler: sprQuarterly }, months: 3 },
  sprinkler_annual: { label: 'Annual sprinkler and standpipe inspection and test', basis: 'NFPA 25', types: { sprinkler: sprAnnual }, months: 12 },
  suppression_semiannual: { label: 'Kitchen suppression service', basis: 'NFPA 17A and NFPA 96', types: { suppression: supp }, months: 6 },
};

/** One-off services kept on an asset's history, with how often they come round. */
const SERVICES = {
  six_year: { label: 'Six-year maintenance', months: 72, applies: (a) => a.type === 'extinguisher' && /dry chemical|clean agent/i.test(a.kind) },
  hydro: { label: 'Hydrostatic test', months: (a) => (/dry chemical|clean agent/i.test(a.kind) ? 144 : 60), applies: (a) => a.type === 'extinguisher' },
  recharge: { label: 'Recharged', months: null, applies: (a) => a.type === 'extinguisher' || a.type === 'suppression' },
  battery: { label: 'Battery replaced', months: null, applies: (a) => a.type === 'light' || a.type === 'panel' },
  repair: { label: 'Repaired', months: null, applies: () => true },
  replaced: { label: 'Replaced', months: null, applies: () => true },
};

const PROVINCES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];

/** Adds months to a YYYY-MM-DD date, keeping the day where it can. */
function addMonths(date, months) {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last));
  return t.toISOString().slice(0, 10);
}
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400e3);

return { TYPES, VISITS, SERVICES, PROVINCES, addMonths, daysBetween };
})();
mods["csv"] = (function () {
// Reading a CSV of equipment.

/** Rows from CSV text, as objects keyed by the header row (lower case). Handles quotes. */
function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', q = false;
  const s = String(text ?? '').replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c;
    } else if (c === '"') q = true;
    else if (c === ',' || c === ';' || c === '\t') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const data = rows.filter((r) => r.some((x) => x.trim()));
  if (!data.length) return [];
  const head = data[0].map((h) => h.trim().toLowerCase().replace(/[\s-]+/g, '_'));
  return data.slice(1).map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
}

return { parseCsv };
})();
mods["core"] = (function () {
// Firebreak: clients, buildings and their equipment, inspections done on a phone, the
// deficiencies they find, what's due when, signed reports, and the dashboard's routes
// (shared by the server and the in-browser demo).
const { newId, newSecret } = mods["crypto"];
const { InputError } = mods["store"];
const { TYPES, VISITS, SERVICES, PROVINCES, addMonths, daysBetween } = mods["standards"];
const { parseCsv } = mods["csv"];

const clean = (s, max = 120) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const cleanBlock = (s, max = 2000) => String(s ?? '').replace(/\r\n/g, '\n').trim().slice(0, max);
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));
const RESULTS = ['pass', 'fail', 'na'];
const DEFAULT_VISITS = ['extinguisher_annual', 'alarm_annual', 'light_annual', 'sprinkler_annual'];

class Firebreak {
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
async function dashboard(f, method, path, body = {}) {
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

return { DEFAULT_VISITS, Firebreak, dashboard };
})();
mods["report"] = (function () {
// The inspection report, and the client's records page for a building. Plain HTML that
// prints well, so "Print, Save as PDF" gives the client a PDF.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const RES = { pass: 'Passed', fail: 'Failed', na: 'Not applicable', missed: 'Not inspected' };
const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

function page(title, inner) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><link rel="stylesheet" href="/report.css"></head><body><main class="doc">${inner}</main></body></html>`;
}

/** The body of a report, without the page around it (the dashboard shows it too). */
function reportBody(r) {
  const i = r.inspection, b = r.building ?? {}, c = r.client ?? {};
  const head = `<header class="doc-head"><div><p class="co">${esc(r.company.name)}</p><p class="small">${[r.company.address, r.company.phone, r.company.email].filter(Boolean).map(esc).join(' · ')}${r.company.licence ? `<br>Licence ${esc(r.company.licence)}` : ''}</p></div><div class="right"><p class="small">Report ${esc(i.id.slice(3).toUpperCase())}</p></div></header>`;
  const title = `<h1>${esc(r.visit.label)}</h1><p class="lede">${esc(b.name)}, ${esc([b.address, b.city, b.province].filter(Boolean).join(', '))}</p>`;
  const facts = `<dl class="facts"><div><dt>Date</dt><dd>${esc(longDate(i.date))}</dd></div><div><dt>Client</dt><dd>${esc(c.name)}${c.contact ? `<br><span class="small">${esc(c.contact)}</span>` : ''}</dd></div><div><dt>Technician</dt><dd>${esc(i.completedBy?.name)}${i.completedBy?.cert ? `<br><span class="small">${esc(i.completedBy.cert)}</span>` : ''}</dd></div><div><dt>Done to</dt><dd>${esc(r.visit.basis)}</dd></div></dl>`;
  const n = r.counts;
  const sum = `<div class="sum"><div><b>${n.total}</b><span>Inspected</span></div><div class="pass"><b>${n.pass}</b><span>Passed</span></div><div class="fail"><b>${n.fail}</b><span>Failed</span></div>${n.na ? `<div><b>${n.na}</b><span>Not applicable</span></div>` : ''}${n.missed ? `<div class="missed"><b>${n.missed}</b><span>Not inspected</span></div>` : ''}</div>`;
  const defs = r.deficiencies.length ? `<h2>Deficiencies</h2><table><thead><tr><th>Equipment</th><th>What failed</th><th>Note</th><th>Now</th></tr></thead><tbody>${r.deficiencies.map((d) => `<tr><td><b>${esc(d.asset)}</b>${d.severity === 'impairment' ? '<br><span class="imp">Impairment</span>' : ''}</td><td>${d.items.map(esc).join('; ')}</td><td>${esc(d.note)}</td><td>${d.status === 'fixed' ? `Fixed ${esc(d.fixed)}: ${esc(d.fixNote)}` : 'Open'}</td></tr>`).join('')}</tbody></table>` : '<p class="ok">No deficiencies found.</p>';
  const rows = `<h2>Equipment</h2><table><thead><tr><th>Tag</th><th>Type</th><th>Location</th><th>Result</th><th>Note</th></tr></thead><tbody>${r.rows.map((x) => `<tr class="${x.result}"><td><b>${esc(x.tag)}</b></td><td>${esc(x.kind || x.type)}</td><td>${esc(x.location)}</td><td><span class="res ${x.result}">${RES[x.result]}</span></td><td>${esc(x.note)}</td></tr>`).join('')}</tbody></table>`;
  const checks = `<h2>What was checked</h2>${Object.entries(r.visit.checklists).map(([, items]) => `<ul class="checks">${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`).join('')}`;
  const notes = i.notes ? `<h2>Notes</h2><p class="pre">${esc(i.notes)}</p>` : '';
  const sign = `<div class="sign"><p>Inspected and recorded by <b>${esc(i.completedBy?.name)}</b>${i.completedBy?.cert ? ` (${esc(i.completedBy.cert)})` : ''} on ${esc(longDate(i.date))}, in Firebreak. Finished ${esc(new Date(i.completedAt).toISOString().slice(0, 16).replace('T', ' '))} UTC.</p></div>`;
  return head + title + facts + sum + defs + rows + checks + notes + sign;
}

const report = (r) => page(`${r.visit.label}: ${r.building?.name ?? ''}`, reportBody(r));

function records(x) {
  const b = x.building;
  return page(`${b.name}: fire safety records`, `<header class="doc-head"><div><p class="co">${esc(x.company)}</p></div></header><h1>${esc(b.name)}</h1><p class="lede">${esc([b.address, b.city, b.province].filter(Boolean).join(', '))} · Fire safety records</p>${x.open ? `<p class="warn">${x.open} ${x.open === 1 ? 'deficiency is' : 'deficiencies are'} open.</p>` : ''}<table><thead><tr><th>Date</th><th>Inspection</th><th>By</th><th>Result</th></tr></thead><tbody>${x.reports.map((r) => `<tr><td>${esc(r.date)}</td><td><a href="/r/${esc(r.key)}">${esc(r.label)}</a></td><td>${esc(r.by)}</td><td>${r.counts.pass} passed, ${r.counts.fail} failed${r.counts.missed ? `, ${r.counts.missed} not inspected` : ''}</td></tr>`).join('') || '<tr><td colspan="4">No reports yet.</td></tr>'}</tbody></table>`);
}

const notFound = () => page('Not found', '<h1>This page isn\'t here.</h1><p>The link may be old. Ask your fire protection contractor for a new one.</p>');

return { reportBody, report, records, notFound };
})();
mods["sim"] = (function () {
// The demo: a fire protection contractor in Toronto with two client buildings, last year's
// inspections, an open deficiency and an inspection under way. Used by the in-browser demo
// on GitHub Pages, the tests and the screenshots. All made up.

const DEMO_NOW = Date.parse('2026-12-16T15:05:00Z'); // a Wednesday, 10:05 in Toronto

const FLOORS = (n) => Array.from({ length: n }, (_, i) => `${i + 1}F`);

async function demoSetup(f) {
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

return { DEMO_NOW, demoSetup };
})();
window.FirebreakEngine = mods;
})();

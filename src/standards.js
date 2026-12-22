// The kinds of equipment Firebreak keeps, the inspections done on them, and how often.
//
// The checklists hold the items that are common to the standards named. They are a starting
// point, not a copy of the standards: your firm's own forms, the edition of the National
// Fire Code (or your province's code) in force where the building is, and the authority
// having jurisdiction may need more. Every interval can be changed in Settings.

export const TYPES = {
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
export const VISITS = {
  extinguisher_annual: { label: 'Annual extinguisher inspection', basis: 'NFPA 10, as the National Fire Code of Canada calls for', types: { extinguisher: ext }, months: 12 },
  alarm_annual: { label: 'Annual fire alarm inspection and test', basis: 'CAN/ULC-S536', types: { alarm, panel }, months: 12 },
  light_monthly: { label: 'Monthly emergency lighting test', basis: 'National Fire Code of Canada', types: { light: lightMonthly }, months: 1 },
  light_annual: { label: 'Annual emergency lighting test', basis: 'National Fire Code of Canada', types: { light: lightAnnual }, months: 12 },
  sprinkler_quarterly: { label: 'Quarterly sprinkler and standpipe inspection', basis: 'NFPA 25', types: { sprinkler: sprQuarterly }, months: 3 },
  sprinkler_annual: { label: 'Annual sprinkler and standpipe inspection and test', basis: 'NFPA 25', types: { sprinkler: sprAnnual }, months: 12 },
  suppression_semiannual: { label: 'Kitchen suppression service', basis: 'NFPA 17A and NFPA 96', types: { suppression: supp }, months: 6 },
};

/** One-off services kept on an asset's history, with how often they come round. */
export const SERVICES = {
  six_year: { label: 'Six-year maintenance', months: 72, applies: (a) => a.type === 'extinguisher' && /dry chemical|clean agent/i.test(a.kind) },
  hydro: { label: 'Hydrostatic test', months: (a) => (/dry chemical|clean agent/i.test(a.kind) ? 144 : 60), applies: (a) => a.type === 'extinguisher' },
  recharge: { label: 'Recharged', months: null, applies: (a) => a.type === 'extinguisher' || a.type === 'suppression' },
  battery: { label: 'Battery replaced', months: null, applies: (a) => a.type === 'light' || a.type === 'panel' },
  repair: { label: 'Repaired', months: null, applies: () => true },
  replaced: { label: 'Replaced', months: null, applies: () => true },
};

export const PROVINCES = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'];

/** Adds months to a YYYY-MM-DD date, keeping the day where it can. */
export function addMonths(date, months) {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(d, last));
  return t.toISOString().slice(0, 10);
}
export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400e3);

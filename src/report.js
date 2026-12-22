// The inspection report, and the client's records page for a building. Plain HTML that
// prints well, so "Print, Save as PDF" gives the client a PDF.

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const RES = { pass: 'Passed', fail: 'Failed', na: 'Not applicable', missed: 'Not inspected' };
const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });

function page(title, inner) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${esc(title)}</title><link rel="stylesheet" href="/report.css"></head><body><main class="doc">${inner}</main></body></html>`;
}

/** The body of a report, without the page around it (the dashboard shows it too). */
export function reportBody(r) {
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

export const report = (r) => page(`${r.visit.label}: ${r.building?.name ?? ''}`, reportBody(r));

export function records(x) {
  const b = x.building;
  return page(`${b.name}: fire safety records`, `<header class="doc-head"><div><p class="co">${esc(x.company)}</p></div></header><h1>${esc(b.name)}</h1><p class="lede">${esc([b.address, b.city, b.province].filter(Boolean).join(', '))} · Fire safety records</p>${x.open ? `<p class="warn">${x.open} ${x.open === 1 ? 'deficiency is' : 'deficiencies are'} open.</p>` : ''}<table><thead><tr><th>Date</th><th>Inspection</th><th>By</th><th>Result</th></tr></thead><tbody>${x.reports.map((r) => `<tr><td>${esc(r.date)}</td><td><a href="/r/${esc(r.key)}">${esc(r.label)}</a></td><td>${esc(r.by)}</td><td>${r.counts.pass} passed, ${r.counts.fail} failed${r.counts.missed ? `, ${r.counts.missed} not inspected` : ''}</td></tr>`).join('') || '<tr><td colspan="4">No reports yet.</td></tr>'}</tbody></table>`);
}

export const notFound = () => page('Not found', '<h1>This page isn\'t here.</h1><p>The link may be old. Ask your fire protection contractor for a new one.</p>');

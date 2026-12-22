/* Firebreak's dashboard: what's due, inspections on a phone, buildings and their equipment,
   deficiencies, reports and settings. On GitHub Pages (or with #demo) it runs a demo: the
   same code, with a made-up contractor and buildings, all in this tab. */
(function () {
  'use strict';
  var E = window.FirebreakEngine;
  if (location.hash.indexOf('#demo') === 0) { try { sessionStorage.setItem('firebreak-demo', '1'); } catch (e) { /* private mode */ } history.replaceState(null, '', location.pathname + '#/'); }
  var DEMO = location.hostname.endsWith('github.io') || location.protocol === 'file:' || (function () { try { return sessionStorage.getItem('firebreak-demo') === '1'; } catch (e) { return false; } })();
  var S = null, D = null;
  var ui = { busy: false, q: '', todo: false, open: null, report: null };
  var DUE = { overdue: 'Overdue', never: 'Not done yet', soon: 'Due soon', later: 'Later' };
  var RES = { pass: 'Passed', fail: 'Failed', na: 'Not applicable', partial: 'Started', missed: 'Not inspected' };
  var $ = function (id) { return document.getElementById(id); };
  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === undefined || v === null || v === false) return;
      if (k === 'text') n.textContent = v; else if (k === 'class') n.className = v; else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), v);
      else if (k === 'value') n.value = v; else if (k === 'checked' || k === 'disabled' || k === 'selected') n[k] = Boolean(v); else n.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c); });
    return n;
  }
  function toast(t) { var x = $('toast'); x.textContent = t; x.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(function () { x.hidden = true; }, 6500); }
  function head(title, acts) { return el('div', { class: 'head' }, [el('h1', { text: title }), el('div', { class: 'acts' }, acts || [])]); }
  function field(label, input, hint) { return el('label', {}, [label, hint ? el('span', { class: 'hint', text: hint }) : null, input]); }
  function sel(options, value) { return el('select', {}, options.map(function (o) { return el('option', { value: o[0], selected: o[0] === value, text: o[1] }); })); }
  function bOf(id) { return S.buildings.filter(function (b) { return b.id === id; })[0] || null; }
  function aOf(id) { return S.assets.filter(function (a) { return a.id === id; })[0] || null; }
  function cOf(id) { return S.clients.filter(function (c) { return c.id === id; })[0] || null; }
  function techs() { return S.technicians.filter(function (t) { return t.on; }).map(function (t) { return [t.id, t.name]; }); }
  function nice(d) { return d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-CA', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '–'; }
  function ago(iso) { if (!iso) return 'never'; var base = DEMO ? E.sim.DEMO_NOW : Date.now(); var s = Math.round((base - Date.parse(iso)) / 1000); if (s < 60) return 'just now'; if (s < 3600) return Math.round(s / 60) + ' min ago'; if (s < 86400) return Math.round(s / 3600) + ' h ago'; return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); }

  async function call(method, path, body) {
    var r;
    if (DEMO) {
      r = await E.core.dashboard(D, method, path, body || {});
      if (!r) r = { status: 404, data: { error: 'Not found.' } };
      r = JSON.parse(JSON.stringify(r));
    } else {
      var res = await fetch(path, { method: method, credentials: 'same-origin', headers: Object.assign({ 'X-Firebreak': '1' }, body !== undefined ? { 'Content-Type': 'application/json' } : {}), body: body === undefined ? undefined : JSON.stringify(body) });
      var data = {};
      try { data = await res.json(); } catch (e) { /* not JSON */ }
      if (res.status === 401) { showLogin(); throw new Error(data.error || 'Please sign in.'); }
      r = { status: res.status, data: data };
    }
    if (r.data.buildings) S = r.data;
    if (r.status >= 400) throw new Error(r.data.error || 'Something went wrong. Try again.');
    return r.data;
  }
  async function act(method, path, body, done) {
    if (ui.busy) return null;
    ui.busy = true;
    try { var r = await call(method, path, body); var msg = typeof done === 'function' ? done(r) : done || r.message; if (msg) toast(msg); return r; } catch (e) { toast(e.message); return null; } finally { ui.busy = false; render(); }
  }
  async function demoSetup() {
    var store = new E.store.Store({ now: function () { return E.sim.DEMO_NOW; } });
    D = await E.core.Firebreak.create({ store: store, now: function () { return E.sim.DEMO_NOW; }, publicUrl: '' });
    await E.sim.demoSetup(D);
    S = D.state();
  }

  function render() {
    if (!S) return;
    $('shell').hidden = false;
    $('demo-bar').hidden = !DEMO;
    var v = (location.hash.replace(/^#\/?/, '').split('?')[0] || 'due').split('/');
    document.querySelectorAll('[data-nav]').forEach(function (a) { a.classList.toggle('on', a.getAttribute('data-nav') === v[0]); });
    var main = $('main');
    var keep = document.activeElement && main.contains(document.activeElement) ? document.activeElement.id : null;
    main.textContent = '';
    var page = v[0] === 'inspect' ? (v[1] ? inspectPage(v[1]) : inspectList()) : v[0] === 'buildings' ? (v[1] ? buildingPage(v[1]) : buildingsPage()) : v[0] === 'assets' ? assetPage(v[1]) : v[0] === 'deficiencies' ? defsPage() : v[0] === 'reports' ? (v[1] ? reportPage(v[1]) : reportsPage()) : v[0] === 'settings' ? settingsPage() : v[0] === 'logs' ? logsPage() : duePage();
    main.appendChild(page);
    if (keep && $(keep)) $(keep).focus();
  }

  function startButton(building, visit) {
    var open = S.inspections.filter(function (i) { return i.building === building && i.visit === visit && i.status === 'open'; })[0];
    if (open) return el('a', { class: 'btn small primary', href: '#/inspect/' + open.id, text: 'Carry on' });
    return el('button', { class: 'btn small', type: 'button', text: 'Start', onclick: function () { var t = techs(); if (!t.length) { toast('Add a technician in Settings first.'); return; } act('POST', '/api/inspections', { building: building, visit: visit, tech: t[0][0] }).then(function (r) { if (r) location.hash = '#/inspect/' + r.inspection; }); } });
  }
  function duePage() {
    var rows = S.due.filter(function (d) { return d.status !== 'later'; });
    var open = S.inspections.filter(function (i) { return i.status === 'open'; });
    var defs = S.deficiencies.filter(function (d) { return d.status === 'open'; });
    var counts = { overdue: 0, soon: 0, never: 0 };
    rows.forEach(function (d) { counts[d.status]++; });
    return el('div', {}, [
      head('What\'s due', [el('span', { class: 'meta', text: 'Today is ' + nice(S.today) + '. "Soon" means in the next ' + S.settings.dueSoonDays + ' days.' })]),
      el('div', { class: 'figures card' }, [
        el('div', { class: counts.overdue ? 'hot' : '' }, [el('b', { text: String(counts.overdue) }), el('span', { text: 'Overdue' })]),
        el('div', {}, [el('b', { text: String(counts.soon + counts.never) }), el('span', { text: 'Due soon or not done yet' })]),
        el('div', {}, [el('b', { text: String(open.length) }), el('span', { text: 'Inspections under way' })]),
        el('div', { class: defs.some(function (d) { return d.severity === 'impairment'; }) ? 'hot' : '' }, [el('b', { text: String(defs.length) }), el('span', { text: 'Open deficiencies' })]),
      ]),
      open.length ? el('div', { class: 'card' }, [el('h2', { text: 'Under way' })].concat(open.map(function (i) { var b = bOf(i.building); return el('div', { class: 'line' }, [el('div', {}, [el('b', { text: S.visits[i.visit].label }), el('div', { class: 'meta', text: (b ? b.name : '') + ' · ' + (i.counts.total - i.counts.missed) + ' of ' + i.counts.total + ' done' })]), el('a', { class: 'btn small primary', href: '#/inspect/' + i.id, text: 'Carry on' })]); }))) : null,
      el('div', { class: 'card' }, [el('h2', { text: 'Coming up' })].concat(rows.length ? rows.map(function (d) {
        var b = bOf(d.building);
        return el('div', { class: 'line' }, [
          el('div', {}, [el('b', { text: d.label }), el('div', { class: 'meta', text: (b ? b.name : '') + ' · ' + (d.tags ? d.tags.join(', ') : d.assets + ' pieces of equipment') + (d.last ? ' · last done ' + nice(d.last) : '') })]),
          el('div', { class: 'acts' }, [el('span', { class: 'due ' + d.status, text: d.status === 'never' ? DUE.never : DUE[d.status] + ' · ' + nice(d.date) }), d.tags ? el('a', { class: 'btn small', href: '#/assets/' + d.assetIds[0], text: 'Log it' }) : startButton(d.building, d.what)]),
        ]);
      }) : [el('p', { class: 'meta', text: S.buildings.length ? 'Nothing due in the next ' + S.settings.dueSoonDays + ' days.' : 'Add a client and a building to start.' })])),
    ]);
  }

  function inspectList() {
    var b = el('select', {}, S.buildings.map(function (x) { return el('option', { value: x.id, text: x.name }); }));
    var v = sel(Object.keys(S.visits).map(function (k) { return [k, S.visits[k].label]; }));
    var t = sel(techs());
    var d = el('input', { type: 'date', value: S.today });
    var open = S.inspections.filter(function (i) { return i.status === 'open'; });
    return el('div', {}, [head('Inspections'),
      el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); act('POST', '/api/inspections', { building: b.value, visit: v.value, tech: t.value, date: d.value }).then(function (r) { if (r) location.hash = '#/inspect/' + r.inspection; }); } }, [
        el('h2', { text: 'Start an inspection' }),
        el('div', { class: 'two-col' }, [field('Building', b), field('Inspection', v)]),
        el('div', { class: 'two-col' }, [field('Technician', t), field('Date', d)]),
        el('div', {}, [el('button', { class: 'btn primary', type: 'submit', text: 'Start' })]),
      ]),
      el('div', { class: 'card' }, [el('h2', { text: 'Under way' })].concat(open.length ? open.map(function (i) { var bl = bOf(i.building); return el('div', { class: 'line' }, [el('div', {}, [el('b', { text: S.visits[i.visit].label }), el('div', { class: 'meta', text: (bl ? bl.name : '') + ' · started ' + nice(i.date) })]), el('a', { class: 'btn small primary', href: '#/inspect/' + i.id, text: 'Carry on' })]); }) : [el('p', { class: 'meta', text: 'None open.' })])),
    ]);
  }

  function inspectPage(id) {
    var i = S.inspections.filter(function (x) { return x.id === id; })[0];
    if (!i) return el('div', {}, [head('Inspection'), el('div', { class: 'card', text: 'This inspection isn\'t here any more.' })]);
    if (i.status === 'done') { location.hash = '#/reports/' + i.id; return el('div'); }
    var b = bOf(i.building), visit = S.visits[i.visit];
    var tech = S.technicians.filter(function (t) { return t.id === i.tech; })[0];
    var list = i.assets.map(aOf).filter(Boolean).filter(function (a) { var r = i.results[a.id]; return !ui.todo || !r || r.result === 'partial'; });
    var notes = el('textarea', { rows: 2, placeholder: 'Notes for the report (optional)' });
    var done = i.counts.total - i.counts.missed;
    return el('div', {}, [
      head(visit.label, [el('a', { class: 'btn', href: '#/buildings/' + i.building, text: b ? b.name : 'Building' })]),
      el('div', { class: 'card' }, [
        el('div', { class: 'row' }, [el('div', { class: 'meta', text: nice(i.date) + ' · ' + (tech ? tech.name : '') + ' · to ' + visit.basis }), el('label', { class: 'check' }, [el('input', { type: 'checkbox', checked: ui.todo, onchange: function () { ui.todo = !ui.todo; render(); } }), 'Show only what\'s left'])]),
        el('div', { class: 'progress' }, [el('i', { class: 'w' + Math.round((done / Math.max(i.counts.total, 1)) * 20) * 5 })]),
        el('p', { class: 'meta', text: done + ' of ' + i.counts.total + ' done · ' + i.counts.pass + ' passed · ' + i.counts.fail + ' failed' }),
      ]),
    ].concat(list.map(function (a) { return assetCheck(i, a, visit.types[a.type]); })).concat([
      el('div', { class: 'card stack' }, [
        el('h2', { text: 'Finish' }), notes,
        el('div', { class: 'acts' }, [
          el('button', { class: 'btn primary', type: 'button', text: 'Finish and make the report', onclick: function () {
            var missing = i.counts.missed;
            if (missing && !window.confirm(missing + ' pieces of equipment aren\'t done. Finish anyway? The report lists them as not inspected.')) return;
            act('POST', '/api/inspections/' + i.id + '/complete', { allowMissing: missing > 0, notes: notes.value }).then(function (r) { if (r) location.hash = '#/reports/' + i.id; });
          } }),
          el('button', { class: 'btn danger', type: 'button', text: 'Discard', onclick: function () { if (window.confirm('Discard this inspection and what\'s been recorded in it?')) act('DELETE', '/api/inspections/' + i.id).then(function (r) { if (r) location.hash = '#/'; }); } }),
        ]),
      ]),
    ]));
  }
  function assetCheck(i, a, items) {
    var r = i.results[a.id] || { items: items.map(function () { return null; }), note: '' };
    var pick = r.items.slice();
    var note = el('textarea', { rows: 2, value: r.note, placeholder: 'What\'s wrong (needed if anything fails)' });
    var imp = el('input', { type: 'checkbox', checked: r.severity === 'impairment' });
    var rowsEl = items.map(function (text, n) {
      var btns = [['pass', 'Pass'], ['fail', 'Fail'], ['na', 'N/A']].map(function (o) {
        return el('button', { type: 'button', class: 'seg ' + o[0] + (pick[n] === o[0] ? ' on' : ''), 'aria-pressed': pick[n] === o[0] ? 'true' : 'false', text: o[1], onclick: function (e) { pick[n] = o[0]; e.target.parentNode.querySelectorAll('.seg').forEach(function (x) { x.classList.toggle('on', x === e.target); x.setAttribute('aria-pressed', x === e.target ? 'true' : 'false'); }); } });
      });
      return el('div', { class: 'item' }, [el('span', { text: text }), el('div', { class: 'segs' }, btns)]);
    });
    var open = ui.open === a.id || r.result === 'partial';
    return el('div', { class: 'card check-card ' + (r.result || 'todo') }, [
      el('div', { class: 'row' }, [
        el('div', {}, [el('b', { text: a.tag + ' · ' + a.kind }), el('div', { class: 'meta', text: a.location + (a.made ? ' · made ' + a.made : '') })]),
        el('div', { class: 'acts' }, [r.result ? el('span', { class: 'res ' + r.result, text: RES[r.result] }) : null, el('button', { class: 'btn small primary', type: 'button', text: 'All pass', onclick: function () { act('POST', '/api/inspections/' + i.id + '/assets/' + a.id, { all: 'pass' }, a.tag + ': Passed'); } }), el('button', { class: 'btn small', type: 'button', text: open ? 'Close' : 'Check items', onclick: function () { ui.open = ui.open === a.id ? null : a.id; render(); } })]),
      ]),
      open ? el('div', { class: 'stack' }, rowsEl.concat([note, el('label', { class: 'check' }, [imp, 'This is an impairment (the system can\'t do its job)']), el('div', {}, [el('button', { class: 'btn primary', type: 'button', text: 'Save', onclick: function () { act('POST', '/api/inspections/' + i.id + '/assets/' + a.id, { items: pick, note: note.value, severity: imp.checked ? 'impairment' : 'deficiency' }, function (x) { ui.open = null; return a.tag + ': ' + RES[x.result.result]; }); } })])])) : null,
    ]);
  }

  function buildingsPage() {
    var c = sel(S.clients.map(function (x) { return [x.id, x.name]; }));
    var f = { name: el('input', { placeholder: 'Building name' }), address: el('input', { placeholder: 'Street address' }), city: el('input', { placeholder: 'City' }), province: sel(S.provinces.map(function (p) { return [p, p]; }), 'ON') };
    var cf = { name: el('input', { placeholder: 'Client name' }), contact: el('input', { placeholder: 'Contact person' }), email: el('input', { type: 'email', placeholder: 'Email' }), phone: el('input', { placeholder: 'Phone' }) };
    return el('div', {}, [head('Buildings'),
      el('div', { class: 'card' }, S.buildings.length ? S.buildings.map(function (b) {
        var n = S.assets.filter(function (a) { return a.building === b.id && !a.retired; }).length;
        var defs = S.deficiencies.filter(function (d) { return d.building === b.id && d.status === 'open'; }).length;
        var cl = cOf(b.client);
        return el('div', { class: 'line' }, [el('div', {}, [el('a', { href: '#/buildings/' + b.id, class: 'big', text: b.name }), el('div', { class: 'meta', text: [b.address, b.city, b.province].filter(Boolean).join(', ') + ' · ' + (cl ? cl.name : '') })]), el('div', { class: 'meta', text: n + ' pieces of equipment' + (defs ? ' · ' + defs + ' open deficiencies' : '') })]);
      }) : [el('p', { class: 'meta', text: 'No buildings yet.' })]),
      S.clients.length ? el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); act('POST', '/api/buildings', { client: c.value, name: f.name.value, address: f.address.value, city: f.city.value, province: f.province.value }).then(function (r) { if (r) location.hash = '#/buildings/' + r.building; }); } }, [
        el('h2', { text: 'Add a building' }), field('Client', c), f.name, el('div', { class: 'inline' }, [f.address, f.city, f.province]), el('div', {}, [el('button', { class: 'btn primary', type: 'submit', text: 'Add' })]),
      ]) : null,
      el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); act('POST', '/api/clients', { name: cf.name.value, contact: cf.contact.value, email: cf.email.value, phone: cf.phone.value }); } }, [
        el('h2', { text: 'Clients' }),
        S.clients.length ? el('ul', { class: 'plain' }, S.clients.map(function (x) { return el('li', {}, [el('b', { text: x.name }), x.contact ? ' · ' + x.contact : '', x.email ? ' · ' + x.email : '']); })) : null,
        el('div', { class: 'inline' }, [cf.name, cf.contact, cf.email, cf.phone]), el('div', {}, [el('button', { class: 'btn', type: 'submit', text: 'Add a client' })]),
      ]),
    ]);
  }

  function buildingPage(id) {
    var b = bOf(id);
    if (!b) return el('div', {}, [head('Building'), el('div', { class: 'card', text: 'This building isn\'t here any more.' })]);
    var assets = S.assets.filter(function (a) { return a.building === id; });
    var t = el('input', { id: 'filter', type: 'search', placeholder: 'Find by tag, kind or location', value: ui.q, oninput: function () { ui.q = t.value; render(); } });
    var q = ui.q.toLowerCase();
    var shown = assets.filter(function (a) { return !q || [a.tag, a.kind, a.location, S.types[a.type].label].join(' ').toLowerCase().indexOf(q) >= 0; });
    var af = { type: sel(Object.keys(S.types).map(function (k) { return [k, S.types[k].label]; })), kind: el('input', { placeholder: 'Kind, such as ABC dry chemical' }), location: el('input', { placeholder: 'Where, such as 3F east stair' }), made: el('input', { placeholder: 'Year made', class: 'w100' }) };
    var csv = el('textarea', { rows: 3, placeholder: 'type,kind,location,make,year\nextinguisher,ABC dry chemical,3F east stair,Amerex,2022' });
    var visits = Object.keys(S.visits).map(function (k) { return { k: k, box: el('input', { type: 'checkbox', checked: b.visits.indexOf(k) >= 0 }) }; });
    var finished = S.inspections.filter(function (i) { return i.building === id && i.status === 'done'; });
    var defs = S.deficiencies.filter(function (d) { return d.building === id && d.status === 'open'; });
    var cl = cOf(b.client);
    return el('div', {}, [
      head(b.name, [el('a', { class: 'btn', href: '#/buildings', text: 'All buildings' })]),
      el('div', { class: 'card' }, [el('p', { class: 'meta', text: [b.address, b.city, b.province].filter(Boolean).join(', ') + ' · ' + (cl ? cl.name + (cl.contact ? ', ' + cl.contact : '') : '') }), b.notes ? el('p', { class: 'pre', text: b.notes }) : null,
        el('div', { class: 'acts' }, b.visits.map(function (v) { return el('span', { class: 'chip' }, [S.visits[v].label, ' ', startButton(id, v)]); }))]),
      defs.length ? el('div', { class: 'card warn' }, [el('b', { text: defs.length + ' open ' + (defs.length === 1 ? 'deficiency' : 'deficiencies') }), ' · ', el('a', { href: '#/deficiencies', text: 'See them' })]) : null,
      el('div', { class: 'card' }, [el('div', { class: 'row' }, [el('h2', { text: 'Equipment (' + assets.filter(function (a) { return !a.retired; }).length + ')' }), t]),
        el('div', { class: 'table-wrap' }, [el('table', {}, [el('thead', {}, [el('tr', {}, ['Tag', 'Kind', 'Location', 'Last', ''].map(function (h) { return el('th', { text: h }); }))]),
          el('tbody', {}, shown.map(function (a) { var h = a.history[0]; return el('tr', { class: a.retired ? 'off' : '' }, [el('td', {}, [el('a', { href: '#/assets/' + a.id, text: a.tag })]), el('td', { text: a.kind }), el('td', { text: a.location }), el('td', { class: 'meta', text: h ? nice(h.date) + ' · ' + (h.kind === 'visit' ? RES[h.result] : S.services[h.service] ? S.services[h.service].label : h.service) : 'Nothing yet' }), el('td', { text: a.retired ? 'Out of service' : '' })]); }))])])]),
      el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); act('POST', '/api/assets', { building: id, type: af.type.value, kind: af.kind.value || undefined, location: af.location.value, made: af.made.value }); } }, [el('h2', { text: 'Add equipment' }), el('div', { class: 'inline' }, [af.type, af.kind, af.location, af.made]), el('p', { class: 'meta', text: 'Firebreak gives it the next tag, such as EX-0013, unless you write your own on the edit page.' }), el('div', {}, [el('button', { class: 'btn primary', type: 'submit', text: 'Add' })])]),
      el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); act('POST', '/api/buildings/' + id + '/import', { csv: csv.value }, function (r) { csv.value = ''; return r.message + (r.import.skipped.length ? ' ' + r.import.skipped.slice(0, 2).join(' ') : ''); }); } }, [el('h2', { text: 'Import equipment from a CSV' }), el('p', { class: 'meta', text: 'Columns: type, kind, location, and if you have them tag, make, model, size, serial and year (made).' }), csv, el('div', {}, [el('button', { class: 'btn', type: 'submit', text: 'Import' })])]),
      el('div', { class: 'card' }, [el('h2', { text: 'Records' })].concat(finished.length ? finished.map(function (i) { return el('div', { class: 'line' }, [el('div', {}, [el('a', { href: '#/reports/' + i.id, text: S.visits[i.visit].label }), el('div', { class: 'meta', text: nice(i.date) + ' · ' + i.completedBy.name + ' · ' + i.counts.pass + ' passed, ' + i.counts.fail + ' failed' })])]); }) : [el('p', { class: 'meta', text: 'No finished inspections yet.' })]).concat([
        el('div', { class: 'share' }, [el('p', { text: b.shareKey ? 'The client\'s records page is on. Anyone with the link can see this building\'s reports.' : 'Turn on a records page to give the client one link to every report for this building.' }), b.shareUrl && !DEMO ? el('code', { text: b.shareUrl }) : null, el('button', { class: 'btn small', type: 'button', text: b.shareKey ? 'Turn it off' : 'Turn on the records page', onclick: function () { act('POST', '/api/buildings/' + id + '/share', { on: !b.shareKey }); } })]),
      ])),
      el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); act('POST', '/api/buildings/' + id, { visits: visits.filter(function (v) { return v.box.checked; }).map(function (v) { return v.k; }) }); } }, [el('h2', { text: 'Inspections you do here' })].concat(visits.map(function (v) { return el('label', { class: 'check' }, [v.box, S.visits[v.k].label + ' (every ' + S.visits[v.k].months + ' months)']); })).concat([el('div', {}, [el('button', { class: 'btn', type: 'submit', text: 'Save' })])])),
    ]);
  }

  function assetPage(id) {
    var a = aOf(id);
    if (!a) return el('div', {}, [head('Equipment'), el('div', { class: 'card', text: 'This equipment isn\'t here any more.' })]);
    var f = { tag: el('input', { value: a.tag, class: 'w140' }), kind: sel(S.types[a.type].kinds.map(function (k) { return [k, k]; }).concat(S.types[a.type].kinds.indexOf(a.kind) < 0 ? [[a.kind, a.kind]] : []), a.kind), location: el('input', { value: a.location }), make: el('input', { value: a.make, placeholder: 'Make' }), model: el('input', { value: a.model, placeholder: 'Model' }), size: el('input', { value: a.size, placeholder: 'Size' }), serial: el('input', { value: a.serial, placeholder: 'Serial' }), made: el('input', { value: a.made, placeholder: 'Year made', class: 'w100' }) };
    var sv = sel((S.serviceFits[a.id] || []).map(function (k) { return [k, S.services[k].label]; })), tech = sel(techs()), date = el('input', { type: 'date', value: S.today }), note = el('input', { placeholder: 'Note' });
    return el('div', {}, [
      head(a.tag + ' · ' + a.kind, [el('a', { class: 'btn', href: '#/buildings/' + a.building, text: (bOf(a.building) || {}).name || 'Building' })]),
      a.retired ? el('div', { class: 'card warn', text: 'Out of service. Its history is kept.' }) : null,
      el('div', { class: 'two-col top' }, [
        el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); act('POST', '/api/assets/' + a.id, { tag: f.tag.value, kind: f.kind.value, location: f.location.value, make: f.make.value, model: f.model.value, size: f.size.value, serial: f.serial.value, made: f.made.value }); } }, [
          el('h2', { text: S.types[a.type].label }), el('div', { class: 'inline' }, [field('Tag', f.tag), field('Kind', f.kind)]), field('Location', f.location), el('div', { class: 'inline' }, [f.make, f.model, f.size, f.serial, f.made]),
          el('div', { class: 'acts' }, [el('button', { class: 'btn primary', type: 'submit', text: 'Save' }), !a.retired ? el('button', { class: 'btn danger', type: 'button', text: 'Take out of service', onclick: function () { if (window.confirm('Take ' + a.tag + ' out of service? It stays in the records.')) act('POST', '/api/assets/' + a.id + '/retire', {}); } }) : null]),
        ]),
        el('div', { class: 'stack' }, [
          !a.retired ? el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); act('POST', '/api/assets/' + a.id + '/service', { service: sv.value, tech: tech.value, date: date.value, note: note.value }); } }, [el('h2', { text: 'Log a service' }), el('div', { class: 'inline' }, [sv, tech, date]), note, el('div', {}, [el('button', { class: 'btn', type: 'submit', text: 'Add to history' })])]) : null,
          el('div', { class: 'card' }, [el('h2', { text: 'History' }), a.history.length ? el('ul', { class: 'hist' }, a.history.map(function (h) { return el('li', {}, [el('span', { class: 'meta', text: nice(h.date) }), el('div', {}, [el('b', { text: h.kind === 'visit' ? S.visits[h.visit].label + ': ' + RES[h.result] : S.services[h.service] ? S.services[h.service].label : 'Out of service' }), h.by ? ' · ' + h.by : '', h.note ? el('div', { class: 'meta', text: h.note }) : null])]); })) : el('p', { class: 'meta', text: 'Nothing yet.' })]),
        ]),
      ]),
    ]);
  }

  function defsPage() {
    var open = S.deficiencies.filter(function (d) { return d.status === 'open'; }), fixed = S.deficiencies.filter(function (d) { return d.status === 'fixed'; });
    var row = function (d) {
      var a = aOf(d.asset), b = bOf(d.building);
      var note = el('input', { placeholder: 'What was done' }), tech = sel(techs()), date = el('input', { type: 'date', value: S.today });
      return el('div', { class: 'card stack' + (d.severity === 'impairment' ? ' imp' : '') }, [
        el('div', { class: 'row' }, [el('div', {}, [el('b', { text: (a ? a.tag + ' · ' + a.location : '') }), el('div', { class: 'meta', text: (b ? b.name : '') + ' · found ' + nice(d.opened) })]), el('span', { class: 'res ' + (d.status === 'fixed' ? 'pass' : 'fail'), text: d.status === 'fixed' ? 'Fixed ' + nice(d.fixed) : d.severity === 'impairment' ? 'Impairment' : 'Open' })]),
        el('p', { text: d.items.join('; ') + '. ' + d.note }),
        d.status === 'fixed' ? el('p', { class: 'meta', text: d.fixedBy + ': ' + d.fixNote }) : el('form', { class: 'inline', onsubmit: function (e) { e.preventDefault(); act('POST', '/api/deficiencies/' + d.id + '/fix', { note: note.value, tech: tech.value, date: date.value }); } }, [note, tech, date, el('button', { class: 'btn small primary', type: 'submit', text: 'Mark fixed' })]),
      ]);
    };
    return el('div', {}, [head('Deficiencies'), el('p', { class: 'meta', text: 'Found in inspections. An impairment means the system can\'t do its job: tell the building owner at once, as your fire code requires.' })].concat(open.length ? open.map(row) : [el('div', { class: 'card', text: 'No open deficiencies.' })]).concat(fixed.length ? [el('h2', { class: 'sub', text: 'Fixed' })].concat(fixed.slice(0, 30).map(row)) : []));
  }

  function reportsPage() {
    var q = el('input', { id: 'rq', type: 'search', placeholder: 'Find a record by building, address, inspection, technician or date', value: ui.q, oninput: function () { ui.q = q.value; render(); } });
    var t = ui.q.toLowerCase();
    var list = S.inspections.filter(function (i) { return i.status === 'done'; }).filter(function (i) { var b = bOf(i.building) || {}; return !t || [b.name, b.address, b.city, S.visits[i.visit].label, i.completedBy.name, i.date].join(' ').toLowerCase().indexOf(t) >= 0; });
    return el('div', {}, [head('Reports'), el('div', { class: 'card' }, [q, el('div', { class: 'table-wrap' }, [el('table', {}, [el('thead', {}, [el('tr', {}, ['Date', 'Building', 'Inspection', 'By', 'Result'].map(function (h) { return el('th', { text: h }); }))]), el('tbody', {}, list.map(function (i) { var b = bOf(i.building) || {}; return el('tr', {}, [el('td', { text: nice(i.date) }), el('td', { text: b.name }), el('td', {}, [el('a', { href: '#/reports/' + i.id, text: S.visits[i.visit].label })]), el('td', { text: i.completedBy.name }), el('td', { text: i.counts.pass + ' passed, ' + i.counts.fail + ' failed' + (i.counts.missed ? ', ' + i.counts.missed + ' not inspected' : '') })]); }))])])])]);
  }
  function reportPage(id) {
    var i = S.inspections.filter(function (x) { return x.id === id; })[0];
    var box = el('div', { class: 'paper' });
    if (!i) return el('div', {}, [head('Report'), el('div', { class: 'card', text: 'This report isn\'t here.' })]);
    call('GET', '/api/inspections/' + id).then(function (r) { box.innerHTML = E.report.reportBody(r.report); }).catch(function (e) { box.textContent = e.message; });
    return el('div', {}, [head('Report', [i.reportUrl && !DEMO ? el('a', { class: 'btn primary', href: i.reportUrl, target: '_blank', rel: 'noopener', text: 'Open to print or send' }) : el('span', { class: 'meta', text: DEMO ? 'In your own Firebreak, each report has a link to send the client, or print as a PDF.' : '' })]), box]);
  }

  function settingsPage() {
    var s = S.settings;
    var f = { company: el('input', { value: s.company }), address: el('input', { value: s.address }), phone: el('input', { value: s.phone }), email: el('input', { value: s.email }), licence: el('input', { value: s.licence }), tz: sel([['America/St_Johns', 'Newfoundland'], ['America/Halifax', 'Atlantic'], ['America/Toronto', 'Eastern'], ['America/Winnipeg', 'Central'], ['America/Regina', 'Saskatchewan'], ['America/Edmonton', 'Mountain'], ['America/Vancouver', 'Pacific'], ['America/Whitehorse', 'Yukon']], s.tz), soon: el('input', { value: String(s.dueSoonDays), class: 'w100' }) };
    var months = Object.keys(S.visits).map(function (k) { return { k: k, input: el('input', { value: String(S.visits[k].months), class: 'w100', inputmode: 'numeric' }) }; });
    var tn = el('input', { placeholder: 'Name' }), tc = el('input', { placeholder: 'Certification, such as CFAA number (optional)' });
    return el('div', {}, [head('Settings'),
      el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); act('POST', '/api/settings', { company: f.company.value, address: f.address.value, phone: f.phone.value, email: f.email.value, licence: f.licence.value, tz: f.tz.value, dueSoonDays: Number(f.soon.value) }); } }, [
        el('h2', { text: 'Your company, on every report' }), el('div', { class: 'two-col' }, [field('Name', f.company), field('Address', f.address)]), el('div', { class: 'two-col' }, [field('Phone', f.phone), field('Email', f.email)]), el('div', { class: 'two-col' }, [field('Licence or registration', f.licence, 'Optional'), field('Time zone', f.tz)]), field('Due soon means within', f.soon, 'Days'),
        el('div', {}, [el('button', { class: 'btn primary', type: 'submit', text: 'Save' })]),
      ]),
      el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); var m = {}; months.forEach(function (x) { m[x.k] = Number(x.input.value); }); act('POST', '/api/settings', { months: m }); } }, [
        el('h2', { text: 'How often' }), el('p', { class: 'meta', text: 'Starting points, from the standards named. Check the code in force where each building is, and what the authority having jurisdiction asks for.' }),
      ].concat(months.map(function (x) { return el('div', { class: 'inline' }, [x.input, el('span', { text: 'months: ' + S.visits[x.k].label + ' (' + S.visits[x.k].basis + ')' })]); })).concat([el('div', {}, [el('button', { class: 'btn', type: 'submit', text: 'Save' })])])),
      el('form', { class: 'card stack', onsubmit: function (e) { e.preventDefault(); act('POST', '/api/technicians', { name: tn.value, cert: tc.value }); } }, [
        el('h2', { text: 'Technicians' }),
        el('ul', { class: 'plain' }, S.technicians.map(function (t) { return el('li', { class: t.on ? '' : 'off' }, [el('b', { text: t.name }), t.cert ? ' · ' + t.cert : '', ' ', el('button', { class: 'btn small', type: 'button', text: t.on ? 'Remove from the list' : 'Add back', onclick: function () { act('POST', '/api/technicians/' + t.id, { on: !t.on }); } })]); })),
        el('div', { class: 'inline' }, [tn, tc, el('button', { class: 'btn', type: 'submit', text: 'Add' })]),
      ]),
    ]);
  }
  function logsPage() {
    return el('div', {}, [head('Logs'), el('div', { class: 'card table-wrap' }, [S.logs.length ? el('table', {}, [el('tbody', {}, S.logs.map(function (l) { return el('tr', {}, [el('td', { class: 'meta', text: ago(l.at) }), el('td', { text: l.text })]); }))]) : el('p', { class: 'meta', text: 'Nothing yet.' })])]);
  }

  function showLogin() { $('shell').hidden = true; $('login').hidden = false; $('login-password').focus(); }
  $('login-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var res = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Firebreak': '1' }, body: JSON.stringify({ password: $('login-password').value }) });
    var data = await res.json().catch(function () { return {}; });
    if (!res.ok) { $('login-error').textContent = data.error || 'That didn\'t work.'; return; }
    $('login').hidden = true;
    start();
  });
  window.addEventListener('hashchange', function () { ui.q = ''; ui.open = null; render(); $('main').focus(); });
  async function start() {
    try { if (DEMO) await demoSetup(); else await call('GET', '/api/state'); render(); } catch (e) { if (!$('login').hidden) return; toast(e.message); }
  }
  start();
})();

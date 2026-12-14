// PetPortal UI: talks to the API gateway (backend on Render, database on Supabase).
const app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const icon = id => `<svg class="ic" aria-hidden="true"><use href="#i-${id}"/></svg>`;
const slug = s => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const now = () => new Date().toLocaleTimeString('en-GB');

// ---------- guilloche artwork (the seal and the document border) ----------
function rings(size = 112, n = 22, count = 5) {
  const c = size / 2;
  let paths = '';
  for (let k = 0; k < count; k++) {
    const A = c * 0.62 + k * c * 0.065, B = c * 0.06, ph = (k * Math.PI) / n;
    let d = '';
    for (let i = 0; i <= 720; i++) {
      const t = (i / 720) * 2 * Math.PI, r = A + B * Math.cos(n * t + ph);
      d += (i ? 'L' : 'M') + (c + r * Math.cos(t)).toFixed(2) + ' ' + (c + r * Math.sin(t)).toFixed(2);
    }
    paths += `<path d="${d}"/>`;
  }
  return `<svg viewBox="0 0 ${size} ${size}" fill="none" stroke="currentColor" stroke-width="0.9" aria-hidden="true"><circle cx="${c}" cy="${c}" r="${c * 0.97}" stroke-width="1.6"/><circle cx="${c}" cy="${c}" r="${c * 0.57}"/>${paths}</svg>`;
}
function wave(color) {
  const p = (y, ph) => { let d = ''; for (let x = 0; x <= 24; x++) d += (x ? 'L' : 'M') + x + ' ' + (y + 1.6 * Math.sin((x / 24) * 2 * Math.PI + ph)).toFixed(2); return d; };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="6"><g fill="none" stroke="${color}" stroke-width=".7" opacity=".75"><path d="${p(3, 0)}"/><path d="${p(3, Math.PI)}"/></g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
document.documentElement.style.setProperty('--wave', wave('#2a5a4a'));
document.documentElement.style.setProperty('--wave-red', wave('#c0412a'));
document.querySelector('[data-seal="mini"]').innerHTML = rings(112, 18, 3);
const seal = (text, tone = '', extra = '') => `<div class="seal ${tone ? 'seal--' + tone : ''} ${extra}">${rings()}<span class="seal__text">${text}</span></div>`;

// ---------- backend ----------
// Backend address comes from the link (?api=https://....trycloudflare.com) and is remembered.
const apiParam = new URLSearchParams(location.search).get('api');
if (apiParam) localStorage.setItem('pp-api', apiParam);
const API = (localStorage.getItem('pp-api') || 'http://localhost:7860').replace(/\/+$/, '') + '/api/v1';
const ACCOUNTS = { public: 'public@example.test', staff: 'shelter@example.test', vet: 'medical@example.test' };
const tokens = {};
async function login(role) {
  const r = await fetch(API + '/core/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: ACCOUNTS[role], password: 'DemoPassword123!' }) });
  if (!r.ok) throw new Error('Could not sign in as ' + role);
  return (await r.json()).token;
}
async function api(path, { method = 'GET', body, role, headers = {} } = {}, retry = true) {
  const h = { ...headers };
  if (body) h['Content-Type'] = 'application/json';
  if (role) h.Authorization = 'Bearer ' + (tokens[role] ??= await login(role));
  const res = await fetch(API + path, { method, headers: h, body: body && JSON.stringify(body) });
  const data = await res.json().catch(() => null);
  if (res.status === 401 && role && retry) { delete tokens[role]; return api(path, { method, body, role, headers }, false); }
  if (!res.ok) throw Object.assign(new Error(data?.message || `Request failed (${res.status})`), { status: res.status, code: data?.code });
  return data;
}
const FIELDS = { dog: [], cat: [] }, SPECIES = {};
let PETS = [];
const toField = f => ({ id: f.id, key: f.key, label: f.label, type: { bool: 'yesno', enum: 'choice' }[f.type] || f.type, options: f.options || [], filter: f.filterable, on: 'Stored in database' });
const toPet = a => { const v = a.attributes || {}; return { id: a.id, name: a.name, species: (a.species_name || '').toLowerCase(), breed: v.breed || '', age: v.age || '', sex: v.sex || '', shelter: v.shelter || 'Demo City Animal Shelter', serial: v.serial || a.id.slice(0, 8), img: v.img || 'https://images.dog.ceo/breeds/terrier-norfolk/n02094114_1505.jpg', intake: v.intake || new Date(a.created_at).toLocaleDateString('en-GB'), cleared: a.is_cleared, status: a.status, until: v.until || 'six months from clearance', vals: v }; };
async function loadData() {
  const species = await api('/core/species');
  for (const sp of species) {
    const k = sp.name.toLowerCase(); if (!FIELDS[k]) continue;
    SPECIES[k] = sp.id;
    const schema = await api(`/core/species/${sp.id}/schema`);
    FIELDS[k] = (schema.fields || schema).filter(f => f.active !== false && f.key !== 'breed').map(toField);
  }
  const res = await Promise.all(['Dog', 'Cat'].map(n => api('/core/animals?species=' + n)));
  PETS = res.flatMap(r => r.animals).map(toPet);
}
const ready = loadData();
const ACCESS = [];
const ROLES = { public: 'Adopter (public)', staff: 'Shelter staff', vet: 'Vet' };
const state = { role: localStorage.getItem('pp-role') || 'public', species: 'all', q: '', f: {}, fieldStart: null, fieldDone: null, tab: 'dog', serialN: 2302, logN: 5531 };

const fieldsFor = sp => (sp === 'all' ? [...FIELDS.dog, ...FIELDS.cat].filter((f, i, a) => a.findIndex(x => x.key === f.key) === i) : FIELDS[sp] || []).filter(f => !f.hidden);
const valOf = (pet, key) => pet.vals[key];
const show = (f, v) => v === undefined ? '<span class="hint">Not recorded yet</span>' : f.type === 'yesno' ? (v ? 'Yes' : 'No') : esc(v);

function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), 3800);
}

// ---------- role switcher + router ----------
const roleSel = document.getElementById('role');
function setRole(r) { if (!ROLES[r]) return; state.role = r; roleSel.value = r; localStorage.setItem('pp-role', r); }
roleSel.addEventListener('change', () => { setRole(roleSel.value); route(); });

let map = null, tick = null;
async function route() {
  if (!PETS.length) {
    app.innerHTML = '<div class="empty"><strong>Loading from the server…</strong>The free server sleeps when idle, so the first load can take up to a minute.</div>';
    try { await ready; } catch (e) { app.innerHTML = `<div class="empty"><strong>Could not reach the server</strong>${esc(e.message)}. Refresh in a minute.</div>`; return; }
  }
  const [path, qs] = location.hash.slice(1).split('?');
  const q = new URLSearchParams(qs || '');
  if (q.get('role')) setRole(q.get('role'));
  roleSel.value = state.role;
  const parts = (path || '/pets').split('/').filter(Boolean);
  const page = { pet: 'pets', pets: 'pets', staff: 'staff', medical: 'medical' }[parts[0]] || '';
  document.querySelectorAll('[data-nav]').forEach(a => a.dataset.nav === page ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  if (map) { map.remove(); map = null; }
  clearInterval(tick);
  const view = { pet: () => viewPet(parts[1], q), staff: () => viewFields(q), medical: () => viewMedical(parts[1] || PETS[0].id), sos: () => viewSos(q) }[parts[0]] || viewPets;
  view();
  window.scrollTo(0, 0);
}
window.addEventListener('hashchange', route);

// ---------- adoption directory ----------
function viewPets() {
  app.innerHTML = `
    <div class="head"><div><h1>Pets looking for a home</h1><p>Every pet here is checked by a shelter vet before adoption. Filter by the traits shelter staff record for each species.</p></div></div>
    <div class="dir">
      <aside class="filters" aria-label="Filters">
        <div class="search">${icon('search')}<input id="q" type="search" placeholder="Name or breed" value="${esc(state.q)}" aria-label="Search by name or breed"></div>
        <fieldset><legend>Species</legend>
          <div class="seg" role="group">${['all', 'dog', 'cat'].map(s => `<button type="button" data-sp="${s}" aria-pressed="${state.species === s}">${{ all: 'All', dog: 'Dogs', cat: 'Cats' }[s]}</button>`).join('')}</div>
        </fieldset>
        <fieldset id="cf"></fieldset>
      </aside>
      <section aria-label="Results"><p class="count" id="count"></p><div id="grid"></div></section>
    </div>`;
  app.querySelector('#q').addEventListener('input', e => { state.q = e.target.value; grid(); });
  app.querySelectorAll('[data-sp]').forEach(b => b.addEventListener('click', () => {
    state.species = b.dataset.sp; state.f = {};
    app.querySelectorAll('[data-sp]').forEach(x => x.setAttribute('aria-pressed', x === b));
    customFilters(); grid();
  }));
  customFilters(); grid();
}
function customFilters() {
  const box = app.querySelector('#cf');
  const fs = fieldsFor(state.species).filter(f => f.filter && (f.type === 'yesno' || f.type === 'choice'));
  box.innerHTML = `<legend>Traits</legend>` + fs.map(f => f.type === 'yesno'
    ? `<label class="check"><input type="checkbox" data-f="${f.key}" ${state.f[f.key] ? 'checked' : ''}>${esc(f.label)}</label>`
    : `<label class="field">${esc(f.label)}<select data-f="${f.key}"><option value="">Any</option>${f.options.map(o => `<option ${state.f[f.key] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`).join('');
  box.querySelectorAll('[data-f]').forEach(el => el.addEventListener('change', () => {
    state.f[el.dataset.f] = el.type === 'checkbox' ? el.checked : el.value; grid();
  }));
}
function grid() {
  const q = state.q.toLowerCase();
  const list = PETS.filter(p => (state.species === 'all' || p.species === state.species)
    && (!q || (p.name + ' ' + p.breed).toLowerCase().includes(q))
    && Object.entries(state.f).every(([k, v]) => !v || valOf(p, k) === (v === true ? true : v)));
  app.querySelector('#count').textContent = `${list.length} ${list.length === 1 ? 'pet matches' : 'pets match'}`;
  app.querySelector('#grid').innerHTML = list.length ? `<div class="grid">${list.map(card).join('')}</div>`
    : `<div class="empty"><strong>No pets match these filters</strong>Try removing a trait. New pets arrive every week.</div>`;
}
function card(p) {
  const chips = fieldsFor(p.species).map(f => {
    const v = valOf(p, f.key);
    return f.type === 'yesno' ? (v ? f.label : '') : v ? `${f.label}: ${v}` : '';
  }).filter(Boolean).slice(0, 3);
  return `<a class="pet" href="#/pet/${p.id}">
    <img src="${p.img}" alt="${esc(p.name)}, ${esc(p.breed)}" loading="lazy" width="400" height="300">
    <div class="pet__body">
      <div class="pet__name"><strong>${esc(p.name)}</strong><span class="serial">${p.serial}</span></div>
      <span class="pet__meta">${esc(p.breed)} · ${p.age} · ${p.sex}</span>
      <div class="chips">${chips.map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>
      ${p.status !== 'AVAILABLE' ? `<span class="status status--wait">${icon('alert')}Reserved, application pending</span>` : p.cleared ? `<span class="status status--ok">${icon('check')}Health cleared</span>` : `<span class="status status--wait">${icon('alert')}Vet check pending</span>`}
    </div></a>`;
}

// ---------- pet profile + adoption application ----------
function viewPet(id, q) {
  const p = PETS.find(x => x.id === id);
  if (!p) { app.innerHTML = `<div class="empty"><strong>We couldn't find that pet</strong><a href="#/pets">Back to all pets</a></div>`; return; }
  const fs = fieldsFor(p.species);
  app.innerHTML = `
    <a class="back" href="#/pets">${icon('back')}All pets</a>
    <div class="profile">
      <div class="profile__photo"><img src="${p.img}" alt="${esc(p.name)}, ${esc(p.breed)}"><p>Living at ${esc(p.shelter)} since ${p.intake}.</p></div>
      <article class="doc">
        <div class="doc__top">
          <div><h1>${esc(p.name)}</h1><span class="serial">Adoption record ${p.serial}</span></div>
          ${p.cleared ? seal('Health<br>cleared') : seal('Check<br>pending', 'wait')}
        </div>
        <dl class="rows">
          <dt>Species</dt><dd>${p.species === 'dog' ? 'Dog' : 'Cat'}, ${esc(p.breed)}</dd>
          <dt>Age</dt><dd>${p.age}</dd><dt>Sex</dt><dd>${p.sex}</dd>
          <dt>Shelter</dt><dd>${esc(p.shelter)}</dd>
          <dt>Health clearance</dt><dd>${p.cleared ? `Cleared by a vet, valid until ${p.until}` : 'Waiting for a vet check'}</dd>
        </dl>
        <h3>${p.species === 'dog' ? 'Dog' : 'Cat'} traits recorded by shelter staff</h3>
        <dl class="rows">${fs.map(f => `<dt>${esc(f.label)}</dt><dd>${show(f, valOf(p, f.key))}</dd>`).join('')}</dl>
        <div class="actions" id="actions">
          ${p.status === 'AVAILABLE' ? `<button class="btn" id="apply" ${p.cleared ? '' : 'disabled'}>Apply to adopt ${esc(p.name)}</button>` : `<span class="status status--wait">${icon('alert')}Reserved: an adoption application is pending</span>`}
          ${state.role === 'vet' ? `<a class="btn btn--ghost" href="#/medical/${p.id}">${icon('lock')}Medical records</a>` : ''}
        </div>
        ${p.cleared ? '' : '<p class="hint" style="margin-top:8px">Applications open once a vet clears this pet.</p>'}
        <div id="applyArea"></div>
      </article>
    </div>`;
  const area = app.querySelector('#applyArea');
  let appId = 'PP-APP-demo';
  const done = () => {
    app.querySelector('#actions').remove();
    area.innerHTML = `<div class="receipt">${seal('Pending', 'wait', 'is-new')}<div>
      <p><strong>Application ${esc(appId)} received</strong></p>
      <p>Status: Pending. ${esc(p.shelter)} will review it and email you within 3 days.</p>
      <p class="hint">Submitted ${now()} as ${ROLES[state.role]}.</p></div></div>`;
  };
  if (q.get('demo') === 'applied') return done();
  app.querySelector('#apply')?.addEventListener('click', () => {
    app.querySelector('#apply').hidden = true;
    area.innerHTML = `<form class="apply form" novalidate>
      <h3 style="margin:0">Your application for ${esc(p.name)}</h3>
      <div class="two">
        <label class="field">Home<select required><option value="">Choose one</option><option>Apartment</option><option>House with garden</option><option>Farm</option></select></label>
        <label class="field">Other pets at home<input placeholder="e.g. one cat, 4 years"></label>
      </div>
      <label class="field">Why ${esc(p.name)}?<textarea rows="3" required placeholder="Tell the shelter about your daily routine and who lives with you"></textarea></label>
      <label class="check"><input type="checkbox" required>I agree to a home visit before adoption</label>
      <p class="hint" id="err" role="alert"></p>
      <div><button class="btn">Send application</button></div></form>`;
    const form = area.querySelector('form');
    form.addEventListener('submit', async e => {
      e.preventDefault();
      if (!form.checkValidity()) { form.querySelector('#err').textContent = 'Fill in your home, your reason, and tick the home-visit box.'; form.querySelector(':invalid').focus(); return; }
      const [home, other, why] = [...form.querySelectorAll('select, input:not([type=checkbox]), textarea')].map(x => x.value);
      try {
        const r = await api('/core/applications', { method: 'POST', role: state.role, body: { animalId: p.id, answers: { home, otherPets: other, why } } });
        appId = 'APP-' + r.id.slice(0, 8).toUpperCase();
      } catch (err) { form.querySelector('#err').textContent = `The server refused this (${err.status}): ${err.message}. Only the Adopter role can apply.`; return; }
      p.status = 'PENDING'; done(); toast('Application saved in the database. This pet is now reserved.');
    });
    form.querySelector('select').focus();
  });
}

// ---------- staff: species fields (QAS-1) ----------
function viewFields(q) {
  if (state.role !== 'staff') {
    app.innerHTML = `<div class="denied"><div class="panel"><h1 style="font-size:1.3rem">Species fields are for shelter staff</h1>
      <p style="margin-top:8px">You are signed in as ${ROLES[state.role]}. This prototype lets you switch: choose <strong>Shelter staff</strong> in the top bar.</p></div></div>`;
    return;
  }
  state.fieldStart ??= Date.now();
  const demo = q.get('demo') === 'added';
  if (demo && !FIELDS.dog.some(f => f.key === 'good-with-cats')) {
    FIELDS.dog.push({ key: 'good-with-cats', label: 'Good with cats', type: 'yesno', filter: true, by: 'You', on: 'Today', fresh: true });
    state.tab = 'dog';
  }
  app.innerHTML = `
    <div class="head"><div><h1>Species fields</h1><p>Add a trait to a species and it appears on every profile form and in the adopters' filters straight away. No programmer and no restart needed.</p></div></div>
    <div class="split">
      <div>
        <section class="panel">
          <div class="tabs" role="tablist">${['dog', 'cat'].map(s => `<button role="tab" data-tab="${s}" aria-selected="${state.tab === s}">${s === 'dog' ? 'Dogs' : 'Cats'}</button>`).join('')}</div>
          <div class="clock" id="clock"></div>
          <table><thead><tr><th>Field</th><th>Type</th><th>Adopters can filter</th><th>Added</th><th></th></tr></thead><tbody id="rows"></tbody></table>
        </section>
        <section class="panel">
          <h2>Add a field</h2>
          <form class="form" id="add" novalidate>
            <div class="two">
              <label class="field">Field name<input id="fLabel" required placeholder="e.g. Good with cats" maxlength="40"></label>
              <label class="field">Answer type<select id="fType"><option value="yesno">Yes / No</option><option value="choice">Pick from a list</option><option value="number">Number</option><option value="text">Short text</option></select></label>
            </div>
            <label class="field" id="optsWrap" hidden>List options<input id="fOpts" placeholder="Separate with commas, e.g. Small, Medium, Large"></label>
            <label class="check"><input type="checkbox" id="fFilter" checked>Adopters can filter by this field</label>
            <p class="hint" id="fErr" role="alert"></p>
            <div><button class="btn">${icon('plus')}Add field</button></div>
          </form>
        </section>
      </div>
      <aside class="panel"><h2 id="pvTitle"></h2><p class="hint" style="margin:-8px 0 14px">The form shelter staff fill in for each new animal.</p><div class="preview" id="preview"></div></aside>
    </div>`;
  const rows = () => {
    const list = FIELDS[state.tab];
    app.querySelector('#rows').innerHTML = list.map((f, i) => `<tr class="${f.fresh ? 'is-new' : ''} ${f.hidden ? 'is-hidden' : ''}">
      <td><strong>${esc(f.label)}</strong>${f.hidden ? ' <span class="tag">Hidden</span>' : ''}</td>
      <td>${{ yesno: 'Yes / No', choice: 'List', number: 'Number', text: 'Text' }[f.type]}</td>
      <td>${f.filter ? '<span class="tag tag--ok">Yes</span>' : '<span class="tag">No</span>'}</td>
      <td class="hint">${esc(f.on)}</td>
      <td><button class="linkbtn" data-hide="${i}">${f.hidden ? 'Show' : 'Hide'}</button></td></tr>`).join('');
    app.querySelectorAll('[data-hide]').forEach(b => b.addEventListener('click', () => {
      const f = FIELDS[state.tab][b.dataset.hide]; f.hidden = !f.hidden;
      toast(f.hidden ? `"${f.label}" is hidden. Old profiles keep their answers.` : `"${f.label}" is visible again.`); rows(); preview();
    }));
    requestAnimationFrame(() => list.forEach(f => delete f.fresh));
  };
  const preview = () => {
    app.querySelector('#pvTitle').textContent = `New ${state.tab} profile`;
    app.querySelector('#preview').innerHTML = `<label class="field">Name<input placeholder="Pet name"></label>` + fieldsFor(state.tab).map(f =>
      f.type === 'yesno' ? `<label class="check"><input type="checkbox">${esc(f.label)}</label>`
        : f.type === 'choice' ? `<label class="field">${esc(f.label)}<select><option>Choose</option>${f.options.map(o => `<option>${esc(o)}</option>`).join('')}</select></label>`
          : `<label class="field">${esc(f.label)}<input type="${f.type === 'number' ? 'number' : 'text'}"></label>`).join('');
  };
  const fmt = ms => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
  const clock = () => {
    app.querySelector('#clock').innerHTML = state.fieldDone != null
      ? `<span>New field live after</span><strong>${fmt(state.fieldDone)}</strong><span class="tag tag--ok">Target under 5:00 met</span>`
      : `<span>Time on this task</span><strong>${fmt(Date.now() - state.fieldStart)}</strong><span class="hint">Target: a new field live in under 5 minutes (QAS-1)</span>`;
  };
  app.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => {
    state.tab = b.dataset.tab; app.querySelectorAll('[data-tab]').forEach(x => x.setAttribute('aria-selected', x === b)); rows(); preview();
  }));
  const type = app.querySelector('#fType');
  type.addEventListener('change', () => { app.querySelector('#optsWrap').hidden = type.value !== 'choice'; });
  app.querySelector('#add').addEventListener('submit', async e => {
    e.preventDefault();
    const label = app.querySelector('#fLabel').value.trim(), err = app.querySelector('#fErr');
    const opts = app.querySelector('#fOpts').value.split(',').map(s => s.trim()).filter(Boolean);
    if (!label) { err.textContent = 'Give the field a name first.'; return app.querySelector('#fLabel').focus(); }
    if (FIELDS[state.tab].some(f => slug(f.label) === slug(label))) { err.textContent = `"${label}" already exists for this species.`; return; }
    if (type.value === 'choice' && opts.length < 2) { err.textContent = 'A list needs at least two options.'; return; }
    err.textContent = '';
    const key = slug(label).replace(/-/g, '_').replace(/^[^a-z]+/, '') || 'field';
    try {
      const f = await api(`/core/species/${SPECIES[state.tab]}/fields`, { method: 'POST', role: 'staff', body: { key, label, type: { yesno: 'bool', choice: 'enum' }[type.value] || type.value, ...(type.value === 'choice' ? { options: opts } : {}), filterable: app.querySelector('#fFilter').checked } });
      FIELDS[state.tab].push({ ...toField(f), on: 'Just now, by you', fresh: true });
    } catch (ex) { err.textContent = `Server said: ${ex.message}`; return; }
    state.fieldDone ??= Date.now() - state.fieldStart;
    e.target.reset(); app.querySelector('#optsWrap').hidden = true;
    rows(); preview(); clock();
    toast(`"${label}" is saved in the database. Adopters can filter by it now.`);
  });
  rows(); preview(); clock();
  tick = setInterval(clock, 1000);
}

// ---------- medical records (QAS-3) ----------
const fmtDate = d => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
async function viewMedical(id) {
  const p = PETS.find(x => x.id === id) || PETS[0];
  const path = `/medical/animals/${p.id}/records`;
  app.innerHTML = '<div class="empty"><strong>Asking the medical service…</strong></div>';
  let data;
  try { data = await api(path, { role: state.role }); }
  catch (e) {
    const entry = { when: 'Today ' + now(), who: `You (${ROLES[state.role].toLowerCase()})`, result: 'DENIED' };
    ACCESS.unshift(entry);
    app.innerHTML = `<div class="denied"><article class="doc">
      <div class="denied__top">${seal('Access<br>denied', 'red', 'is-new')}
        <div><h1>Medical records are for vets only</h1><p style="margin-top:6px">You are signed in as ${ROLES[state.role]}. The gateway answered ${e.status || ''} (${esc(e.message)}) and sent no medical data.</p></div></div>
      <div class="logline"><strong>This attempt was logged in the database.</strong><br>${entry.when} · role ${state.role.toUpperCase()} · GET /api/v1${path} · DENIED</div>
      <div class="actions" style="margin-top:0"><a class="btn btn--ghost" href="#/pet/${p.id}">${icon('back')}Back to ${esc(p.name)}</a></div>
      <p class="hint">Choose Vet in the top bar to see the records.</p>
    </article></div>`;
    return;
  }
  ACCESS.unshift({ when: 'Today ' + now(), who: 'You (vet)', result: 'ALLOWED' });
  app.innerHTML = `
    <a class="back" href="#/pet/${p.id}">${icon('back')}${esc(p.name)}'s profile</a>
    <div class="head"><div><h1>${esc(p.name)} · medical record</h1><p>${icon('lock')} Medical service. Only vets can read this page, and every visit is logged.</p></div></div>
    <div class="split">
      <div>
        <article class="doc">
          <div class="doc__top"><div><h2>${esc(p.breed)}, ${esc(p.age)}</h2><span class="serial">Animal ${esc(p.serial)} · ${esc(p.shelter)}</span></div><div id="sealBox"></div></div>
          <table><thead><tr><th>Date</th><th>Type</th><th>Details</th><th>Entry</th></tr></thead><tbody id="recs"></tbody></table>
        </article>
      </div>
      <div>
        <section class="panel"><h2>Add to the record</h2>
          <form class="form" id="addRec" novalidate>
            <div class="two">
              <label class="field">Type<select id="rType"><option value="VACCINATION">Vaccination</option><option value="TREATMENT">Treatment</option><option value="CLEARANCE">Health clearance</option></select></label>
              <label class="field">Date<input id="rDate" type="date"></label>
            </div>
            <label class="field">Details<input id="rDetails" required placeholder="e.g. Rabies, 1-year vaccine"></label>
            <p class="hint" id="rErr" role="alert"></p>
            <div><button class="btn">${icon('plus')}Save entry</button></div>
          </form>
        </section>
        <section class="panel"><h2>Access log (this visit)</h2><table><tbody id="log"></tbody></table></section>
      </div>
    </div>`;
  const today = () => new Date().toISOString().slice(0, 10);
  app.querySelector('#rDate').value = today();
  const draw = () => {
    const c = data.latestClearance;
    if (c) { p.cleared = c.cleared; p.until = fmtDate(c.valid_until); }
    app.querySelector('#sealBox').innerHTML = p.cleared ? seal('Health<br>cleared') : seal('Check<br>pending', 'wait');
    const recs = [...data.records].sort((x, y) => x.record_date.localeCompare(y.record_date));
    app.querySelector('#recs').innerHTML = recs.map(r => `<tr><td class="nw">${fmtDate(r.record_date)}</td><td>${esc(r.type[0] + r.type.slice(1).toLowerCase())}</td><td>${esc(r.details)}</td><td class="serial">${r.id.slice(0, 8)}</td></tr>`).join('')
      + (c ? `<tr><td class="nw">${fmtDate(c.issued_at)}</td><td><span class="tag tag--ok">Clearance</span></td><td>${c.cleared ? 'Fit for adoption' : 'Not cleared'}, valid until ${fmtDate(c.valid_until)}</td><td></td></tr>` : '');
    app.querySelector('#log').innerHTML = ACCESS.slice(0, 5).map(a => `<tr><td class="hint">${esc(a.when)}</td><td>${esc(a.who)}</td><td><span class="tag ${a.result === 'ALLOWED' ? 'tag--ok' : 'tag--no'}">${a.result}</span></td></tr>`).join('');
  };
  app.querySelector('#addRec').addEventListener('submit', async e => {
    e.preventDefault();
    const err = app.querySelector('#rErr');
    const details = app.querySelector('#rDetails').value.trim(), type = app.querySelector('#rType').value;
    if (!details) { err.textContent = 'Write what was given or done.'; return app.querySelector('#rDetails').focus(); }
    const recordDate = app.querySelector('#rDate').value || today();
    const until = new Date(recordDate); until.setMonth(until.getMonth() + 6);
    const body = type === 'CLEARANCE'
      ? { type: 'NOTE', details, recordDate, clearance: { cleared: true, validUntil: until.toISOString().slice(0, 10) } }
      : { type, details, recordDate };
    try { await api(path, { method: 'POST', role: 'vet', body }); data = await api(path, { role: 'vet' }); }
    catch (ex) { err.textContent = `Server said: ${ex.message}`; return; }
    e.target.reset(); app.querySelector('#rDate').value = today(); err.textContent = '';
    draw();
    toast(type === 'CLEARANCE' ? 'Clearance saved. The adoption profile now shows "Health cleared".' : `Saved to ${p.name}'s record.`);
  });
  draw();
}

// ---------- SOS report (QAS-5) ----------
const CENTER = [30.05, 31.24];
function viewSos(q) {
  app.innerHTML = `
    <div class="head"><div><h1>Report an animal in danger</h1><p>Drop a pin where the animal is. You don't need an account. Nearby shelters see the report as soon as it is saved.</p></div></div>
    <div class="sos">
      <div><div id="map" role="application" aria-label="Map. Click to drop a pin where the animal is."></div>
        <div class="mapnote">${icon('pin')}<span id="pinText">No pin yet. Click the map or use your location.</span></div></div>
      <div id="sosSide"></div>
    </div>`;
  let pin = null, marker = null, reportId = 'demo';
  const idemKey = crypto.randomUUID();
  const setPin = ll => {
    pin = ll;
    app.querySelector('#pinText').textContent = `Pin at ${ll[0].toFixed(4)}, ${ll[1].toFixed(4)}`;
    if (map) { marker ? marker.setLatLng(ll) : (marker = L.marker(ll, { icon: L.divIcon({ className: 'pinmark', html: `<svg viewBox="0 0 24 24"><use href="#i-pin"/></svg>`, iconSize: [36, 36], iconAnchor: [18, 34] }) }).addTo(map)); }
  };
  if (window.L) {
    map = L.map('map', { scrollWheelZoom: false }).setView(CENTER, 14);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }).addTo(map);
    map.on('click', e => setPin([e.latlng.lat, e.latlng.lng]));
  } else {
    app.querySelector('#map').innerHTML = '<div class="empty" style="height:100%;display:grid;place-content:center"><strong>The map could not load</strong>Your phone location will be used instead.</div>';
  }
  const side = app.querySelector('#sosSide');
  const receipt = () => {
    side.innerHTML = `<article class="doc doc--red">
      <div class="doc__top"><div><h2>Report received</h2><span class="serial">SOS ${esc(reportId)} · saved ${now()}</span></div>${seal('SOS<br>open', 'red', 'is-new')}</div>
      <p>Your report is saved, so it can't be lost even if a server fails. Sending it again from this page won't create a second report.</p>
      <h3>Shelters being told now</h3>
      <ul class="near">
        <li><span>Maadi Paws Shelter</span><span class="hint">1.2 km · 6 of 20 kennels free</span></li>
        <li><span>Giza Street Dogs Rescue</span><span class="hint">3.8 km · 2 of 35 kennels free</span></li>
        <li><span>Heliopolis Cat House</span><span class="hint">9.5 km · full</span></li>
      </ul>
      <div class="actions"><a class="btn btn--ghost" href="#/sos" id="again">Send another report</a></div>
    </article>`;
    side.querySelector('#again').addEventListener('click', e => { e.preventDefault(); route(); });
  };
  if (q.get('demo') === 'sent') { setPin([30.0523, 31.2368]); return receipt(); }
  side.innerHTML = `<section class="panel"><h2>What did you see?</h2>
    <form class="form" id="sosForm" novalidate>
      <div class="two">
        <label class="field">Situation<select id="sit"><option>Injured animal</option><option>Trapped animal</option><option>Wandering stray</option></select></label>
        <label class="field">Animal<select><option>Dog</option><option>Cat</option><option>Other</option></select></label>
      </div>
      <button type="button" class="btn btn--ghost" id="locate">${icon('pin')}Use my location</button>
      <label class="field">Describe the animal and the place<textarea id="desc" rows="3" placeholder="e.g. Brown dog limping near the bus stop on Corniche El Nil"></textarea></label>
      <label class="field">Photo <span class="hint">optional</span><input type="file" accept="image/*"></label>
      <label class="field">Phone number <span class="hint">optional, so a shelter can call you</span><input type="tel" placeholder="01x xxxx xxxx"></label>
      <p class="hint" id="sErr" role="alert"></p>
      <button class="btn btn--sos">${icon('alert')}Send emergency report</button>
    </form></section>`;
  side.querySelector('#locate').addEventListener('click', () => { setPin([30.0523, 31.2368]); map?.setView([30.0523, 31.2368], 15); });
  side.querySelector('#sosForm').addEventListener('submit', async e => {
    e.preventDefault();
    const err = side.querySelector('#sErr');
    if (!pin) { err.textContent = 'Drop a pin on the map first so shelters can find the animal.'; return; }
    if (!side.querySelector('#desc').value.trim()) { err.textContent = 'Add a short description so the rescuer knows what to look for.'; return side.querySelector('#desc').focus(); }
    const sit = side.querySelector('#sit').value, desc = side.querySelector('#desc').value.trim();
    try {
      const r = await api('/rescue/sos', { method: 'POST', headers: { 'Idempotency-Key': idemKey }, body: { lat: pin[0], lng: pin[1], description: `${sit}: ${desc}` } });
      reportId = r.reportId.slice(0, 8).toUpperCase();
    } catch (ex) { err.textContent = `Server said: ${ex.message}`; return; }
    receipt(); toast('Report saved in the database. Nearby shelters are being notified.');
  });
}

roleSel.value = state.role;
route();

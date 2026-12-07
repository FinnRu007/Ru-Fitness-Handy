import {
  state, save, uid, exById, wById, estimateSeconds, replaceState, seedState,
  fmtDur, fmtSec, exSummary, relDay, dayKey, fmtDateTime, valueLabel,
} from './store.js';
import * as sound from './sound.js';
import { $, esc, sheet, choice, confirmDlg, toast, stepper, wireSteppers, entriesHTML } from './ui.js';
import { startWorkout, resumeActive, isOpen } from './session.js';

const VERSION = '1.0.0';
const view = $('#view');
let tab = ['trainings', 'uebungen', 'verlauf', 'einstellungen'].includes(state.ui.tab) ? state.ui.tab : 'trainings';

// iOS gibt Ton nur nach einer Berührung frei – deshalb bei jeder Berührung entsperren.
for (const ev of ['touchend', 'click', 'keydown']) document.addEventListener(ev, () => sound.unlock(), { capture: true, passive: true });

const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isStandalone = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const baseUrl = () => location.origin + location.pathname;

// ---------- Navigation ----------
function render() {
  document.querySelectorAll('.tabbar button').forEach(b => b.classList.toggle('active', b.dataset.tab === tab));
  ({ trainings: renderTrainings, uebungen: renderExercises, verlauf: renderHistory, einstellungen: renderSettings })[tab]();
}

$('.tabbar').addEventListener('click', e => {
  const b = e.target.closest('button[data-tab]');
  if (!b) return;
  tab = b.dataset.tab;
  state.ui.tab = tab;
  save();
  render();
  window.scrollTo(0, 0);
});

const exitSession = () => render();

async function start(w) {
  if (!w) return;
  if (state.active) {
    const ok = await confirmDlg(`„${state.active.workoutName}“ läuft noch. Verwerfen und „${w.name}“ starten?`, { ok: 'Neu starten', danger: true, title: 'Training läuft noch' });
    if (!ok) return;
    state.active = null;
    save();
  }
  startWorkout(w, exitSession);
}

// ---------- Trainings ----------
function lastDone(wid) {
  return state.history.find(h => h.workoutId === wid)?.finishedAt;
}

function renderTrainings() {
  let html = `<header class="page-head"><h1>Trainings</h1><button class="btn small primary" data-act="new-w">＋ Neu</button></header>`;
  if (isIOS && !isStandalone() && !state.ui.hideHint) {
    html += `<div class="hint"><div><b>Als App installieren:</b> unten auf <span class="ios-share">⬆︎</span> <b>Teilen</b> tippen → <b>„Zum Home-Bildschirm“</b>. Dann läuft Ru-Fitness wie eine App.</div><button class="icon-btn" data-act="hide-hint" aria-label="Ausblenden">✕</button></div>`;
  }
  if (state.active) {
    html += `<button class="banner" data-act="resume"><span>⏱ <b>Training läuft:</b> ${esc(state.active.workoutName)}</span><span>Fortsetzen ›</span></button>`;
  }
  if (!state.workouts.length) {
    html += `<div class="empty"><div class="empty-emoji">🏋️</div><p>Noch keine Trainings.</p><button class="btn primary" data-act="new-w">Erstes Training anlegen</button></div>`;
  }
  html += state.workouts.map(w => {
    const exs = w.items.map(exById).filter(Boolean);
    const last = lastDone(w.id);
    const names = exs.map(e => e.name);
    const shown = [...new Set(names)].slice(0, 4).map(n => `<span class="tag">${esc(n)}</span>`).join('');
    const more = new Set(names).size > 4 ? `<span class="tag muted">+${new Set(names).size - 4}</span>` : '';
    return `<article class="card w-card" data-id="${w.id}">
      <div class="w-main" data-act="edit-w">
        <h3>${esc(w.name)}</h3>
        <p class="muted small">${exs.length} ${exs.length === 1 ? 'Übung' : 'Übungen'} · ca. ${fmtDur(estimateSeconds(w))} · ${last ? 'zuletzt ' + relDay(last) : 'noch nie gemacht'}</p>
        <div class="tags">${shown}${more}</div>
      </div>
      <button class="btn primary start-btn" data-act="start" aria-label="${esc(w.name)} starten">▶</button>
    </article>`;
  }).join('');
  view.innerHTML = html;
}

function editWorkout(w) {
  const isNew = !w;
  const d = w ? JSON.parse(JSON.stringify(w)) : { id: uid(), name: '', warmup: 60, items: [], createdAt: Date.now() };
  let s;

  const draw = () => {
    s.body.innerHTML = `
      <label class="field"><span>Name</span><input name="name" value="${esc(d.name)}" placeholder="z. B. Klimmzugtag" autocomplete="off" maxlength="60"></label>
      <div class="field row"><span>Aufwärmen<small>${d.warmup ? fmtSec(d.warmup) : 'kein Aufwärmen'}</small></span>${stepper('warmup', d.warmup, { min: 0, max: 1800, step: 15, unit: 's' })}</div>
      <h4 class="sec-title">Übungen <small class="muted">in dieser Reihenfolge</small></h4>
      ${d.items.length ? `<ol class="items">${d.items.map((id, i) => {
        const ex = exById(id);
        return `<li data-i="${i}"><div class="it-main"><b>${esc(ex ? ex.name : 'gelöschte Übung')}</b><small class="muted">${ex ? exSummary(ex) : ''}</small></div>
          <div class="it-btns"><button class="mini" data-act="up" ${i === 0 ? 'disabled' : ''} aria-label="nach oben">↑</button><button class="mini" data-act="down" ${i === d.items.length - 1 ? 'disabled' : ''} aria-label="nach unten">↓</button><button class="mini danger-text" data-act="rm" aria-label="entfernen">✕</button></div></li>`;
      }).join('')}</ol>` : '<p class="muted">Noch keine Übungen – füge welche hinzu.</p>'}
      <button class="btn ghost wide" data-act="add">＋ Übung hinzufügen</button>
      <p class="est">Geschätzte Dauer: <b>${fmtDur(estimateSeconds(d))}</b></p>
      ${isNew ? '' : `<div class="btn-grid">
        <button class="btn ghost" data-act="share">📤 Teilen</button>
        <button class="btn ghost" data-act="cal">📅 Erinnerung</button>
        <button class="btn ghost" data-act="dup">⧉ Duplizieren</button>
        <button class="btn ghost danger-text" data-act="del">🗑 Löschen</button>
      </div>`}`;
    wireSteppers(s.body, (n, v) => { d[n] = v; s.body.querySelector('.field.row small').textContent = v ? fmtSec(v) : 'kein Aufwärmen'; s.body.querySelector('.est b').textContent = fmtDur(estimateSeconds(d)); });
  };

  const commit = () => {
    d.name = d.name.trim();
    if (!d.name) { toast('Bitte gib dem Training einen Namen.'); s.body.querySelector('[name=name]').focus(); return false; }
    if (isNew) state.workouts.push(d);
    else Object.assign(wById(d.id) || {}, d);
    save();
    render();
    return true;
  };

  s = sheet({
    title: isNew ? 'Neues Training' : 'Training bearbeiten',
    full: true,
    actions: [
      { label: 'Abbrechen', cls: 'ghost' },
      { label: 'Speichern', cls: 'primary', onClick: commit },
    ],
    onMount: api => {
      s = api;
      draw();
      api.body.addEventListener('input', e => { if (e.target.name === 'name') d.name = e.target.value; });
      api.body.addEventListener('click', async e => {
        const b = e.target.closest('[data-act]');
        if (!b) return;
        const i = +b.closest('[data-i]')?.dataset.i;
        const act = b.dataset.act;
        if (act === 'up' && i > 0) { [d.items[i - 1], d.items[i]] = [d.items[i], d.items[i - 1]]; draw(); }
        else if (act === 'down' && i < d.items.length - 1) { [d.items[i + 1], d.items[i]] = [d.items[i], d.items[i + 1]]; draw(); }
        else if (act === 'rm') { d.items.splice(i, 1); draw(); }
        else if (act === 'add') pickExercise(id => { d.items.push(id); draw(); });
        else if (act === 'share') shareWorkout(d);
        else if (act === 'cal') calendarSheet(d);
        else if (act === 'dup') {
          const copy = { ...JSON.parse(JSON.stringify(d)), id: uid(), name: d.name + ' (Kopie)', createdAt: Date.now() };
          delete copy.reminder;
          state.workouts.push(copy);
          save(); render(); s.close(); toast('Kopie angelegt');
        } else if (act === 'del') {
          if (await confirmDlg(`„${d.name}“ wirklich löschen? Der Verlauf bleibt erhalten.`, { ok: 'Löschen', danger: true })) {
            state.workouts = state.workouts.filter(x => x.id !== d.id);
            save(); render(); s.close(); toast('Training gelöscht');
          }
        }
      });
    },
  });
}

function pickExercise(onPick) {
  let s;
  const draw = () => {
    const list = [...state.exercises].sort((a, b) => a.name.localeCompare(b.name, 'de'));
    s.body.innerHTML = `<button class="btn ghost wide" data-act="new">＋ Neue Übung anlegen</button>
      <div class="pick-list">${list.map(ex => `<button class="pick" data-id="${ex.id}"><b>${esc(ex.name)}</b><small class="muted">${exSummary(ex)}</small><span class="pick-plus">＋</span></button>`).join('')}</div>`;
  };
  s = sheet({
    title: 'Übung hinzufügen',
    actions: [{ label: 'Fertig', cls: 'primary' }],
    onMount: api => {
      s = api;
      draw();
      api.body.addEventListener('click', e => {
        if (e.target.closest('[data-act="new"]')) {
          editExercise(null, ex => { onPick(ex.id); draw(); toast(`${ex.name} hinzugefügt`); });
          return;
        }
        const b = e.target.closest('.pick');
        if (!b) return;
        onPick(b.dataset.id);
        b.classList.remove('picked'); void b.offsetWidth; b.classList.add('picked');
        toast(`${exById(b.dataset.id).name} hinzugefügt`);
      });
    },
  });
}

// ---------- Übungen ----------
function renderExercises() {
  const list = [...state.exercises].sort((a, b) => a.name.localeCompare(b.name, 'de'));
  let html = `<header class="page-head"><h1>Übungen</h1><button class="btn small primary" data-act="new-ex">＋ Neu</button></header>`;
  if (!list.length) html += `<div class="empty"><div class="empty-emoji">🤸</div><p>Noch keine Übungen.</p><button class="btn primary" data-act="new-ex">Erste Übung anlegen</button></div>`;
  html += list.map(ex => {
    const used = state.workouts.filter(w => w.items.includes(ex.id)).length;
    return `<article class="card ex-card" data-id="${ex.id}" data-act="edit-ex">
      <div class="ex-icon ${ex.mode}">${ex.mode === 'reps' ? '🔁' : '⏱'}</div>
      <div class="ex-main"><h3>${esc(ex.name)}</h3><p class="muted small">${exSummary(ex)}${used ? ` · in ${used} ${used === 1 ? 'Training' : 'Trainings'}` : ''}</p></div>
      <span class="chev">›</span>
    </article>`;
  }).join('');
  view.innerHTML = html;
}

function editExercise(ex, onSaved) {
  const isNew = !ex;
  const d = ex ? { ...ex } : { id: uid(), name: '', mode: 'reps', value: 10, pause: 60, sets: 3, note: '' };
  let s;
  const draw = () => {
    s.body.innerHTML = `
      <label class="field"><span>Name</span><input name="name" value="${esc(d.name)}" placeholder="z. B. Klimmzüge" autocomplete="off" maxlength="60"></label>
      <div class="field"><span>Art</span>
        <div class="seg"><button type="button" data-mode="reps" class="${d.mode === 'reps' ? 'on' : ''}">Wiederholungen</button><button type="button" data-mode="time" class="${d.mode === 'time' ? 'on' : ''}">Zeit</button></div>
      </div>
      <div class="field row"><span>${d.mode === 'reps' ? 'Wiederholungen' : 'Dauer'}<small class="vhint">${d.mode === 'time' ? fmtSec(d.value) : 'pro Satz'}</small></span>${d.mode === 'reps' ? stepper('value', d.value, { min: 1, max: 500, step: 1, unit: 'Wdh.' }) : stepper('value', d.value, { min: 5, max: 3600, step: 5, unit: 's' })}</div>
      <div class="field row"><span>Sätze</span>${stepper('sets', d.sets, { min: 1, max: 20, step: 1, unit: '×' })}</div>
      <div class="field row"><span>Pause<small class="phint">${d.pause ? 'nach jedem Satz' : 'ohne Pause'}</small></span>${stepper('pause', d.pause, { min: 0, max: 900, step: 5, unit: 's' })}</div>
      <label class="field"><span>Notiz <small class="muted">(optional, wird im Training angezeigt)</small></span><input name="note" value="${esc(d.note || '')}" placeholder="z. B. langsam runter, 3 s halten" maxlength="120"></label>`;
    wireSteppers(s.body, (n, v) => {
      d[n] = v;
      if (n === 'value' && d.mode === 'time') s.body.querySelector('.vhint').textContent = fmtSec(v);
      if (n === 'pause') s.body.querySelector('.phint').textContent = v ? 'nach jedem Satz' : 'ohne Pause';
    });
  };
  const actions = [];
  if (!isNew) actions.push({
    label: 'Löschen', cls: 'ghost danger-text', onClick: async () => {
      const used = state.workouts.filter(w => w.items.includes(d.id));
      const msg = used.length ? `„${d.name}“ wird auch aus ${used.length} ${used.length === 1 ? 'Training' : 'Trainings'} entfernt.` : `„${d.name}“ wirklich löschen?`;
      if (!await confirmDlg(msg, { ok: 'Löschen', danger: true })) return false;
      state.exercises = state.exercises.filter(x => x.id !== d.id);
      for (const w of state.workouts) w.items = w.items.filter(id => id !== d.id);
      save(); render(); toast('Übung gelöscht');
      return true;
    },
  });
  actions.push({ label: 'Abbrechen', cls: 'ghost' });
  actions.push({
    label: 'Speichern', cls: 'primary', onClick: () => {
      d.name = d.name.trim();
      if (!d.name) { toast('Bitte gib der Übung einen Namen.'); return false; }
      if (isNew) state.exercises.push(d); else Object.assign(exById(d.id) || {}, d);
      save(); render();
      onSaved && onSaved(d);
      return true;
    },
  });
  s = sheet({
    title: isNew ? 'Neue Übung' : 'Übung bearbeiten',
    full: true,
    actions,
    onMount: api => {
      s = api;
      draw();
      api.body.addEventListener('input', e => { if (e.target.name === 'name' || e.target.name === 'note') d[e.target.name] = e.target.value; });
      api.body.addEventListener('click', e => {
        const b = e.target.closest('[data-mode]');
        if (!b || b.dataset.mode === d.mode) return;
        d.mode = b.dataset.mode;
        if (d.mode === 'time' && d.value < 10) d.value = 30;
        if (d.mode === 'reps' && d.value > 100) d.value = 10;
        d.value = d.mode === 'time' ? Math.round(d.value / 5) * 5 || 30 : d.value;
        draw();
      });
    },
  });
}

// ---------- Verlauf ----------
function renderHistory() {
  const H = state.history;
  const now = new Date();
  const monday = new Date(now); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const week = H.filter(h => h.finishedAt >= monday.getTime()).length;
  const H30 = H.filter(h => h.finishedAt >= Date.now() - 30 * 864e5);
  const time30 = H30.reduce((s, h) => s + h.duration, 0);

  let html = `<header class="page-head"><h1>Verlauf</h1></header>
    <div class="stats">
      <div class="card stat"><b>${week}</b><span>diese Woche</span></div>
      <div class="card stat"><b>${H30.length}</b><span>letzte 30 Tage</span></div>
      <div class="card stat"><b>${fmtDur(time30)}</b><span>Zeit (30 Tage)</span></div>
    </div>`;

  // Aktivität der letzten 12 Wochen
  const days = new Set(H.map(h => dayKey(h.finishedAt)));
  const first = new Date(monday); first.setDate(first.getDate() - 77);
  let cells = '';
  for (let i = 0; i < 84; i++) {
    const d = new Date(first); d.setDate(first.getDate() + i);
    const k = dayKey(d);
    cells += `<i class="${days.has(k) ? 'on' : ''}${d > now ? ' fut' : ''}${k === dayKey(now) ? ' today' : ''}"></i>`;
  }
  html += `<section class="card"><h3 class="card-title">Letzte 12 Wochen</h3><div class="heat-wrap"><div class="heat-days"><span>Mo</span><span></span><span>Mi</span><span></span><span>Fr</span><span></span><span>So</span></div><div class="heat">${cells}</div></div></section>`;

  // Fortschritt je Übung
  const names = [...new Set(H.flatMap(h => h.entries.filter(e => !e.skipped).map(e => e.name)))];
  if (names.length) {
    let sel = state.ui.chartEx;
    if (!names.includes(sel)) sel = names[0];
    html += `<section class="card"><div class="card-title-row"><h3 class="card-title">Bester Satz</h3>
      <select name="chartEx" class="select">${names.map(n => `<option ${n === sel ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></div>
      ${chartFor(sel)}</section>`;
  }

  html += `<h3 class="sec-title">Einheiten</h3>`;
  if (!H.length) html += `<div class="empty"><div class="empty-emoji">📈</div><p>Hier erscheinen deine Trainings, sobald du eins abgeschlossen hast.</p></div>`;
  html += H.map(h => {
    const done = h.entries.filter(e => !e.skipped);
    const reps = done.filter(e => e.mode === 'reps').reduce((s, e) => s + e.actual, 0);
    return `<article class="card h-card" data-id="${h.id}" data-act="hist">
      <div class="h-main"><h3>${esc(h.workoutName)}${h.completed ? '' : ' <span class="tag warn">abgebrochen</span>'}</h3>
      <p class="muted small">${fmtDateTime(h.finishedAt)} · ${fmtDur(h.duration)} · ${done.length} Sätze</p></div>
      <div class="h-right">${reps ? `<b>${reps}</b><small>Wdh.</small>` : `<b>${fmtSec(done.reduce((s, e) => s + e.actual, 0))}</b>`}</div>
    </article>`;
  }).join('');
  view.innerHTML = html;
}

function chartFor(name) {
  const pts = [];
  for (const h of [...state.history].reverse()) {
    const es = h.entries.filter(e => e.name === name && !e.skipped);
    if (!es.length) continue;
    pts.push({ t: h.finishedAt, v: Math.max(...es.map(e => e.actual)), total: es.reduce((s, e) => s + e.actual, 0), mode: es[0].mode });
  }
  const P = pts.slice(-20);
  if (!P.length) return '';
  const mode = P[P.length - 1].mode;
  const fmtV = v => (mode === 'reps' ? Math.round(v) : fmtSec(v));
  const W = 320, Hh = 150, L = 40, R = 12, T = 12, B = 22;
  const maxV = Math.max(...P.map(p => p.v)) || 1;
  const x = i => (P.length === 1 ? (L + W - R) / 2 : L + i * (W - L - R) / (P.length - 1));
  const y = v => T + (Hh - T - B) * (1 - v / maxV);
  const dShort = t => new Date(t).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' });
  const line = P.map((p, i) => `${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const area = `${x(0).toFixed(1)},${Hh - B} ${line} ${x(P.length - 1).toFixed(1)},${Hh - B}`;
  const best = Math.max(...pts.map(p => p.v));
  const firstV = P[0].v, lastV = P[P.length - 1].v, lastTotal = P[P.length - 1].total;
  const change = P.length > 1 && firstV ? Math.round((lastV - firstV) / firstV * 100) : null;
  return `<svg viewBox="0 0 ${W} ${Hh}" class="chart" role="img" aria-label="Fortschritt ${esc(name)}">
      <line x1="${L}" x2="${W - R}" y1="${y(maxV)}" y2="${y(maxV)}" class="grid"/>
      <line x1="${L}" x2="${W - R}" y1="${y(maxV / 2)}" y2="${y(maxV / 2)}" class="grid"/>
      <line x1="${L}" x2="${W - R}" y1="${Hh - B}" y2="${Hh - B}" class="axis"/>
      <text x="${L - 6}" y="${y(maxV) + 4}" text-anchor="end" class="lbl">${fmtV(maxV)}</text>
      <text x="${L - 6}" y="${y(maxV / 2) + 4}" text-anchor="end" class="lbl">${fmtV(maxV / 2)}</text>
      <polygon points="${area}" class="area"/>
      <polyline points="${line}" class="ln"/>
      ${P.map((p, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${i === P.length - 1 ? 4.5 : 3}" class="dot"/>`).join('')}
      <text x="${x(0)}" y="${Hh - 6}" class="lbl" text-anchor="${P.length === 1 ? 'middle' : 'start'}">${dShort(P[0].t)}</text>
      ${P.length > 1 ? `<text x="${x(P.length - 1)}" y="${Hh - 6}" class="lbl" text-anchor="end">${dShort(P[P.length - 1].t)}</text>` : ''}
    </svg>
    <div class="chart-facts">
      <span>Letztes Mal <b>${fmtV(lastV)}</b> bester Satz, <b>${fmtV(lastTotal)}</b> gesamt</span>
      <span>Rekord <b>${fmtV(best)}</b>${mode === 'reps' ? ' Wdh.' : ''}</span>
      ${change !== null ? `<span>Seit Start <b class="${change >= 0 ? 'pos' : 'neg'}">${change >= 0 ? '+' : ''}${change} %</b></span>` : ''}
    </div>`;
}

function showHistory(id) {
  const h = state.history.find(x => x.id === id);
  if (!h) return;
  sheet({
    title: h.workoutName,
    body: `<p class="muted">${fmtDateTime(h.startedAt)} · ${fmtDur(h.duration)}${h.completed ? '' : ' · abgebrochen'}</p>${entriesHTML(h.entries)}`,
    actions: [
      {
        label: 'Löschen', cls: 'ghost danger-text', onClick: async () => {
          if (!await confirmDlg('Diese Einheit aus dem Verlauf löschen?', { ok: 'Löschen', danger: true })) return false;
          state.history = state.history.filter(x => x.id !== id);
          save(); render();
          return true;
        },
      },
      { label: 'Schließen', cls: 'primary' },
    ],
  });
}

// ---------- Einstellungen ----------
const toggle = (n, label, on, hint = '') => `<label class="row"><span>${label}${hint ? `<small>${hint}</small>` : ''}</span><input type="checkbox" class="switch" name="${n}" ${on ? 'checked' : ''}></label>`;

function renderSettings() {
  const s = state.settings;
  const modes = [
    ['mix', 'Über Musik legen', 'Musik läuft weiter, Pieptöne und Ansagen kommen drüber. Der Bildschirm bleibt im Training an. iPhone: Lautlos-Schalter muss aus sein.'],
    ['loud', 'Immer laut', 'Klingelt auch im Lautlos-Modus. Musik wird dabei pausiert.'],
    ['lock', 'Auch bei gesperrtem Bildschirm', 'Pausen und Zeitübungen laufen als Tonspur weiter – du kannst das Handy sperren. Musik wird pausiert; gesperrt gibt es nur Pieptöne, keine Ansagen.'],
  ];
  view.innerHTML = `<header class="page-head"><h1>Einstellungen</h1></header>
    <section class="card set">
      <h3 class="card-title">Ton</h3>
      ${modes.map(([v, t, d]) => `<label class="radio"><input type="radio" name="soundMode" value="${v}" ${s.soundMode === v ? 'checked' : ''}><div><b>${t}${v === 'mix' ? ' <span class="tag">empfohlen</span>' : ''}</b><small>${d}</small></div></label>`).join('')}
      <label class="row"><span>Lautstärke</span><input type="range" name="volume" min="0.1" max="1" step="0.05" value="${s.volume}"></label>
      ${toggle('speech', 'Sprachansagen', s.speech, 'Übung, Satz, Pause, „noch 10 Sekunden“')}
      ${toggle('countdown', 'Countdown-Pieps', s.countdown, '3 – 2 – 1 vor jedem Wechsel')}
      <button class="btn ghost wide" data-act="test-sound">🔊 Ton testen</button>
    </section>
    <section class="card set">
      <h3 class="card-title">Ablauf</h3>
      ${toggle('wakeLock', 'Bildschirm wach halten', s.wakeLock, 'während eines Trainings')}
      <div class="row"><span>Zeit zum Wechseln<small>wenn eine Übung keine Pause hat</small></span>${stepper('transition', s.transition, { min: 0, max: 60, step: 1, unit: 's' })}</div>
      <div class="row"><span>Sekunden pro Wiederholung<small>nur für die Dauer-Schätzung</small></span>${stepper('secPerRep', s.secPerRep, { min: 1, max: 10, step: 1, unit: 's' })}</div>
    </section>
    <section class="card set">
      <h3 class="card-title">Teilen</h3>
      <p class="muted small">Schick die App an Freunde. Jeder hat seine eigenen Übungen und seinen eigenen Verlauf. Einzelne Trainings teilst du im Training über „📤 Teilen“.</p>
      <button class="btn ghost wide" data-act="share-app">📤 App-Link teilen</button>
    </section>
    <section class="card set">
      <h3 class="card-title">Daten</h3>
      <p class="muted small">Alles ist nur auf diesem Handy gespeichert. Mach ab und zu ein Backup, z. B. in iCloud Drive.</p>
      <button class="btn ghost wide" data-act="export">💾 Backup speichern</button>
      <button class="btn ghost wide" data-act="import">📂 Backup laden</button>
      <input type="file" id="importFile" accept="application/json,.json" hidden>
      <button class="btn ghost wide danger-text" data-act="reset">Alles zurücksetzen</button>
    </section>
    <section class="card set">
      <h3 class="card-title">Als App installieren</h3>
      <p class="small">iPhone: in <b>Safari</b> unten auf <b>Teilen</b> tippen → <b>„Zum Home-Bildschirm“</b>. Danach startet Ru-Fitness wie eine App, auch ohne Internet.</p>
      <p class="muted small">Die App auf dem Home-Bildschirm hat ihren eigenen Speicher. Nutze am besten nur sie – oder übertrag deine Daten per Backup.</p>
    </section>
    <p class="muted small center">Ru-Fitness ${VERSION}</p>`;
  wireSteppers(view, (n, v) => { state.settings[n] = v; save(); });
}

// ---------- Teilen, Kalender, Backup ----------
function encodeShare(w) {
  const items = w.items.map(exById).filter(Boolean).map(({ name, mode, value, pause, sets, note }) => ({ name, mode, value, pause, sets, note: note || undefined }));
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, n: w.name, w: w.warmup, i: items }));
  let bin = '';
  bytes.forEach(b => { bin += String.fromCharCode(b); });
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeShare(s) {
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
}

async function shareLink(title, text, url) {
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast('Link kopiert – einfach einfügen und verschicken'); }
  catch { prompt('Link zum Kopieren:', url); }
}

function shareWorkout(w) {
  if (!w.items.length) { toast('Das Training hat noch keine Übungen.'); return; }
  shareLink(w.name, `Mein Training „${w.name}“ für Ru-Fitness – Link öffnen und übernehmen:`, `${baseUrl()}#import=${encodeShare(w)}`);
}

function showImport(d) {
  if (!d || !Array.isArray(d.i)) { toast('Der Link ist kaputt.'); return; }
  sheet({
    title: 'Training übernehmen',
    body: `<p><b>${esc(d.n)}</b>${d.w ? ` · Aufwärmen ${fmtSec(d.w)}` : ''}</p>
      <ol class="plain">${d.i.map(x => `<li><b>${esc(x.name)}</b><br><small class="muted">${exSummary(x)}</small></li>`).join('')}</ol>`,
    actions: [
      { label: 'Abbrechen', cls: 'ghost' },
      { label: 'Übernehmen', cls: 'primary', onClick: () => importShared(d) },
    ],
  });
}

function importShared(d) {
  const ids = d.i.map(x => {
    const ex = {
      name: String(x.name || 'Übung').slice(0, 60), mode: x.mode === 'time' ? 'time' : 'reps',
      value: Math.max(1, x.value | 0) || 10, pause: Math.max(0, x.pause | 0), sets: Math.max(1, x.sets | 0) || 1, note: String(x.note || '').slice(0, 120),
    };
    const same = state.exercises.find(e => e.name.toLowerCase() === ex.name.toLowerCase() && e.mode === ex.mode && e.value === ex.value && e.sets === ex.sets && e.pause === ex.pause);
    if (same) return same.id;
    ex.id = uid();
    state.exercises.push(ex);
    return ex.id;
  });
  let name = String(d.n || 'Training').slice(0, 60);
  if (state.workouts.some(w => w.name === name)) name += ' (geteilt)';
  state.workouts.push({ id: uid(), name, warmup: Math.max(0, d.w | 0), items: ids, createdAt: Date.now() });
  save();
  tab = 'trainings'; state.ui.tab = tab;
  render();
  toast('Training übernommen 💪');
}

function nextOccurrence(r) {
  const [hh, mm] = r.time.split(':').map(Number);
  const now = new Date();
  for (let k = 0; k < 8; k++) {
    const c = new Date(now); c.setDate(now.getDate() + k); c.setHours(hh, mm, 0, 0);
    if (r.days.includes((c.getDay() + 6) % 7) && c > now) return c;
  }
  return now;
}

const CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const p2 = n => String(n).padStart(2, '0');
const icsLocal = x => `${x.getFullYear()}${p2(x.getMonth() + 1)}${p2(x.getDate())}T${p2(x.getHours())}${p2(x.getMinutes())}00`;

function buildIcs(w, r) {
  const start = nextOccurrence(r);
  const mins = Math.max(10, Math.round(estimateSeconds(w) / 60));
  const url = `${baseUrl()}#start=${w.id}`;
  const t = s => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ru-Fitness//DE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${w.id}-${Date.now()}@ru-fitness`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${icsLocal(start)}`,
    `DURATION:PT${mins}M`,
    `RRULE:FREQ=WEEKLY;BYDAY=${r.days.map(i => CODES[i]).join(',')}`,
    `SUMMARY:${t('🏋️ ' + w.name)}`,
    `DESCRIPTION:${t('Training starten: ' + url)}`,
    `URL:${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${t(w.name)}`, `TRIGGER:-PT${r.lead}M`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n') + '\r\n';
}

function googleCalUrl(w, r) {
  const start = nextOccurrence(r);
  const end = new Date(start.getTime() + Math.max(10, Math.round(estimateSeconds(w) / 60)) * 60000);
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: '🏋️ ' + w.name,
    dates: `${icsLocal(start)}/${icsLocal(end)}`,
    ctz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Berlin',
    recur: `RRULE:FREQ=WEEKLY;BYDAY=${r.days.map(i => CODES[i]).join(',')}`,
    details: `Training starten: ${baseUrl()}#start=${w.id}`,
  });
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}

function calendarSheet(w) {
  const r = { days: [0, 2, 4], time: '18:00', lead: 0, ...(w.reminder || {}) };
  r.days = [...r.days];
  const names = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
  let s;
  const draw = () => {
    s.body.innerHTML = `<p class="muted small">Dein Handy-Kalender klingelt zur Trainingszeit. Im Termin steht ein Link, der das Training direkt öffnet.</p>
      <div class="field"><span>Tage</span><div class="days">${names.map((n, i) => `<button type="button" data-day="${i}" class="${r.days.includes(i) ? 'on' : ''}">${n}</button>`).join('')}</div></div>
      <label class="field row"><span>Uhrzeit</span><input type="time" name="time" value="${r.time}" class="time-in"></label>
      <label class="field row"><span>Erinnern</span><select name="lead" class="select">
        ${[[0, 'zur Startzeit'], [10, '10 min vorher'], [30, '30 min vorher'], [60, '1 h vorher']].map(([v, l]) => `<option value="${v}" ${r.lead === v ? 'selected' : ''}>${l}</option>`).join('')}
      </select></label>`;
  };
  const ok = () => {
    if (!r.days.length) { toast('Wähle mindestens einen Tag.'); return false; }
    w.reminder = { ...r };
    const real = wById(w.id);
    if (real) { real.reminder = { ...r }; save(); }
    return true;
  };
  s = sheet({
    title: 'Trainings-Erinnerung',
    actions: [
      {
        label: 'iPhone-Kalender', cls: 'primary', onClick: () => {
          if (!ok()) return false;
          const blob = new Blob([buildIcs(w, r)], { type: 'text/calendar;charset=utf-8' });
          download(blob, `${w.name.replace(/[^\wäöüÄÖÜß -]/g, '') || 'training'}.ics`);
          toast('Datei öffnen → „Alle hinzufügen“');
          return true;
        },
      },
      {
        label: 'Google Kalender', cls: 'ghost', onClick: () => {
          if (!ok()) return false;
          window.open(googleCalUrl(w, r), '_blank');
          return true;
        },
      },
    ],
    onMount: api => {
      s = api;
      draw();
      api.body.addEventListener('click', e => {
        const b = e.target.closest('[data-day]');
        if (!b) return;
        const i = +b.dataset.day;
        r.days = r.days.includes(i) ? r.days.filter(x => x !== i) : [...r.days, i].sort();
        b.classList.toggle('on');
      });
      api.body.addEventListener('change', e => {
        if (e.target.name === 'time' && e.target.value) r.time = e.target.value;
        if (e.target.name === 'lead') r.lead = +e.target.value;
      });
    },
  });
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 10000);
}

async function exportBackup() {
  const data = JSON.stringify({ app: 'ru-fitness', version: 1, exportedAt: new Date().toISOString(), exercises: state.exercises, workouts: state.workouts, history: state.history, settings: state.settings });
  const name = `ru-fitness-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([data], name, { type: 'application/json' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Ru-Fitness Backup' }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  download(file, name);
}

async function importBackup(file) {
  if (!file) return;
  let d;
  try { d = JSON.parse(await file.text()); } catch { toast('Die Datei ist kein gültiges Backup.'); return; }
  if (!d || !Array.isArray(d.exercises) || !Array.isArray(d.workouts)) { toast('Die Datei ist kein Ru-Fitness-Backup.'); return; }
  const r = await choice('Backup laden', `${d.exercises.length} Übungen, ${d.workouts.length} Trainings, ${(d.history || []).length} Einheiten im Verlauf.`, [
    { label: 'Zusammenführen', value: 'merge', cls: 'primary' },
    { label: 'Alles ersetzen', value: 'replace', cls: 'danger' },
    { label: 'Abbrechen', value: null, cls: 'ghost' },
  ]);
  if (r === 'replace') {
    replaceState({ exercises: d.exercises, workouts: d.workouts, history: d.history || [], settings: { ...state.settings, ...(d.settings || {}) }, active: null, ui: state.ui });
  } else if (r === 'merge') {
    for (const k of ['exercises', 'workouts', 'history']) {
      const ids = new Set(state[k].map(x => x.id));
      for (const x of d[k] || []) if (x && x.id && !ids.has(x.id)) state[k].push(x);
    }
    state.history.sort((a, b) => b.finishedAt - a.finishedAt);
    save();
  } else return;
  toast('Backup geladen');
  render();
}

// ---------- Ereignisse in der Hauptansicht ----------
view.addEventListener('click', async e => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const id = b.closest('[data-id]')?.dataset.id;
  switch (b.dataset.act) {
    case 'new-w': editWorkout(null); break;
    case 'edit-w': editWorkout(wById(id)); break;
    case 'start': start(wById(id)); break;
    case 'resume': resumeActive(exitSession); break;
    case 'hide-hint': state.ui.hideHint = true; save(); render(); break;
    case 'new-ex': editExercise(null); break;
    case 'edit-ex': editExercise(exById(id)); break;
    case 'hist': showHistory(id); break;
    case 'test-sound': sound.test(); break;
    case 'share-app': shareLink('Ru-Fitness', 'Ru-Fitness – Trainings-Timer fürs Handy. In Safari öffnen und „Zum Home-Bildschirm“ wählen:', baseUrl()); break;
    case 'export': exportBackup(); break;
    case 'import': $('#importFile').click(); break;
    case 'reset':
      if (await confirmDlg('Alle Übungen, Trainings und der Verlauf werden gelöscht. Danach sind wieder die Beispiele da.', { ok: 'Alles löschen', danger: true, title: 'Alles zurücksetzen?' })) {
        replaceState(seedState());
        tab = 'trainings';
        render();
        toast('Zurückgesetzt');
      }
      break;
  }
});

view.addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'importFile') { importBackup(t.files[0]); t.value = ''; return; }
  if (t.name === 'chartEx') { state.ui.chartEx = t.value; save(); renderHistory(); return; }
  if (tab !== 'einstellungen' || !(t.name in state.settings) || t.type === 'number') return;
  const s = state.settings;
  if (t.type === 'checkbox') s[t.name] = t.checked;
  else if (t.type === 'radio') { s[t.name] = t.value; sound.modeChanged(); sound.unlock(); }
  else if (t.type === 'range') s[t.name] = parseFloat(t.value);
  save();
});

// ---------- Links: #import=… (geteiltes Training) und #start=… (aus dem Kalender) ----------
function handleHash() {
  const h = location.hash;
  if (!h || h.length < 2) return;
  history.replaceState(null, '', location.pathname + location.search);
  if (/^#(import|start)=/.test(h)) document.querySelectorAll('.sheet-wrap').forEach(e => e.remove());
  const imp = h.match(/^#import=(.+)$/);
  if (imp) {
    try { showImport(decodeShare(imp[1])); } catch { toast('Der Link ist kaputt.'); }
    return;
  }
  const st = h.match(/^#start=(.+)$/);
  if (st) {
    const w = wById(decodeURIComponent(st[1]));
    if (!w) { toast('Dieses Training gibt es hier nicht.'); return; }
    if (isOpen()) return;
    sheet({
      title: w.name,
      body: `<p class="muted">${w.items.length} Übungen · ca. ${fmtDur(estimateSeconds(w))}</p>`,
      actions: [{ label: 'Später', cls: 'ghost' }, { label: '▶ Jetzt starten', cls: 'primary', onClick: () => start(w) }],
    });
  }
}
window.addEventListener('hashchange', handleHash);

// ---------- Start ----------
try { navigator.storage?.persist?.(); } catch { /* egal */ }
render();
if (state.active && Date.now() - state.active.startedAt < 4 * 3600e3) resumeActive(exitSession);
handleHash();

if ('serviceWorker' in navigator && (location.protocol === 'https:' || ['localhost', '127.0.0.1'].includes(location.hostname))) {
  navigator.serviceWorker.register('sw.js').catch(e => console.warn('Service Worker', e));
}

// Zum Debuggen in der Konsole
window.rufit = { state, valueLabel };

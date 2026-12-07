// Trainings-Ablauf: Aufwärmen → Satz → Pause → … mit Countdown, Tönen, Ansagen.
// Alle Zeiten hängen an Zeitstempeln (endAt), nicht an Zählern – so stimmt der
// Timer auch nach einem Wechsel in eine andere App oder einem Neuladen.
import { state, save, uid, buildSteps, fmtClock, fmtSec, speakDur, valueLabel } from './store.js';
import * as sound from './sound.js';
import { esc, toast, choice, entriesHTML } from './ui.js';

const root = document.getElementById('session');
const RING = 2 * Math.PI * 45;
let timer = null;
let wake = null;
let exitCb = null;
let refs = {};

const A = () => state.active;
const isTimed = st => !!st && (st.type !== 'set' || st.mode === 'time');
const stepDur = st => (st.type === 'set' ? st.value : st.duration);

export const isOpen = () => !root.hidden;

export function startWorkout(w, onExit) {
  const steps = buildSteps(w);
  if (!steps.some(s => s.type === 'set')) { toast('Füge dem Training zuerst Übungen hinzu.'); return false; }
  sound.unlock();
  state.active = {
    workoutId: w.id, workoutName: w.name, startedAt: Date.now(), steps,
    idx: 0, entries: [], paused: false, endAt: 0, remaining: 0, stepStart: 0, marks: {}, reps: 0,
  };
  open(onExit);
  sound.stopTrack();
  enterStep(0, Date.now()); // erzeugt bei Bedarf die Tonspur
  return true;
}

export function resumeActive(onExit) {
  if (!A()) return;
  open(onExit);
  const before = A().idx;
  catchUp();
  if (!A()) return; // während des Aufholens fertig geworden
  renderStep();
  if (A().idx !== before) announce(A().steps[A().idx]);
}

function open(onExit) {
  exitCb = onExit;
  root.hidden = false;
  document.body.classList.add('in-session');
  clearInterval(timer);
  timer = setInterval(tick, 200);
  requestWake();
  sound.setMediaHandlers({
    play: () => { if (A() && A().paused) togglePause(); },
    pause: () => { if (A() && !A().paused) togglePause(); },
  });
}

function close() {
  clearInterval(timer);
  timer = null;
  releaseWake();
  sound.stopTrack();
  sound.stopSpeech();
  root.hidden = true;
  root.innerHTML = '';
  refs = {};
  document.body.classList.remove('in-session');
  exitCb && exitCb();
}

// ---------- Schritte ----------
function enterStep(i, base = Date.now(), quiet = false) {
  const a = A();
  a.idx = i;
  a.stepStart = base;
  a.paused = false;
  a.marks = {};
  if (i >= a.steps.length) { finish(quiet); return; }
  const st = a.steps[i];
  a.endAt = isTimed(st) ? base + stepDur(st) * 1000 : 0;
  a.reps = st.type === 'set' && st.mode === 'reps' ? st.value : 0;
  save();
  if (!quiet) { cue(st); announce(st); }
  renderStep();
  if (!quiet && !sound.trackActive()) syncTrack();
}

function cue(st) {
  if (st.type === 'set') { sound.play('go'); flash(); }
  else if (st.type === 'pause') sound.play('end');
}

function nextSetAfter(i) {
  const a = A();
  for (let k = i + 1; k < a.steps.length; k++) if (a.steps[k].type === 'set') return a.steps[k];
  return null;
}

const setLabel = st => (st.sets > 1 ? `Satz ${st.set} von ${st.sets}` : '');
const target = st => valueLabel(st.mode, st.value);

function announce(st) {
  const a = A();
  let text = '';
  if (st.type === 'warmup') {
    const nx = nextSetAfter(a.idx);
    text = `Aufwärmen, ${speakDur(st.duration)}.` + (nx ? ` Danach ${nx.name}.` : '');
  } else if (st.type === 'pause') {
    const nx = nextSetAfter(a.idx);
    text = `Pause, ${speakDur(st.duration)}.` + (nx ? ` Danach ${nx.name}${nx.sets > 1 ? ', Satz ' + nx.set : ''}.` : '');
  } else {
    const what = st.mode === 'reps' ? `${st.value} Wiederholungen` : speakDur(st.value);
    text = `${st.name}. ${st.sets > 1 ? `Satz ${st.set} von ${st.sets}. ` : ''}${what}.`;
  }
  sound.stopSpeech();
  setTimeout(() => { if (A() && A().steps[A().idx] === st) sound.speak(text); }, st.type === 'set' ? 900 : 700);
}

function mkEntry(st, actual, durSec, skipped = false) {
  return { exId: st.exId, name: st.name, mode: st.mode, set: st.set, sets: st.sets, planned: st.value, actual: Math.max(0, Math.round(actual)), duration: Math.round(durSec), skipped };
}

function completeTimed(endAt, quiet = false) {
  const a = A();
  const st = a.steps[a.idx];
  if (st.type === 'set') a.entries.push(mkEntry(st, st.value, st.value));
  enterStep(a.idx + 1, endAt, quiet);
}

// Holt abgelaufene Schritte nach (z. B. wenn das Handy kurz gesperrt war).
function catchUp() {
  let guard = 0;
  while (A() && guard++ < 1000) {
    const a = A();
    const st = a.steps[a.idx];
    if (!isTimed(st) || a.paused || Date.now() < a.endAt) break;
    completeTimed(a.endAt, true);
  }
}

function tick() {
  const a = A();
  if (!a) return;
  const st = a.steps[a.idx];
  if (!st) return;
  if (isTimed(st) && !a.paused) {
    const now = Date.now();
    if (now - a.endAt > 2500) { // lange nicht getickt → still aufholen, dann aktuellen Schritt melden
      const before = a.idx;
      catchUp();
      const b = A();
      if (b && b.idx !== before) { const cur = b.steps[b.idx]; cue(cur); announce(cur); syncTrack(); }
      return;
    }
    const rem = (a.endAt - now) / 1000;
    if (rem <= 0) { completeTimed(a.endAt); return; }
    const r = Math.ceil(rem);
    const D = stepDur(st);
    if (state.settings.countdown && D >= 4 && r <= 3 && !a.marks['c' + r]) { a.marks['c' + r] = 1; sound.play('tick'); }
    if (D >= 25 && r === 10 && !a.marks.t10) {
      a.marks.t10 = 1;
      const nx = nextSetAfter(a.idx);
      sound.speak(st.type === 'set' ? 'Noch zehn Sekunden.' : `Noch zehn Sekunden. Gleich: ${nx ? nx.name : 'geschafft'}.`);
    }
    if (st.type === 'set' && D >= 60 && r === Math.round(D / 2) && !a.marks.half) { a.marks.half = 1; sound.speak('Halbzeit.'); }
    updateTimer(rem, D);
  }
  updateElapsed();
}

// ---------- Aktionen ----------
function goTo(i) {
  sound.stopTrack();
  enterStep(i, Date.now()); // erzeugt bei Bedarf eine neue Tonspur
}

function togglePause() {
  const a = A();
  const st = a.steps[a.idx];
  if (!isTimed(st)) return;
  if (a.paused) { a.endAt = Date.now() + a.remaining; a.paused = false; sound.speak('Weiter.'); }
  else { a.remaining = Math.max(0, a.endAt - Date.now()); a.paused = true; sound.stopSpeech(); }
  save();
  renderStep();
  syncTrack(true);
}

function addTime(sec) {
  const a = A();
  if (a.paused) a.remaining += sec * 1000; else a.endAt += sec * 1000;
  a.marks = {};
  save();
  tick();
  syncTrack(true);
}

function remainingSec() {
  const a = A();
  return (a.paused ? a.remaining : a.endAt - Date.now()) / 1000;
}

const actions = {
  pause: togglePause,
  plus: () => addTime(15),
  skip: () => {
    const a = A();
    const st = a.steps[a.idx];
    if (st.type === 'set') a.entries.push(mkEntry(st, 0, (Date.now() - a.stepStart) / 1000, true));
    goTo(a.idx + 1);
  },
  early: () => {
    const a = A();
    const st = a.steps[a.idx];
    const done = stepDur(st) - Math.max(0, remainingSec());
    a.entries.push(mkEntry(st, done, done));
    goTo(a.idx + 1);
  },
  'rep-minus': () => setReps(A().reps - 1),
  'rep-plus': () => setReps(A().reps + 1),
  'done-reps': () => {
    const a = A();
    const st = a.steps[a.idx];
    a.entries.push(mkEntry(st, a.reps, (Date.now() - a.stepStart) / 1000));
    goTo(a.idx + 1);
  },
  close: abort,
  'finish-close': close,
  badge: () => toast(badgeInfo().long),
};

function setReps(v) {
  const a = A();
  a.reps = Math.max(0, Math.min(999, v));
  save();
  if (refs.reps) refs.reps.textContent = a.reps;
  if (refs.repsBtn) refs.repsBtn.textContent = `✓ Fertig – ${a.reps} Wdh.`;
  const st = a.steps[a.idx];
  if (refs.repsHint) refs.repsHint.textContent = a.reps === st.value ? `Ziel: ${st.value}` : `Ziel: ${st.value} (${a.reps > st.value ? '+' : ''}${a.reps - st.value})`;
}

root.addEventListener('click', e => {
  const b = e.target.closest('[data-act]');
  if (!b || !root.contains(b)) return;
  if (!A() && b.dataset.act !== 'finish-close') return;
  if (A() && !wake) requestWake();
  actions[b.dataset.act]?.();
});

async function abort() {
  const a = A();
  const done = a.entries.filter(e => !e.skipped).length;
  const opts = [{ label: 'Weiter trainieren', value: 'cont', cls: 'ghost' }];
  if (done) opts.push({ label: 'Speichern & beenden', value: 'save', cls: 'primary' });
  opts.push({ label: done ? 'Verwerfen' : 'Beenden', value: 'drop', cls: 'danger' });
  const r = await choice('Training beenden?', done ? `${done} ${done === 1 ? 'Satz ist' : 'Sätze sind'} schon geschafft.` : 'Es ist noch kein Satz eingetragen.', opts);
  if (!A()) return;
  if (r === 'save') { saveHistory(false); state.active = null; save(); close(); toast('Im Verlauf gespeichert'); }
  else if (r === 'drop') { state.active = null; save(); close(); }
}

function saveHistory(completed, finishedAt = Date.now()) {
  const a = A();
  const rec = {
    id: uid(), workoutId: a.workoutId, workoutName: a.workoutName,
    startedAt: a.startedAt, finishedAt, duration: Math.round((finishedAt - a.startedAt) / 1000),
    entries: a.entries, completed,
  };
  state.history.unshift(rec);
  return rec;
}

function finish(quiet) {
  const a = A();
  const end = Math.min(Date.now(), a.stepStart || Date.now());
  const rec = saveHistory(true, quiet ? end : Date.now());
  state.active = null;
  save();
  sound.stopTrack();
  releaseWake();
  if (!quiet) {
    sound.play('finish');
    setTimeout(() => sound.speak('Training geschafft. Stark gemacht!', { interrupt: true }), 900);
  }
  renderSummary(rec);
}

// ---------- Tonspur für gesperrten Bildschirm ----------
function syncTrack(force = false) {
  if (state.settings.soundMode !== 'lock') return;
  const a = A();
  if (!a) { sound.stopTrack(); return; }
  const st = a.steps[a.idx];
  if (!isTimed(st) || a.paused) { sound.stopTrack(); return; }
  if (!force && sound.trackActive()) return;
  const cues = [];
  let t = (a.endAt - Date.now()) / 1000;
  let i = a.idx;
  let cur = st;
  for (;;) {
    if (state.settings.countdown && stepDur(cur) >= 4) for (const k of [3, 2, 1]) if (t - k >= 0) cues.push({ t: t - k, name: 'tick' });
    const next = a.steps[i + 1];
    cues.push({ t: Math.max(0, t), name: !next ? 'finish' : next.type === 'set' ? 'go' : 'end' });
    if (!next || !isTimed(next) || t > 1200) break;
    i++;
    cur = next;
    t += stepDur(next);
  }
  const title = st.type === 'pause' ? 'Pause' : st.type === 'warmup' ? 'Aufwärmen' : st.name;
  sound.playTrack(Math.max(0, t), cues, `${title} – ${a.workoutName}`);
}

// ---------- Bildschirm wach halten ----------
async function requestWake() {
  if (state.settings.wakeLock && 'wakeLock' in navigator && !wake && document.visibilityState === 'visible') {
    try {
      wake = await navigator.wakeLock.request('screen');
      wake.addEventListener('release', () => { wake = null; updateBadge(); });
    } catch { wake = null; }
  }
  updateBadge();
}

function releaseWake() {
  try { if (wake) wake.release(); } catch { /* egal */ }
  wake = null;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && A() && isOpen()) {
    sound.resume();
    requestWake();
    tick();
  }
});

function badgeInfo() {
  if (state.settings.soundMode === 'lock') return { icon: '🔒', text: 'Klingelt auch gesperrt', long: 'Pausen laufen als Tonspur. Du kannst das Handy sperren, die Pieptöne kommen trotzdem.' };
  if (wake) return { icon: '🔆', text: 'Bildschirm bleibt an', long: 'Der Bildschirm geht während des Trainings nicht aus, Töne kommen über die Musik.' };
  if (!state.settings.wakeLock) return { icon: '💤', text: 'Bildschirm kann ausgehen', long: '„Bildschirm wach halten“ ist in den Einstellungen aus.' };
  return { icon: '⚠️', text: 'Bildschirm kann ausgehen', long: 'Dein Browser kann den Bildschirm nicht wach halten. Stell in den iPhone-Einstellungen „Automatische Sperre“ auf „Nie“ oder tippe ab und zu.' };
}

function updateBadge() {
  if (!refs.badge) return;
  const b = badgeInfo();
  refs.badge.textContent = `${b.icon} ${b.text}`;
}

// ---------- Darstellung ----------
function flash() {
  const s = root.firstElementChild;
  if (!s) return;
  s.classList.remove('flash');
  void s.offsetWidth;
  s.classList.add('flash');
}

function updateTimer(rem, D) {
  if (refs.num) refs.num.textContent = fmtClock(rem);
  if (refs.fg) refs.fg.style.strokeDashoffset = (RING * (1 - Math.max(0, Math.min(1, rem / D)))).toFixed(1);
}

function updateElapsed() {
  const a = A();
  if (!a || !refs.elapsed) return;
  refs.elapsed.textContent = fmtClock((Date.now() - a.startedAt) / 1000);
}

function renderStep() {
  const a = A();
  if (!a) return;
  const st = a.steps[a.idx];
  if (!st) return;
  const kind = st.type === 'set' ? st.mode === 'time' ? 'time' : 'reps' : st.type;
  const nx = nextSetAfter(a.idx);
  const setsDone = a.steps.slice(0, a.idx).filter(s => s.type === 'set').length;
  const setsTotal = a.steps.filter(s => s.type === 'set').length;
  const pct = Math.round(a.idx / a.steps.length * 100);
  const b = badgeInfo();

  let phase = '', title = '', sub = '', center = '', buttons = '', next = '';
  const pauseBtn = `<button class="btn ses-btn" data-act="pause">${a.paused ? '▶ Weiter' : '⏸ Pause'}</button>`;

  if (st.type === 'warmup') {
    phase = 'Aufwärmen';
    title = 'Locker machen';
    sub = nx ? `Danach: ${nx.name}` : '';
    buttons = `${pauseBtn}<button class="btn ses-btn" data-act="skip">Los geht's ⏭</button>`;
  } else if (st.type === 'pause') {
    phase = 'Pause';
    title = nx ? nx.name : 'Gleich geschafft';
    sub = nx ? [setLabel(nx), target(nx)].filter(Boolean).join(' · ') : '';
    buttons = `${pauseBtn}<button class="btn ses-btn" data-act="plus">+15 s</button><button class="btn ses-btn" data-act="skip">Weiter ⏭</button>`;
  } else {
    phase = setLabel(st) || 'Übung';
    title = st.name;
    sub = st.note;
    const after = nextSetAfter(a.idx);
    next = after ? `Danach: ${after.name}${after.sets > 1 ? ` · Satz ${after.set}` : ''}` : 'Letzter Satz!';
    if (kind === 'time') {
      buttons = `${pauseBtn}<button class="btn ses-btn primary" data-act="early">✓ Fertig</button>`;
    } else {
      buttons = `<button class="btn ses-btn primary big" data-act="done-reps">✓ Fertig – ${a.reps} Wdh.</button>`;
    }
  }

  if (isTimed(st)) {
    const rem = a.paused ? a.remaining / 1000 : (a.endAt - Date.now()) / 1000;
    center = `<div class="ring${a.paused ? ' is-paused' : ''}">
      <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="ring-bg" cx="50" cy="50" r="45"/><circle class="ring-fg" cx="50" cy="50" r="45" stroke-dasharray="${RING.toFixed(1)}"/></svg>
      <div class="ring-num">${fmtClock(rem)}</div>
      <div class="ring-lbl">${a.paused ? 'pausiert' : kind === 'time' ? 'halten' : st.type === 'pause' ? 'durchatmen' : 'bereit machen'}</div>
    </div>`;
  } else {
    center = `<div class="reps">
      <button class="round-btn" data-act="rep-minus" aria-label="eine weniger">−</button>
      <div class="reps-box"><div class="reps-num">${a.reps}</div><div class="reps-lbl">Wiederholungen</div></div>
      <button class="round-btn" data-act="rep-plus" aria-label="eine mehr">+</button>
    </div>
    <div class="reps-hint">Ziel: ${st.value}</div>`;
  }

  root.innerHTML = `<div class="ses ses--${kind}">
    <header class="ses-top">
      <button class="icon-btn" data-act="close" aria-label="Training beenden">✕</button>
      <div class="ses-title"><b>${esc(a.workoutName)}</b><span>Satz ${Math.min(setsDone + (st.type === 'set' ? 1 : 0), setsTotal)}/${setsTotal} · <span class="el">${fmtClock((Date.now() - a.startedAt) / 1000)}</span></span></div>
      <button class="badge" data-act="badge">${b.icon}</button>
    </header>
    <div class="ses-progress"><div style="width:${pct}%"></div></div>
    <main class="ses-main">
      <div class="ses-phase">${esc(phase)}</div>
      <div class="ses-name">${esc(title)}</div>
      ${sub ? `<div class="ses-sub">${esc(sub)}</div>` : ''}
      ${center}
    </main>
    <footer class="ses-foot">
      ${next ? `<div class="ses-next">${esc(next)}</div>` : ''}
      <div class="ses-actions">${buttons}</div>
      ${kind === 'reps' || kind === 'time' ? '<button class="link-btn" data-act="skip">Satz überspringen</button>' : ''}
      <div class="ses-badge" data-act="badge">${b.icon} ${b.text}</div>
    </footer>
  </div>`;

  refs = {
    num: root.querySelector('.ring-num'),
    fg: root.querySelector('.ring-fg'),
    elapsed: root.querySelector('.el'),
    badge: root.querySelector('.ses-badge'),
    reps: root.querySelector('.reps-num'),
    repsBtn: root.querySelector('[data-act="done-reps"]'),
    repsHint: root.querySelector('.reps-hint'),
  };
  if (isTimed(st)) updateTimer(a.paused ? a.remaining / 1000 : (a.endAt - Date.now()) / 1000, stepDur(st));
  if (kind === 'reps') setReps(a.reps);
}

function renderSummary(rec) {
  const done = rec.entries.filter(e => !e.skipped);
  const reps = done.filter(e => e.mode === 'reps').reduce((s, e) => s + e.actual, 0);
  const secs = done.filter(e => e.mode === 'time').reduce((s, e) => s + e.actual, 0);
  const prev = state.history.find(h => h.id !== rec.id && h.workoutId === rec.workoutId && h.completed);
  let cmp = '';
  if (prev) {
    const pr = prev.entries.filter(e => !e.skipped && e.mode === 'reps').reduce((s, e) => s + e.actual, 0);
    const diff = reps - pr;
    if (pr || reps) cmp = diff > 0 ? `🔥 ${diff} Wiederholungen mehr als letztes Mal` : diff < 0 ? `${-diff} Wiederholungen weniger als letztes Mal – nächstes Mal wieder!` : 'Genau so viele Wiederholungen wie letztes Mal';
  }
  refs = {};
  root.innerHTML = `<div class="ses ses--done">
    <main class="ses-main done">
      <div class="done-emoji">💪</div>
      <h1>Geschafft!</h1>
      <p class="muted">${esc(rec.workoutName)}</p>
      <div class="stat-row">
        <div><b>${fmtClock(rec.duration)}</b><span>Dauer</span></div>
        <div><b>${done.length}</b><span>Sätze</span></div>
        <div><b>${reps || fmtSec(secs)}</b><span>${reps ? 'Wiederholungen' : 'gehalten'}</span></div>
      </div>
      ${cmp ? `<p class="cmp">${esc(cmp)}</p>` : ''}
      <div class="done-list">${entriesHTML(rec.entries)}</div>
    </main>
    <footer class="ses-foot"><div class="ses-actions"><button class="btn primary big" data-act="finish-close">Fertig</button></div></footer>
  </div>`;
}

// Datenhaltung: alles liegt als JSON im localStorage dieses Geräts.
const KEY = 'rufit.v1';

export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const DEFAULT_SETTINGS = {
  soundMode: 'mix',   // mix = über Musik legen | loud = immer laut | lock = auch gesperrt (Tonspur)
  volume: 0.9,
  speech: true,
  countdown: true,
  wakeLock: true,
  transition: 5,      // Mindestzeit zwischen zwei Sätzen, wenn eine Übung keine Pause hat
  secPerRep: 3,       // nur für die Dauer-Schätzung
};

export function seedState() {
  const mk = (name, mode, value, pause, sets, note = '') => ({ id: uid(), name, mode, value, pause, sets, note });
  const ex = {
    // Beine
    knie: mk('Kniebeugen', 'reps', 15, 60, 3, 'Füße schulterbreit, Rücken gerade'),
    ausfall: mk('Ausfallschritte', 'reps', 10, 60, 3, 'je Bein'),
    bridge: mk('Hüftheben', 'reps', 15, 45, 3, 'auf dem Rücken liegend, Po hochdrücken'),
    waden: mk('Wadenheben', 'reps', 20, 30, 3),
    wand: mk('Wandsitzen', 'time', 45, 60, 2, 'Knie im rechten Winkel'),
    // Oberkörper
    liege: mk('Liegestütze', 'reps', 10, 60, 3, 'zu schwer? Knie auf den Boden'),
    klimm: mk('Klimmzüge', 'reps', 6, 90, 3, 'ohne Stange: Rudern unter einem Tisch'),
    dips: mk('Dips', 'reps', 10, 90, 3, 'an Stuhl, Bank oder Barren'),
    pike: mk('Schulter-Liegestütze', 'reps', 8, 60, 3, 'Po hoch, Kopf Richtung Boden'),
    // Rumpf
    crunch: mk('Crunches', 'reps', 20, 45, 3),
    bein: mk('Beinheben', 'reps', 12, 45, 3, 'im Liegen, unterer Rücken bleibt am Boden'),
    plank: mk('Unterarmstütz', 'time', 45, 45, 3, 'Körper gerade wie ein Brett'),
    seit: mk('Seitstütz', 'time', 30, 15, 2, 'Satz 1 links, Satz 2 rechts'),
    climber: mk('Bergsteiger', 'time', 30, 30, 3, 'Knie im Wechsel zur Brust, zügig'),
    // Ausdauer
    hampel: mk('Hampelmann', 'time', 40, 20, 3),
    burpee: mk('Burpees', 'time', 30, 30, 3, 'in deinem Tempo, sauber bleiben'),
    skip: mk('Knieheben auf der Stelle', 'time', 40, 20, 3, 'Knie hoch, Arme mitnehmen'),
    // Dehnen
    dVorn: mk('Dehnen: Oberschenkel vorne', 'time', 60, 0, 1, 'je Seite 30 Sekunden'),
    dHinten: mk('Dehnen: Oberschenkel hinten', 'time', 60, 0, 1, 'je Seite 30 Sekunden'),
    dHuefte: mk('Dehnen: Hüfte', 'time', 60, 0, 1, 'Ausfallschritt, Hüfte nach vorne schieben, je Seite 30 s'),
    dBrust: mk('Dehnen: Brust & Schultern', 'time', 45, 0, 1, 'Hände hinter dem Rücken verschränken'),
    dKind: mk('Dehnen: Rücken', 'time', 60, 0, 1, 'Kindhaltung: auf die Fersen setzen, Arme lang nach vorne'),
  };
  const now = Date.now();
  const w = (name, warmup, items) => ({ id: uid(), name, warmup, items: items.map(e => e.id), createdAt: now });
  return {
    version: 1,
    seedVersion: 2,
    exercises: Object.values(ex),
    workouts: [
      w('Ganzkörper', 60, [ex.knie, ex.liege, ex.ausfall, ex.bridge, ex.plank]),
      w('Oberkörper', 60, [ex.liege, ex.klimm, ex.dips, ex.pike, ex.plank]),
      w('Beine & Po', 60, [ex.knie, ex.ausfall, ex.bridge, ex.waden, ex.wand]),
      w('Bauch & Rumpf', 30, [ex.crunch, ex.bein, ex.plank, ex.seit, ex.climber]),
      w('Ausdauer (HIIT)', 30, [ex.hampel, ex.burpee, ex.climber, ex.skip]),
      w('Dehnen', 0, [ex.dVorn, ex.dHinten, ex.dHuefte, ex.dBrust, ex.dKind]),
    ],
    history: [],
    settings: { ...DEFAULT_SETTINGS },
    active: null,
    ui: {},
  };
}

function normalize(s) {
  s.version = 1;
  s.exercises = Array.isArray(s.exercises) ? s.exercises : [];
  s.workouts = Array.isArray(s.workouts) ? s.workouts : [];
  s.history = Array.isArray(s.history) ? s.history : [];
  s.settings = { ...DEFAULT_SETTINGS, ...(s.settings || {}) };
  s.active = s.active || null;
  s.ui = s.ui || {};
  return s;
}

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = normalize(JSON.parse(raw));
      // Alte Beispieldaten (Version 1.0.0), noch unbenutzt → durch die neuen ersetzen
      const old = !s.seedVersion && !s.history.length && !s.active
        && s.workouts.map(x => x.name).join('|') === 'Ganzkörper|Klimmzugtag|Dehnen';
      if (!old) return s;
      const fresh = normalize(seedState());
      fresh.settings = s.settings;
      fresh.ui = { ...s.ui, tab: 'trainings' };
      try { localStorage.setItem(KEY, JSON.stringify(fresh)); } catch { /* egal */ }
      return fresh;
    }
  } catch (e) { console.error('Laden fehlgeschlagen', e); }
  const s = normalize(seedState());
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* egal */ }
  return s;
}

export const state = load();

let warned = false;
export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); }
  catch (e) { if (!warned) { warned = true; alert('Speichern fehlgeschlagen: ' + e.message); } }
}

export function replaceState(next) {
  for (const k of Object.keys(state)) delete state[k];
  Object.assign(state, normalize(next));
  save();
}

export const exById = id => state.exercises.find(e => e.id === id);
export const wById = id => state.workouts.find(w => w.id === id);

// Ablauf eines Trainings als Liste von Schritten: Aufwärmen → Satz → Pause → Satz …
export function buildSteps(w) {
  const t = Math.max(0, state.settings.transition | 0);
  const items = (w.items || []).map(exById).filter(Boolean);
  const steps = [];
  if (w.warmup > 0 && items.length) steps.push({ type: 'warmup', duration: w.warmup | 0 });
  items.forEach((ex, i) => {
    const sets = Math.max(1, ex.sets | 0);
    for (let s = 1; s <= sets; s++) {
      steps.push({ type: 'set', exId: ex.id, name: ex.name, mode: ex.mode, value: Math.max(1, ex.value | 0), set: s, sets, note: ex.note || '' });
      const last = i === items.length - 1 && s === sets;
      if (!last) {
        const p = Math.max(ex.pause | 0, t);
        if (p > 0) steps.push({ type: 'pause', duration: p });
      }
    }
  });
  return steps;
}

export function estimateSeconds(w) {
  const spr = state.settings.secPerRep || 3;
  return buildSteps(w).reduce((sum, st) => sum + (st.type === 'set' ? (st.mode === 'reps' ? st.value * spr : st.value) : st.duration), 0);
}

// ---------- Formatierung ----------
const p2 = n => String(n).padStart(2, '0');

export function fmtClock(sec) {
  sec = Math.max(0, Math.ceil(sec));
  const h = Math.floor(sec / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return (h ? h + ':' + p2(m) : m) + ':' + p2(s);
}

export function fmtDur(sec) {
  sec = Math.round(sec);
  if (sec < 60) return sec + ' s';
  const m = Math.round(sec / 60);
  if (m < 60) return m + ' min';
  return Math.floor(m / 60) + ':' + p2(m % 60) + ' h';
}

export function fmtSec(sec) {
  sec = Math.round(sec);
  if (sec < 60) return sec + ' s';
  const m = Math.floor(sec / 60), s = sec % 60;
  return s ? `${m}:${p2(s)} min` : `${m} min`;
}

export function speakDur(sec) {
  if (sec < 60) return sec + ' Sekunden';
  const m = Math.floor(sec / 60), s = sec % 60;
  const ms = m === 1 ? 'eine Minute' : m + ' Minuten';
  return s ? `${ms} ${s}` : ms;
}

export const valueLabel = (mode, v) => mode === 'reps' ? `${v} Wdh.` : fmtSec(v);

export function exSummary(ex) {
  return `${ex.sets} × ${valueLabel(ex.mode, ex.value)} · ${ex.pause ? ex.pause + ' s Pause' : 'ohne Pause'}`;
}

export function dayKey(ts) {
  const d = new Date(ts);
  return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
}

export function relDay(ts) {
  const a = new Date(); a.setHours(0, 0, 0, 0);
  const b = new Date(ts); b.setHours(0, 0, 0, 0);
  const diff = Math.round((a - b) / 864e5);
  if (diff === 0) return 'heute';
  if (diff === 1) return 'gestern';
  if (diff < 7) return `vor ${diff} Tagen`;
  return new Date(ts).toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

export function fmtDateTime(ts) {
  const d = new Date(ts);
  return d.toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }) + ' · ' + p2(d.getHours()) + ':' + p2(d.getMinutes());
}

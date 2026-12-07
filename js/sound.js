// Töne, Sprachansagen, Vibration und die Tonspur für den gesperrten Bildschirm.
//
// Ton-Modi:
//  mix  – audioSession "ambient": mischt sich mit Musik (Spotify läuft weiter).
//         Auf dem iPhone folgt das dem Lautlos-Schalter.
//  loud – audioSession "playback": klingt auch im Lautlos-Modus, pausiert Musik.
//  lock – wie loud, zusätzlich laufen Pausen/Zeitübungen als <audio>-Tonspur,
//         die auch bei gesperrtem Bildschirm weiterspielt.
import { state } from './store.js';

// [Frequenz, Start, Dauer] in Sekunden
export const PATTERNS = {
  tick: [[880, 0, 0.12]],
  go: [[988, 0, 0.16], [1319, 0.2, 0.16], [1760, 0.4, 0.38]],
  end: [[784, 0, 0.22], [523, 0.27, 0.45]],
  finish: [[523, 0, 0.16], [659, 0.18, 0.16], [784, 0.36, 0.16], [1047, 0.54, 0.65]],
};
const VIBRATE = { tick: [40], go: [220, 100, 220], end: [400], finish: [200, 100, 200, 100, 500] };

const AC = window.AudioContext || window.webkitAudioContext;
let ctx = null;
let sessionType = null;
let speechPrimed = false;
let primed = false;
let voice = null;

const audioEl = new Audio();
audioEl.preload = 'auto';
audioEl.setAttribute('playsinline', '');
let trackUrl = null;
let trackOn = false;
audioEl.addEventListener('ended', () => { trackOn = false; });

const wantedType = () => (state.settings.soundMode === 'mix' ? 'ambient' : 'playback');

// Muss bei jeder Berührung aufgerufen werden: iOS erlaubt Ton nur nach einer Geste.
export function unlock() {
  const t = wantedType();
  if (navigator.audioSession && sessionType !== t) {
    try { navigator.audioSession.type = t; sessionType = t; } catch { /* älteres iOS */ }
  }
  if (AC) {
    if (!ctx) { try { ctx = new AC(); } catch { ctx = null; } }
    if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
  }
  if (!speechPrimed && 'speechSynthesis' in window) {
    speechPrimed = true;
    try { const u = new SpeechSynthesisUtterance(' '); u.volume = 0; speechSynthesis.speak(u); } catch { /* egal */ }
  }
  if (state.settings.soundMode === 'lock' && !primed) {
    primed = true;
    setSrc(renderTrack(0.2, []));
    const p = audioEl.play();
    if (p && p.catch) p.catch(() => { primed = false; });
  }
}

export function resume() {
  if (ctx && ctx.state !== 'running') ctx.resume().catch(() => {});
}

export function modeChanged() {
  stopTrack();
  sessionType = null;
  primed = false;
  if (ctx) { try { ctx.close(); } catch { /* egal */ } ctx = null; }
}

function tone(f, start, dur, v) {
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = 'square';
  o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(v, start + 0.012);
  g.gain.setValueAtTime(v, start + Math.max(0.02, dur - 0.04));
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  o.connect(g);
  g.connect(ctx.destination);
  o.start(start);
  o.stop(start + dur + 0.05);
}

export function vibrate(name) {
  try { if (navigator.vibrate && VIBRATE[name]) navigator.vibrate(VIBRATE[name]); } catch { /* egal */ }
}

export function play(name) {
  vibrate(name);
  if (trackActive()) return; // die Tonspur enthält den Ton schon
  if (!ctx) return;
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  try {
    const v = Math.max(0.0002, state.settings.volume * 0.45);
    const t0 = ctx.currentTime + 0.03;
    for (const [f, off, dur] of PATTERNS[name] || []) tone(f, t0 + off, dur, v);
  } catch (e) { console.warn('Ton', e); } // Ton darf den Ablauf nie blockieren
}

// ---------- Sprache ----------
function pickVoice() {
  const vs = speechSynthesis.getVoices();
  voice = vs.find(v => v.lang === 'de-DE' && v.localService) || vs.find(v => (v.lang || '').toLowerCase().startsWith('de')) || null;
}
if ('speechSynthesis' in window) {
  pickVoice();
  if (speechSynthesis.addEventListener) speechSynthesis.addEventListener('voiceschanged', pickVoice);
}

export function speak(text, { interrupt = false } = {}) {
  if (!text || !state.settings.speech || !('speechSynthesis' in window)) return;
  try {
    if (interrupt) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'de-DE';
    if (voice) u.voice = voice;
    u.rate = 1.05;
    u.volume = Math.min(1, state.settings.volume + 0.1);
    speechSynthesis.speak(u);
  } catch { /* egal */ }
}

export function stopSpeech() {
  try { if ('speechSynthesis' in window) speechSynthesis.cancel(); } catch { /* egal */ }
}

// ---------- Tonspur (WAV, 8 kHz, 8 Bit mono) ----------
export function renderTrack(totalSec, cues) {
  const sr = 8000;
  const n = Math.ceil((Math.max(0, totalSec) + 1.5) * sr);
  const buf = new ArrayBuffer(44 + n);
  const dv = new DataView(buf);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) dv.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); dv.setUint32(4, 36 + n, true); w(8, 'WAVE');
  w(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
  w(36, 'data'); dv.setUint32(40, n, true);
  const d = new Uint8Array(buf, 44);
  d.fill(128);
  const amp = 115 * Math.max(0.1, state.settings.volume);
  for (const c of cues) {
    for (const [f, off, dur] of PATTERNS[c.name] || []) {
      const s0 = Math.round((c.t + off) * sr);
      const len = Math.round(dur * sr);
      for (let k = 0; k < len; k++) {
        const i = s0 + k;
        if (i < 0 || i >= n) continue;
        const env = Math.min(1, k / 40, (len - k) / 40);
        const x = Math.sin(2 * Math.PI * f * k / sr);
        const val = (x >= 0 ? 0.6 : -0.6) + x * 0.4;
        d[i] = Math.max(0, Math.min(255, 128 + Math.round(amp * env * val)));
      }
    }
  }
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

function setSrc(url) {
  if (trackUrl) URL.revokeObjectURL(trackUrl);
  trackUrl = url;
  audioEl.src = url;
}

export function playTrack(totalSec, cues, title = 'Training') {
  try { setSrc(renderTrack(totalSec, cues)); } catch (e) { console.warn('Tonspur', e); return; }
  try { audioEl.currentTime = 0; } catch { /* egal */ }
  trackOn = true;
  const p = audioEl.play();
  if (p && p.catch) p.catch(e => { trackOn = false; console.warn('Tonspur', e); });
  if ('mediaSession' in navigator) {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title, artist: 'Ru-Fitness',
        artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
      });
    } catch { /* egal */ }
  }
}

export function trackActive() {
  return trackOn && !audioEl.paused;
}

export function stopTrack() {
  trackOn = false;
  try { audioEl.pause(); } catch { /* egal */ }
}

export function setMediaHandlers({ play: onPlay, pause: onPause }) {
  if (!('mediaSession' in navigator)) return;
  try {
    navigator.mediaSession.setActionHandler('play', onPlay);
    navigator.mediaSession.setActionHandler('pause', onPause);
  } catch { /* egal */ }
}

export function test() {
  unlock();
  if (state.settings.soundMode === 'lock') {
    playTrack(2.2, [{ t: 0.2, name: 'tick' }, { t: 1.0, name: 'go' }], 'Ton-Test');
  } else {
    play('go');
  }
  setTimeout(() => speak('So klingt dein Trainer. Weiter geht\'s!'), 1100);
}

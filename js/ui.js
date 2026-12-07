// Kleine Oberflächen-Bausteine: Bottom-Sheets, Dialoge, Toasts, Zahlen-Stepper.
import { fmtSec } from './store.js';

export const $ = (s, r = document) => r.querySelector(s);

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function sheet({ title = '', body = '', actions = [], full = false, onMount, onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'sheet-wrap' + (full ? ' full' : '');
  wrap.innerHTML = `<div class="sheet-backdrop"></div>
    <div class="sheet" role="dialog" aria-modal="true">
      <div class="sheet-head"><h2>${esc(title)}</h2><button class="icon-btn sheet-x" aria-label="Schließen">✕</button></div>
      <div class="sheet-body"></div>
      <div class="sheet-actions"></div>
    </div>`;
  const bodyEl = wrap.querySelector('.sheet-body');
  if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.append(body);
  const actEl = wrap.querySelector('.sheet-actions');
  let closed = false;
  const api = { el: wrap, body: bodyEl, close };
  for (const a of actions) {
    const b = document.createElement('button');
    b.className = 'btn ' + (a.cls || '');
    b.textContent = a.label;
    b.onclick = async () => {
      const r = a.onClick ? await a.onClick(api) : undefined;
      if (r !== false) close();
    };
    actEl.append(b);
  }
  if (!actions.length) actEl.remove();
  function close() {
    if (closed) return;
    closed = true;
    wrap.classList.remove('open');
    setTimeout(() => wrap.remove(), 220);
    onClose && onClose();
  }
  wrap.querySelector('.sheet-backdrop').onclick = close;
  wrap.querySelector('.sheet-x').onclick = close;
  document.body.append(wrap);
  requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.add('open')));
  onMount && onMount(api);
  return api;
}

export function choice(title, text, options) {
  return new Promise(res => {
    let done = false;
    sheet({
      title,
      body: text ? `<p>${esc(text)}</p>` : '',
      actions: options.map(o => ({ label: o.label, cls: o.cls, onClick: () => { done = true; res(o.value); } })),
      onClose: () => { if (!done) res(null); },
    });
  });
}

export async function confirmDlg(text, { ok = 'OK', danger = false, title = 'Sicher?' } = {}) {
  const r = await choice(title, text, [
    { label: 'Abbrechen', value: false, cls: 'ghost' },
    { label: ok, value: true, cls: danger ? 'danger' : 'primary' },
  ]);
  return r === true;
}

let toastTimer;
export function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; document.body.append(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}

export function stepper(name, value, { min = 0, max = 9999, step = 1, unit = '' } = {}) {
  return `<div class="stepper" data-name="${name}" data-min="${min}" data-max="${max}" data-step="${step}">
    <button type="button" class="st-btn" data-d="-1" aria-label="weniger">−</button>
    <label class="st-val"><input type="number" inputmode="numeric" pattern="[0-9]*" name="${name}" value="${value}" min="${min}" max="${max}"><span>${esc(unit)}</span></label>
    <button type="button" class="st-btn" data-d="1" aria-label="mehr">+</button>
  </div>`;
}

export function wireSteppers(root, onChange) {
  root.querySelectorAll('.stepper').forEach(s => {
    if (s.dataset.wired) return;
    s.dataset.wired = '1';
    const inp = s.querySelector('input');
    const step = +s.dataset.step, min = +s.dataset.min, max = +s.dataset.max;
    const set = v => {
      v = Math.max(min, Math.min(max, Math.round(v)));
      inp.value = v;
      onChange && onChange(s.dataset.name, v);
    };
    s.querySelectorAll('.st-btn').forEach(b => {
      let t, iv;
      const fire = () => set((parseInt(inp.value, 10) || 0) + step * (+b.dataset.d));
      const stop = () => { clearTimeout(t); clearInterval(iv); };
      b.addEventListener('pointerdown', e => {
        e.preventDefault();
        fire();
        stop();
        t = setTimeout(() => { iv = setInterval(fire, 90); }, 450);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, stop));
    });
    inp.addEventListener('change', () => set(parseInt(inp.value, 10) || 0));
    inp.addEventListener('focus', () => inp.select());
  });
}

export const readInt = (root, name) => parseInt(root.querySelector(`[name="${name}"]`)?.value, 10) || 0;

// Sätze einer Einheit nach Übung gruppiert (Verlauf und Abschluss-Bildschirm)
export function groupEntries(entries) {
  const groups = [];
  for (const e of entries) {
    let g = groups.find(g => g.name === e.name && g.mode === e.mode);
    if (!g) groups.push(g = { name: e.name, mode: e.mode, es: [] });
    g.es.push(e);
  }
  return groups;
}

export function entriesHTML(entries) {
  const groups = groupEntries(entries);
  if (!groups.length) return '<p class="muted">Keine Sätze eingetragen.</p>';
  return groups.map(g => {
    const done = g.es.filter(e => !e.skipped);
    const total = done.reduce((s, e) => s + e.actual, 0);
    const chips = g.es.map(e => {
      if (e.skipped) return '<span class="chip skip" title="übersprungen">–</span>';
      const cls = e.actual < e.planned ? 'low' : e.actual > e.planned ? 'high' : '';
      return `<span class="chip ${cls}">${g.mode === 'reps' ? e.actual : fmtSec(e.actual)}</span>`;
    }).join('');
    return `<div class="eg"><div class="eg-head"><b>${esc(g.name)}</b><span class="muted small">${g.mode === 'reps' ? total + ' Wdh.' : fmtSec(total)} · Ziel ${g.es[0].sets} × ${g.mode === 'reps' ? g.es[0].planned : fmtSec(g.es[0].planned)}</span></div><div class="chips">${chips}</div></div>`;
  }).join('');
}

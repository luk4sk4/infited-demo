import { createShell } from './shell.js';

const $ = (id) => document.getElementById(id);
const day = document.body.dataset.day, today = document.body.dataset.today;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
const api = async (path, method = 'GET') => {
  const response = await fetch(`/api/dias${path}`, { method });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? 'Infited no contesta.');
  return data;
};
const when = (iso, options) => new Intl.DateTimeFormat('es-ES', options).format(new Date(`${iso}T12:00`));
// `replace` y no un enlace normal: con una sola página en el historial, Esc puede cerrar la ventana.
const visit = (iso) => location.replace(`/dia/${iso}`);
let note, shell, all = [], month = day.slice(0, 7), bet = null;

// --- la concha ---------------------------------------------------------------------------------
function drawShell() {
  const notes = all.filter((d) => d.ready && d.day.startsWith(month));
  $('shell').replaceChildren();
  shell?.visible(false);
  shell = null;
  try {
    shell = createShell($('shell'), { notes, calm, current: notes.find((d) => d.day === day),
      onPick(picked, click) {
        if (click) return picked.day === day ? note && enter() : visit(picked.day);
        $('month').textContent = picked ? `${when(picked.day, { day: 'numeric', month: 'long' })}: ${picked.title}` : when(`${month}-01`, { month: 'long', year: 'numeric' });
      } });
  } catch (error) { console.warn('Sin WebGL: la concha no se dibuja.', error); }
  $('month').textContent = when(`${month}-01`, { month: 'long', year: 'numeric' });
  $('days').replaceChildren(...notes.map((d) => {
    const a = el('a', { href: `/dia/${d.day}`, title: d.title, textContent: Number(d.day.slice(8)), className: d.kept ? 'kept' : '' });
    a.setAttribute('aria-label', `${when(d.day, { day: 'numeric', month: 'long' })}: ${d.title}${d.kept ? ' (guardada)' : ''}`);
    if (d.day === day) a.setAttribute('aria-current', 'page');
    a.onclick = (e) => { if (e.ctrlKey || e.metaKey) return; e.preventDefault(); visit(d.day); };
    a.onpointerenter = () => shell?.mark(d);
    return el('li', {}, a);
  }));
  $('days').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' });
  const months = [...new Set(all.filter((d) => d.ready).map((d) => d.day.slice(0, 7)))].sort();
  const near = (list) => list[0];
  const prev = near(months.filter((m) => m < month).reverse()), next = near(months.filter((m) => m > month));
  $('before').disabled = !prev;
  $('after').disabled = !next;
  $('before').onclick = () => { month = prev; drawShell(); };
  $('after').onclick = () => { month = next; drawShell(); };
}

// --- antes de estar lista ------------------------------------------------------------------------
let polling;
async function load() {
  clearTimeout(polling);
  let state;
  try { state = await api(`/${day}`); } catch (error) {
    $('question').textContent = 'Infited no contesta';
    $('why').textContent = 'Comprueba que sigue abierto; lo reintento solo.';
    polling = setTimeout(load, 4000);
    return;
  }
  if (state.ready) {
    note = state.note;
    if (!all.some((d) => d.day === day && d.ready)) { all = (await api('')).days; drawShell(); }
    return show(state);
  }
  $('work').hidden = false;
  if (state.working) {
    $('question').textContent = 'La cámara de hoy está creciendo';
    $('why').textContent = 'Tarda unos minutos. Puedes cerrar: al volver estará lista.';
    if (day > today) $('question').textContent = 'La cámara de mañana está creciendo';
    $('work').replaceChildren(el('ol', {}, ...state.steps.map((s, i) => el('li', { textContent: s, className: i < state.step ? 'done' : i === state.step ? 'now' : '' }))));
    polling = setTimeout(load, 3000);
    return;
  }
  $('question').textContent = state.error ? 'La nota se ha quedado a medias' : state.can_prepare ? 'Todavía no hay nota' : 'Ese día no hubo nota';
  $('why').textContent = state.error ?? (state.can_prepare ? 'Se prepara en unos minutos con tus proyectos, clases y papers.' : 'Elige otra cámara de la concha.');
  $('work').replaceChildren(...(state.can_prepare ? [el('button', { textContent: state.error ? 'Seguir por donde iba' : 'Prepararla ahora', onclick: async (e) => { e.target.disabled = true; try { await api(`/${day}/preparar`, 'POST'); } catch (error) { $('why').textContent = error.message; } setTimeout(load, 600); } })] : []));
}

// --- la nota -------------------------------------------------------------------------------------
function show(state) {
  $('work').hidden = true;
  document.title = `${note.title} · Infited`;
  $('question').textContent = note.question;
  $('why').textContent = note.why;
  $('guess-prompt').textContent = note.guess.prompt;
  $('options').replaceChildren(...note.guess.options.map((text, i) => el('button', { type: 'button', textContent: text, onclick: () => { bet = i; enter(); } })));
  $('guess').hidden = $('skip').hidden = false;
  $('skip').onclick = () => { bet = null; enter(); };
  $('title').textContent = note.title;
  $('body').replaceChildren(...note.body.map((part) => el('section', { style: 'margin:0' }, el('h3', { textContent: part.heading }),
    el('p', {}, part.text, ...part.citations.map((n) => el('a', { className: 'cite', href: `#f${n}`, textContent: n, ariaLabel: `Fuente ${n}` }))))));
  $('bridge').textContent = note.bridge;
  $('papers-box').hidden = !note.papers.length;
  $('papers').replaceChildren(...note.papers.map((p) => {
    const item = el('li', {}, el('a', { className: 'name', href: p.url, target: '_blank', rel: 'noreferrer', textContent: p.title }),
      el('p', { className: 'who', textContent: [p.authors, p.year, p.venue, p.citation_count ? `${p.citation_count} citas` : ''].filter(Boolean).join(' · ') }),
      el('p', { textContent: `${p.summary} ${p.why}` }));
    if (p.quote) item.append(el('blockquote', { textContent: `“${p.quote}”` }));
    if (state.perfact) item.append(el('a', { className: 'open', href: `${state.perfact}/paper/${p.id}`, target: '_blank', rel: 'noreferrer', textContent: 'Leerlo en Perfact' }));
    return item;
  }));
  $('cards').replaceChildren(...note.cards.map((c) => el('details', {}, el('summary', { textContent: c.q }), el('p', { textContent: c.a }))));
  $('next').textContent = note.next;
  $('sources').replaceChildren(...note.sources.map((s, i) => el('li', { id: `f${i + 1}` }, el('a', { href: s.url, target: '_blank', rel: 'noreferrer', textContent: s.title }))));
  const quoted = note.papers.filter((p) => p.quote).length;
  $('truth').textContent = ['Texto y escena escritos por Claude a partir de estas fuentes.',
    quoted ? 'Las frases entre comillas están comprobadas, letra a letra, en el abstract del paper.' : '', ...note.warnings].filter(Boolean).join(' ');
  if (state.kept) keepDone();
}
function keepDone() {
  $('keep').disabled = true;
  $('keep').textContent = 'Guardada';
  $('kept').textContent = 'En tu bóveda. Las tarjetas ya entran en los repasos.';
}
$('keep').onclick = async () => {
  $('keep').disabled = true;
  $('kept').textContent = 'Guardando…';
  try {
    const { pushed } = await api(`/${day}/guardar`, 'POST');
    keepDone();
    if (pushed === false) $('kept').textContent = 'En tu bóveda, pero solo en este PC: no se ha podido subir a GitHub.';
  } catch (error) { $('keep').disabled = false; $('kept').textContent = error.message; }
};

// --- la escena -----------------------------------------------------------------------------------
let frame, beat = 0, p = 0, playing = false, muted = false, inside = false, last = 0, audio, clock, over = false;
const post = (message) => frame?.contentWindow?.postMessage(message, '*');
const seconds = (i) => note.seconds[i]?.length ?? Math.max(7, note.beats[i].turns.reduce((n, t) => n + t.text.length, 0) / 14);
const starts = (i) => {
  if (note.seconds[i]) return note.seconds[i].starts;
  const total = note.beats[i].turns.reduce((n, t) => n + t.text.length, 0);
  let sum = 0;
  return note.beats[i].turns.map((t) => { const at = (sum / total) * seconds(i); sum += t.text.length; return at; });
};
async function enter() {
  if (inside) return;
  inside = true;
  api(`/${day}/abierta`, 'POST').catch(() => {});
  $('read').hidden = false;
  answer();
  if (!note.has_scene) { $('title').focus({ preventScroll: true }); $('title').scrollIntoView(); inside = false; return; }
  prepareStage();
  if (note.seconds.length) audio.play().then(() => audio.pause()).catch(() => {}); // el clic da permiso al sonido
  document.body.classList.add('leaving');
  scrollTo({ top: 0, behavior: 'instant' });
  await shell?.enter();
  $('intro').hidden = true;
  $('stage').hidden = false;
  document.body.classList.remove('leaving');
  $('stage').classList.add('arriving');
  shell?.visible(false);
  shell?.leave();
  post({ type: 'visible', value: true });
  go(0, true);
}
function prepareStage() {
  if (frame) return;
  frame = el('iframe', { src: `/escena/${day}`, title: 'Escena 3D interactiva' });
  frame.setAttribute('sandbox', 'allow-scripts');
  $('stage').hidden = false; // el marco necesita tamaño para arrancar
  $('view').append(frame);
  audio = new Audio();
  audio.preload = 'auto';
  if (note.seconds.length) audio.src = `/api/dias/${day}/voz/0`;
  audio.onended = () => finish();
  $('beats').replaceChildren(...note.beats.map((b, i) => { const x = el('button', { ariaLabel: `Momento ${i + 1}: ${b.title}`, title: b.title, onclick: () => go(i, true) }, el('i')); return x; }));
}
function go(index, start) {
  beat = index;
  p = 0;
  over = false;
  $('beat').textContent = note.beats[beat].title;
  if (note.seconds.length) { audio.src = `/api/dias/${day}/voz/${beat}`; audio.muted = muted; }
  post({ type: 'beat', beat, p });
  play(start);
}
function play(value) {
  playing = value;
  $('play').classList.toggle('paused', !playing);
  $('play').ariaLabel = playing ? 'Pausar' : 'Reproducir';
  last = 0;
  if (note.seconds.length) playing ? audio.play().catch(() => play(false)) : audio.pause();
  cancelAnimationFrame(clock);
  tick(performance.now());
}
function tick(now) {
  const total = seconds(beat);
  if (note.seconds.length) p = Math.min(1, audio.currentTime / total);
  else if (playing && last) p = Math.min(1, p + (now - last) / 1000 / total);
  last = now;
  post({ type: 'beat', beat, p });
  const at = starts(beat), turn = at.findLastIndex((s) => s <= p * total + 0.05);
  const text = note.beats[beat].turns[Math.max(0, turn)].text;
  if ($('caption').textContent !== text) $('caption').textContent = text;
  [...$('beats').children].forEach((b, i) => { b.style.setProperty('--p', i < beat ? 1 : i === beat ? p : 0); i === beat ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current'); });
  if (playing) { clock = requestAnimationFrame(tick); if (!note.seconds.length && p >= 1) finish(); }
}
function finish() {
  if (!playing) return;
  p = 1;
  if (beat < note.beats.length - 1) return go(beat + 1, true);
  play(false);
  over = true;
  $('title').focus({ preventScroll: true });
  $('read').scrollIntoView();
}
$('play').onclick = () => (over ? go(0, true) : play(!playing));
$('mute').onclick = () => { muted = !muted; audio.muted = muted; $('mute').setAttribute('aria-pressed', muted); };
function answer() {
  const first = note.guess.options[note.guess.answer], right = first[0].toLowerCase() + first.slice(1);
  $('answer').hidden = false;
  $('answer').replaceChildren(el('b', { textContent: bet === null ? first : bet === note.guess.answer ? `Lo has clavado: ${right}` : `Dijiste «${note.guess.options[bet]}». Es: ${right}` }), note.guess.reveal);
}
addEventListener('message', ({ source, data }) => {
  if (!frame || source !== frame.contentWindow || !data?.infited) return;
  if (data.type === 'ready') {
    $('params').replaceChildren(...(Array.isArray(data.params) ? data.params : []).slice(0, 2).map((q) => {
      const out = el('output'), input = el('input', { type: 'range', min: q.min, max: q.max, step: q.step ?? 'any', value: q.value });
      const unit = q.unit ? ` ${q.unit}` : '', write = () => { out.textContent = `${Number(input.value).toLocaleString('es-ES', { maximumFractionDigits: 2 })}${unit}`; };
      input.oninput = () => { write(); post({ type: 'param', id: q.id, value: input.value }); };
      write();
      return el('label', {}, el('span', {}, String(q.label), out), input);
    }));
    if (data.note) $('truth').append(` En la escena: ${data.note}`);
    post({ type: 'beat', beat, p });
  }
});
new IntersectionObserver(([entry]) => {
  if (!frame || !inside) return;
  post({ type: 'visible', value: entry.isIntersecting });
  if (!entry.isIntersecting && playing) play(false);
}).observe($('stage'));

// --- salir ---------------------------------------------------------------------------------------
function home() {
  if (playing) play(false);
  inside = false;
  $('stage').hidden = $('read').hidden = true;
  $('intro').hidden = false;
  shell?.visible(true);
  scrollTo({ top: 0, behavior: 'instant' });
}
async function close() {
  if (note) await api(`/${day}/abierta`, 'POST').catch(() => {});
  window.close();
  setTimeout(() => { $('close').textContent = 'Cierra esta pestaña'; }, 400); // el navegador no deja cerrar una pestaña con historial
}
$('home').onclick = home;
$('close').onclick = close;
addEventListener('keydown', (e) => {
  if (e.key === 'Escape') return close();
  if (e.target.closest('input, button, summary, a') || $('stage').hidden || !inside || scrollY > innerHeight / 2) return;
  if (e.key === ' ') { e.preventDefault(); $('play').click(); }
  if (e.key === 'ArrowRight' && beat < note.beats.length - 1) go(beat + 1, true);
  if (e.key === 'ArrowLeft') go(Math.max(0, beat - 1), true);
});

$('date').textContent = when(day, { weekday: 'long', day: 'numeric', month: 'long' });
try { all = (await api('')).days; } catch { /* load() lo cuenta */ }
drawShell();
load();

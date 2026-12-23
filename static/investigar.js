const $ = (id) => document.getElementById(id);
const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
let current, asking = false;

async function api(path, body) {
  let response;
  try {
    response = await fetch(path, body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : undefined);
  } catch { throw new Error('Infited no contesta. Comprueba que sigue abierto.'); }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? 'Algo ha fallado. Prueba otra vez.');
  return data;
}
function say(text = '', error = false) { $('status').textContent = text; $('status').toggleAttribute('data-error', error); }
const link = (note) => el('a', { href: `#nota=${note.id}`, textContent: note.title || note.question });

function audio(note) {
  const path = `/api/notes/${note.id}/audio`;
  if (note.audio) return $('audio').replaceChildren(el('audio', { controls: true, preload: 'none', src: path, ariaLabel: 'La nota, hablada' }));
  const button = el('button', { type: 'button', textContent: 'Escucharla a dos voces', onclick: async () => {
    button.disabled = true;
    button.textContent = 'Grabando las voces, unos cinco minutos…';
    try {
      const updated = await api(path, {});
      if (current?.id === note.id) audio(updated);
    } catch (error) {
      button.disabled = false;
      button.textContent = `${error.message} Reintentar`;
    }
  } });
  $('audio').replaceChildren(button);
}
function show(note) {
  current = note;
  document.title = `${note.title} · Infited`;
  $('search').classList.add('asked');
  $('question').value = note.question;
  $('title').textContent = note.title;
  $('body').replaceChildren(...note.answer.split('\n\n').map((text) => el('p', { style: 'margin-top:24px' }, ...text.split(/(\[\d+\])/).map((bit) => {
    const n = /^\[(\d+)\]$/.exec(bit)?.[1];
    return n && note.sources[n - 1] ? el('a', { className: 'cite', href: `#f${n}`, textContent: n, ariaLabel: `Fuente ${n}`, onclick: (e) => { e.preventDefault(); $(`f${n}`).scrollIntoView({ block: 'center' }); } }) : bit;
  }))));
  $('sources').replaceChildren(...note.sources.map((s, i) => el('li', { id: `f${i + 1}` },
    /^https?:/.test(s.url) ? el('a', { href: s.url, target: '_blank', rel: 'noreferrer', textContent: s.title || s.url }) : s.title)));
  $('truth').textContent = `Escrito por Claude solo con estas fuentes. Dónde ha mirado: ${Object.entries(note.statuses ?? {}).map(([k, v]) => `${k}, ${v}`).join(' · ')}.`;
  $('connections').hidden = !note.related.length;
  $('related').replaceChildren(...note.related.map((r) => el('li', { style: 'margin-bottom:16px' }, link(r), el('div', { className: 'detail', textContent: r.reason }))));
  audio(note);
  $('result').hidden = false;
  $('tries').hidden = true;
}
async function list() {
  const notes = await api('/api/notes');
  $('saved').hidden = !notes.length;
  $('notes').replaceChildren(...notes.map((n) => el('li', {}, link(n))));
}
async function open() {
  const id = new URLSearchParams(location.hash.slice(1)).get('nota');
  if (!id) { current = undefined; $('result').hidden = true; $('search').classList.remove('asked'); return; }
  if (current?.id === id) return;
  try { show(await api(`/api/notes/${id}`)); say(); scrollTo({ top: 0, behavior: 'instant' }); } catch (error) { say(error.message, true); }
}
async function ask(question) {
  if (asking || !question.trim()) return;
  asking = $('submit').disabled = true;
  $('tries').hidden = true;
  const steps = ['Buscando en la web, Wikipedia y papers…', 'Leyendo lo que ha encontrado…', 'Escribiendo solo con lo que dicen las fuentes…'];
  let step = 0;
  say(steps[0]);
  const clock = setInterval(() => say(steps[Math.min(++step, 2)]), 9000);
  try {
    const note = await api('/api/research', { question: question.trim() });
    show(note);
    history.pushState(null, '', `#nota=${note.id}`);
    say();
    $('title').focus({ preventScroll: true });
    list().catch(() => {});
  } catch (error) { say(error.message, true); } finally { clearInterval(clock); asking = $('submit').disabled = false; }
}
$('form').onsubmit = (e) => { e.preventDefault(); ask($('question').value); };
$('question').onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('form').requestSubmit(); } };
addEventListener('hashchange', open);
addEventListener('popstate', open);

// Para empezar sin página en blanco: las preguntas que las notas diarias dejaron abiertas.
try {
  const { days } = await api('/api/dias');
  const last = days.filter((d) => d.ready).slice(-3).reverse();
  const open_ = (await Promise.all(last.map((d) => api(`/api/dias/${d.day}`)))).map((d) => d.note?.next).filter(Boolean);
  $('tries').replaceChildren(...open_.map((q) => el('li', {}, el('button', { type: 'button', textContent: q, onclick: () => { $('question').value = q; ask(q); } }))));
  $('tries').hidden = !open_.length || Boolean(location.hash);
} catch { /* sin sugerencias */ }
list().catch((error) => say(error.message, true));
open();
if (!location.hash) $('question').focus();

// El servidor de la demo: contesta en la propia página, con las notas ya hechas. Nada sale del navegador.
const real = window.fetch.bind(window);
const reply = (body, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } }));
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

window.fetch = async (path, options = {}) => {
  if (typeof path !== 'string' || !path.startsWith('/api/')) return real(path, options);
  const [, kind, id, action] = path.slice(1).split('/');
  if (kind === 'dias') {
    if (!id) {
      return reply({ today: DEMO.today, days: Object.values(DEMO.notes).map((n) => ({ day: n.day, title: n.title, question: n.question, topic: n.topic, ready: true, opened: true, kept: false })) });
    }
    if (action) return reply({ ok: true });
    const note = DEMO.notes[id];
    return note ? reply({ day: id, ready: true, note, kept: false, opened: true, perfact: null }) : reply({ error: 'Esa nota no está en la demo.' }, 404);
  }
  if (kind === 'notes') return id ? reply(DEMO.asked.find((n) => n.id === id) ?? { error: 'Esa nota no está en la demo.' }) : reply(DEMO.asked);
  const { question } = JSON.parse(options.body);
  const plain = (text) => text.toLowerCase().replace(/[¿?¡!.\s]+/g, ' ').trim();
  const found = DEMO.asked.find((n) => plain(n.question) === plain(question));
  if (!found) return reply({ error: 'La demo solo tiene contestadas las preguntas de abajo. Instalado, busca y contesta la tuya en unos veinte segundos.' }, 404);
  await wait(1200);
  return reply(found);
};

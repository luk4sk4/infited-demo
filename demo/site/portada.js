// El vídeo se queda en su primera imagen si se ha pedido menos movimiento.
const video = document.getElementById('escena');
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) video.play().catch(() => {});

for (const b of document.querySelectorAll('[data-copia]')) {
  b.addEventListener('click', async () => {
    const orden = document.getElementById(b.dataset.copia);
    try {
      await navigator.clipboard.writeText(orden.textContent);
      b.textContent = 'Copiado';
    } catch {
      getSelection().selectAllChildren(orden); // sin permiso para copiar: queda seleccionado
      b.textContent = 'Seleccionado';
    }
    setTimeout(() => (b.textContent = 'Copiar'), 2000);
  });
}

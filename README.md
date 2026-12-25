# Infited: código y demo

La primera vez que usas el ordenador cada día, una nota nueva: una pregunta, tu apuesta, una escena en 3D que puedes tocar contada por dos voces, y el texto con sus papers. La prepara Claude en tu ordenador, casi siempre a partir de tus propias notas. Aquí está el código para instalarlo, con una demo que se prueba en el navegador.

**[Ver la página](https://luk4sk4.github.io/infited-demo/)** · **[Abrir la demo](https://luk4sk4.github.io/infited-demo/app/)** · **[Instalarlo](#instalarlo)**

![Un cabrestante en 3D con la cuerda enrollada y una gráfica de la fuerza que aguanta](demo/site/img/cabrestante.webp)

| La pregunta | La escena | La lectura |
|---|---|---|
| ![Una pregunta con tres respuestas y una concha en 3D](demo/site/img/pregunta.webp) | ![Una escena 3D con deslizadores](demo/site/img/escena.webp) | ![El texto con sus papers](demo/site/img/lectura.webp) |

## Qué hace

- **Una nota al día.** Cinco días por semana sale de tus proyectos, clases, papers sin leer y tarjetas que fallas. Los otros dos, de un campo que no tocas nunca.
- **Escenas 3D que calculan.** El código lo escribe Claude para cada nota, mira las capturas y lo corrige. Los deslizadores cambian la física de la escena.
- **Dos voces de España.** Ximena explica y Álvaro pregunta. Son las de Microsoft Edge, con [edge-tts](https://github.com/rany2/edge-tts): gratis, sin clave y sin gráfica.
- **Citas comprobadas en código.** Una frase entre comillas solo se enseña si aparece letra a letra en el resumen del paper.
- **«Me la quedo».** Solo entonces se guarda en tu carpeta de notas: la nota, sus tarjetas de repaso y sus papers, en Markdown para Obsidian.
- **Investigar.** Tu pregunta, contestada en unos veinte segundos solo con lo que encuentra, y con cada párrafo citado.

## Instalarlo

Solo en Windows, en PowerShell:

```powershell
irm https://raw.githubusercontent.com/luk4sk4/infited-demo/main/install.ps1 | iex
```

Lo descarga en `Infited`, dentro de tu carpeta de usuario, e instala lo que falte: [uv](https://docs.astral.sh/uv/) (que trae Python) y [Claude Code](https://claude.com/claude-code). No pide permisos de administrador. La misma línea lo pone al día sin tocar tus notas. Para abrirlo otra vez, doble clic en `INFITED.cmd`.

Usa tu suscripción de Claude, sin clave de API: ejecuta `claude auth login` una vez. Las voces piden internet y las da un servicio no oficial de Microsoft; si no contesta, la nota sale con subtítulos y se graba después.

Para que arranque con Windows y abra la nota la primera vez que uses el PC cada día, desde la carpeta de Infited:

```powershell
powershell -ExecutionPolicy Bypass -File .\arranque.ps1
```

Con `-Quitar` al final se deshace.

### Tus notas

Por defecto se guarda en `Documentos\Infited`. Para que los temas salgan de lo tuyo, pon en `INFITED_VAULT` la ruta de tu bóveda de Obsidian. Lee estas partes, y todas son opcionales:

| Dónde | Qué aprovecha |
|---|---|
| `proyectos/*.md` con `tipo: proyecto` y `estado: activo` | Las secciones «Estado» y «Preguntas de investigación» |
| `papers/<colección>/*.md` con `tipo: paper` y `estado: sin leer` | Título, resumen y enlace |
| `Horario.md` | Las líneas con fecha (`2026-12-24`) de los próximos cinco días |
| `aprender/<Tema>/*.md` | Qué has aprendido y las tarjetas `pregunta::respuesta` que más fallas |

Si la carpeta es un repositorio de git, cada nota que te quedas es un commit con su push.

Otras variables: `INFITED_LECTOR` (una frase sobre ti, para el tono), `INFITED_MODEL` y `INFITED_MODEL_3D` (modelos de Claude), `INFITED_PORT` (8791), `INFITED_DATA`, `INFITED_PERFACT`.

Los papers los busca [PERFACT](https://github.com/luk4sk4/perfact-demo). Si no está en `PERFACT`, dentro de tu carpeta de usuario, la nota sale solo con webs y lo dice.

## Cómo está hecho

```
infited.py    residente: sirve la web, prepara la nota y la abre (Flask, waitress)
  daily.py    tema → webs y papers → texto → escena → voces; cada paso se guarda en SQLite
  app.py      «Investigar» y sus notas
  vault.py    leer tu carpeta y guardar lo que te quedas
voces.py      las dos voces, con edge-tts
static/       la interfaz: concha, plató y escenas con three.js, sin compilar nada
demo/         la portada, las notas de ejemplo y el servidor simulado
```

- **La escena corre aislada.** Su código lo escribe un modelo que ha leído webs ajenas, así que va en un marco sin red ni acceso a la página. Antes de enseñarse se abre en un Edge sin ventana, y se buscan errores y pantallas vacías.
- **Claude corre sin herramientas.** Cada paso es un `claude -p` que recibe texto y devuelve JSON con una forma fija.
- **Tarda una media hora** por nota, en segundo plano, y prepara la de mañana en cuanto está la de hoy. Si se corta, sigue por donde iba.

## Cómo funciona la demo

GitHub Pages solo sirve archivos, así que `demo/mock.js` contesta dentro de la página a lo que la interfaz le pide al servidor.

| Pieza | Instalado | En la demo |
|---|---|---|
| Interfaz, escenas y voces | Las mismas | Las mismas |
| Notas | Una nueva cada día | Dos, hechas por Infited y adaptadas a un lector inventado |
| Papers y fuentes | Los que encuentra | Los que encontró: son reales |
| Investigar | Cualquier pregunta | Dos ya contestadas |
| Me la quedo | Va a tu carpeta | No guarda nada |

## Datos

Tus notas están en `data/`, en tu ordenador. Salen de él las búsquedas, a los buscadores y catálogos de papers, y lo que lee Claude (el estado de tus proyectos, tus próximas clases, los papers sin leer y las tarjetas), a Anthropic por tu sesión. El texto de la narración va a Microsoft, que lo convierte en voz. La demo no envía nada: sus voces ya están grabadas.

El texto, la escena y las respuestas las escribe un modelo: pueden tener errores. Cada nota enlaza sus fuentes y dice qué está simplificado en la escena.

## Probarlo en local

```powershell
.\start.ps1 -Install -Prepare
.venv\Scripts\python.exe -m unittest test_app test_daily
.venv\Scripts\python.exe demo\build.py
.venv\Scripts\python.exe -m unittest demo/test_demo.py
.venv\Scripts\python.exe demo\serve.py   # la demo, en http://localhost:4185
.venv\Scripts\python.exe demo\grabar.py  # solo si cambias los textos: regraba las voces (pide ffmpeg)
```

## Licencia

[AGPL-3.0](LICENSE): puedes usarlo, cambiarlo y compartirlo; si publicas una versión tuya, o la ofreces por internet, comparte también su código.

Las dependencias conservan las suyas: [three.js](https://github.com/mrdoob/three.js) (MIT) y [N8AO](https://github.com/N8python/n8ao) (CC0) van en `static/vendor`; Young Serif y Figtree tienen licencia SIL Open Font. [edge-tts](https://github.com/rany2/edge-tts) (LGPL-3.0) se instala aparte.

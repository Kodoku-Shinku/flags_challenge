# FlagQuest · Juego de banderas

Juego web en español para practicar la identificación de países y territorios por sus banderas. Incluye modo individual y partidas multijugador en tiempo real para 2–6 jugadores mediante Socket.IO.

## Requisitos

- Node.js 18 o posterior y npm.
- Navegador moderno con soporte para módulos ES, Unicode property escapes y CSS `:has()` (Chrome/Edge 105+, Safari 15.4+, Firefox 121+).

## Ejecutar en local

Desde la carpeta raíz del proyecto:

```bash
npm install
npm start
```

Abre la URL que imprime el servidor (por defecto `http://127.0.0.1:4173/`). Para cambiar el puerto usa `PORT=8080 npm start`; para detenerlo, pulsa `Ctrl+C`.

El proceso Node sirve el sitio estático desde `docs/` y también hospeda el servidor Socket.IO y el estado autoritativo de las salas. No abras los HTML con `file://` ni uses una publicación estática para el modo online.

## Probar entre varias PC en la misma red

1. En la PC anfitriona, ejecuta `npm start` desde Git Bash.
2. Averigua su dirección IPv4 local con `ipconfig` (por ejemplo, `192.168.1.25`).
3. Si Windows Firewall pregunta, permite Node.js en redes privadas.
4. En cada dispositivo, abre `http://DIRECCION-IP:4173/multiplayer.html`.
5. Una persona crea la sala y comparte el código; las demás lo introducen para unirse. El anfitrión puede iniciar cuando haya 2–6 jugadores.

Todos los dispositivos deben alcanzar la PC anfitriona en el mismo puerto. En Git Bash se puede cambiar el puerto con `PORT=8080 npm start`.

## Jugar desde Internet

El servidor debe estar desplegado en un servicio que permita procesos Node persistentes y WebSockets (por ejemplo, Render, Railway o Fly.io). Despliega este repositorio como aplicación Node, usa `npm install` durante la instalación y `npm start` como comando de arranque; el proveedor debe asignar `PORT`. Comparte la URL HTTPS del servicio y añade `/multiplayer.html`. GitHub Pages por sí solo no ejecuta Socket.IO; se necesitaría un backend público separado y configurar el cliente para conectarse a su URL.

## Pruebas

```bash
npm test
```

Las pruebas verifican normalización y validación de respuestas, integridad del catálogo, referencias locales, identificadores de interfaz y reglas de salas/cola de turnos.

## Diseño

La interfaz FlagQuest comparte una estética oscura con acentos violeta y menta, portada con banderas, tarjetas de exploradores, escenarios de juego y colecciones de destinos ganados en el duelo. Se adapta a móvil, tablet y escritorio.

`docs/src/css/design.css` concentra los tokens visuales, componentes y reglas responsive. Se carga después de los estilos base. No necesita fuentes remotas, compilación ni un framework adicional. Incluye navegación por teclado, mensajes accesibles y respeto por la preferencia de movimiento reducido.

## Publicar como sitio estático

El contenido publicable está en `docs/`. Puede alojarse en GitHub Pages seleccionando la rama del proyecto y la carpeta `/docs` en **Settings → Pages**, o copiarse a cualquier hosting estático. No es necesario subir `node_modules/`.

## Estructura

- `docs/index.html`: selector de modalidad.
- `docs/singleplayer.html`, `docs/multiplayer.html`: interfaces de juego.
- `docs/src/js/`: lógica, utilidades y catálogo de banderas.
- `docs/src/css/`: estilos propios y Bootstrap local.
- `docs/assets/`: banderas, retratos, avatar, favicon y audio.
- `scripts/serve.mjs`: servidor HTTP y Socket.IO.
- `scripts/rooms.js`: reglas de sala, turnos, respuestas y marcador del lado del servidor.
- `docs/src/js/online-multiplayer.js`: cliente en tiempo real.
- `tests/`: pruebas automatizadas con el ejecutor integrado de Node.

## Notas

- El orden de respuesta es autoritativo: el servidor procesa los pulsadores por orden de llegada. Un jugador solo responde cuando está primero en la cola; al fallar, pasa al siguiente. Cada persona tiene un intento por bandera.
- Si un jugador pierde la conexión, su plaza y progreso se conservan durante 10 minutos. Al volver a abrir el juego en el mismo navegador, el cliente intenta recuperar la sesión automáticamente; el botón «Salir de la sala» abandona de inmediato. Las salas siguen siendo volátiles: desaparecen si nadie se reconecta durante el periodo de gracia o si sale voluntariamente el último jugador. No hay cuentas, persistencia entre reinicios del servidor, chat ni garantía de conexión mientras el móvil suspende el navegador.
- El catálogo incluye países y también territorios/dependencias; la clasificación geográfica depende de los datos de `flags.js`.

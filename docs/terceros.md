# Componentes de terceros

Lista obligatoria para la entrega del hackatón (AGENTS.md §2.2 y §11). Agrega una fila cada vez que se use una librería, servicio o plantilla nueva.

| Componente | Versión | Licencia | Para qué | Previo al hackatón |
|---|---|---|---|---|
| [Node.js](https://nodejs.org/) | 24 | MIT | Entorno de ejecución; incluye `node:sqlite` y `node:test` | Sí |
| [Fastify](https://fastify.dev/) | 5.x | MIT | Servidor HTTP | Sí |
| [@fastify/static](https://github.com/fastify/fastify-static) | 11.x | MIT | Servir `diseno/` y las apps estáticas | Sí |
| [TypeScript](https://www.typescriptlang.org/) | 7.x | Apache-2.0 | Revisión de tipos (solo desarrollo) | Sí |
| [@types/node](https://github.com/DefinitelyTyped/DefinitelyTyped) | 24.x | MIT | Tipos de Node (solo desarrollo) | Sí |
| [Bricolage Grotesque](https://fonts.google.com/specimen/Bricolage+Grotesque) y [Figtree](https://fonts.google.com/specimen/Figtree) | — | SIL OFL | Tipografías, cargadas por `diseno/bundle.css` desde Google Fonts | Sí |
| [API de Pey](https://docs.pey.mx) (servicio) | OpenAPI 2026-10-20 | Servicio de terceros | Cobros CoDi y webhooks; se usa con `fetch`, sin SDK. La firma Standard Webhooks se verifica con `node:crypto` | No |
| [three.js](https://threejs.org/) | 0.187.0 | MIT | Animaciones del video (`video/animacion/vendor/three.module.js` y `three.core.js`, copiados del paquete npm `three`; licencia en `video/animacion/vendor/LICENSE-three`) | Sí |
| [Caddy](https://caddyserver.com/) (binario copiado de la imagen oficial `caddy:2-alpine`, fijada por digest) | 2.x | Apache-2.0 | Proxy inverso con TLS automático (Let's Encrypt) dentro de la imagen todo en uno de Mesa | No |
| [Let's Encrypt](https://letsencrypt.org/) (servicio) | — | Servicio de terceros | Autoridad que emite los certificados que Caddy obtiene | No |
| [Docker](https://www.docker.com/), Compose y [GHCR](https://ghcr.io) (servicio) | — | Apache-2.0 / servicio | Imagen del paquete instalable y su publicación (`.github/workflows/release.yml`) | No |
| Acciones de GitHub `docker/setup-qemu-action`, `docker/setup-buildx-action`, `docker/login-action`, `docker/build-push-action` y `softprops/action-gh-release` | v3 / v3 / v3 / v6 / v2, fijadas por SHA | Apache-2.0 / MIT | Construir y publicar la imagen multi-arquitectura y el release | No |

El sistema de diseño (`diseno/`) lo hizo el equipo durante el hackatón, sin librerías externas.

| Componente (marca configurable, `marca/fuentes/`) | Versión | Licencia | Para qué | Previo al hackatón |
|---|---|---|---|---|
| Bricolage Grotesque (`@fontsource-variable/bricolage-grotesque`) | 5.3.2 | SIL OFL 1.1 | Tipografía de las combinaciones de marca | Sí |
| Figtree (`@fontsource-variable/figtree`) | 5.3.1 | SIL OFL 1.1 | ídem | Sí |
| Playfair Display (`@fontsource-variable/playfair-display`) | 5.3.1 | SIL OFL 1.1 | ídem | Sí |
| Source Sans 3 (`@fontsource-variable/source-sans-3`) | 5.3.2 | SIL OFL 1.1 | ídem | Sí |
| Montserrat (`@fontsource-variable/montserrat`) | 5.3.1 | SIL OFL 1.1 | ídem | Sí |
| Inter (`@fontsource-variable/inter`) | 5.3.2 | SIL OFL 1.1 | ídem | Sí |
| DM Serif Display (`@fontsource/dm-serif-display`) | 5.3.1 | SIL OFL 1.1 | ídem | Sí |
| Work Sans (`@fontsource-variable/work-sans`) | 5.3.1 | SIL OFL 1.1 | ídem | Sí |
| Oswald (`@fontsource-variable/oswald`) | 5.3.1 | SIL OFL 1.1 | ídem | Sí |
| Fraunces (`@fontsource-variable/fraunces`) | 5.3.2 | SIL OFL 1.1 | ídem | Sí |
| Lora (`@fontsource-variable/lora`) | 5.3.1 | SIL OFL 1.1 | ídem | Sí |
| Merriweather (`@fontsource-variable/merriweather`) | 5.3.1 | SIL OFL 1.1 | ídem | Sí |
| Nunito (`@fontsource-variable/nunito`) | 5.3.1 | SIL OFL 1.1 | ídem | Sí |
| Josefin Sans (`@fontsource-variable/josefin-sans`) | 5.3.1 | SIL OFL 1.1 | ídem | Sí |

(Poppins tiene su fila en la tabla del logotipo, más abajo: una sola fila por fuente.) Los paquetes de [Fontsource](https://fontsource.org/) son devDependencies; `node scripts/copiar-fuentes.ts` copia solo el `.woff2` latin (variable, o 1-2 pesos) de cada familia a `marca/fuentes/` (560 KB en total, tope 800 KB) con su licencia en `marca/fuentes/licencias/`. Mesa los sirve desde su propio servidor; `/marca.css` solo declara los de la combinación elegida. El logo y la paleta de la marca de ejemplo (`marca/ejemplos/el-tejolote/`, restaurante ficticio) los hizo el equipo.

| Componente (panel del mesero) | Versión | Licencia | Para qué | Previo al hackatón |
|---|---|---|---|---|
| [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (Kazuhiko Arase) | 2.0.4 | MIT | Dibuja el QR de la mesa en el navegador, sin servicios externos. Copia sin cambios en `app/panel/vendor/qrcode.js`, con su licencia en `app/panel/vendor/LICENSE-qrcode-generator.txt` | No |

| Componente (adiciones de la entrega) | Versión | Licencia | Para qué | Previo al hackatón |
|---|---|---|---|---|
| [Google Fonts](https://fonts.google.com/) (servicio de entrega de tipografías) | — | Términos de Google Fonts; las fuentes son SIL OFL 1.1 | `diseno/bundle.css` importa Bricolage Grotesque y Figtree desde `fonts.googleapis.com`; las dos apps hacen esa petición al abrirse | Sí |
| [GitHub](https://github.com/) y GitHub Actions | — | Términos de GitHub | Repositorio público `notyorch/mesa`, issues y el flujo de CI (`.github/workflows/`) | Sí |
| Generador de QR del comensal (`app/comensal/qr.js`) | — | Código propio del equipo | Dibuja el QR del cobro sin librerías; se hizo durante el hackatón (no es de terceros; se anota para distinguirlo de `qrcode-generator`) | No |
| [Docker](https://www.docker.com/) y la imagen `node:24-slim` (`Dockerfile`, `docker-compose.yml`) | 24 | Imagen oficial de Node (MIT) | Definidos para un despliegue futuro; aún sin usar en ningún servidor | Sí |
| [Poppins](https://fonts.google.com/specimen/Poppins) vía [@fontsource/poppins](https://fontsource.org/fonts/poppins) | 5.3.1 | SIL OFL 1.1 | Tipografía del logotipo y del pie "Con tecnologías de". Solo `poppins-latin-700.woff2` copiado a `diseno/fuentes/`, con su licencia (`LICENSE-poppins.txt`); se sirve local, sin CDN. También es la fuente de texto de la combinación de marca `taqueria` (peso 700 desde esta misma copia; el peso 500 está en `marca/fuentes/`). El paquete es devDependency | No |
| Logotipo de Mesa v2 (`diseno/logo/`) | — | Diseño propio del equipo (Jorge) | Símbolo y logotipo en SVG, hechos durante el hackatón | No |

## Compatibilidad con la licencia de Mesa (AGPL-3.0-only)

Revisión del 16 de diciembre de 2026 de las licencias de `node_modules` (`npm ls` y el campo `license` de cada paquete) y de los componentes de arriba: MIT (57 paquetes), SIL OFL 1.1 (15, fuentes), BlueOak-1.0.0 (6), ISC (5), BSD-3-Clause (3) y Apache-2.0 (2: TypeScript, solo desarrollo) son compatibles con AGPL-3.0 (Apache-2.0 lo es con la versión 3). Caddy (Apache-2.0) y three.js (MIT) también. Blue Oak Model License es permisiva y se trata como compatible, pero no está en la lista de la FSF: **conviene confirmarlo con un abogado**. La imagen Docker incluye además paquetes de Debian (`node:24-slim`) con sus propias licencias, que se distribuyen como obras separadas. Servicios (API de Pey, Let's Encrypt, Google Fonts, GHCR) no se enlazan al código. No se encontró ningún componente incompatible.

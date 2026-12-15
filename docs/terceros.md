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

El sistema de diseño (`diseno/`) lo hizo el equipo durante el hackatón, sin librerías externas.

| Componente (panel del mesero) | Versión | Licencia | Para qué | Previo al hackatón |
|---|---|---|---|---|
| [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (Kazuhiko Arase) | 2.0.4 | MIT | Dibuja el QR de la mesa en el navegador, sin servicios externos. Copia sin cambios en `app/panel/vendor/qrcode.js`, con su licencia en `app/panel/vendor/LICENSE-qrcode-generator.txt` | No |

| Componente (adiciones de la entrega) | Versión | Licencia | Para qué | Previo al hackatón |
|---|---|---|---|---|
| [Google Fonts](https://fonts.google.com/) (servicio de entrega de tipografías) | — | Términos de Google Fonts; las fuentes son SIL OFL 1.1 | `diseno/bundle.css` importa Bricolage Grotesque y Figtree desde `fonts.googleapis.com`; las dos apps hacen esa petición al abrirse | Sí |
| [GitHub](https://github.com/) y GitHub Actions | — | Términos de GitHub | Repositorio público `notyorch/mesa`, issues y el flujo de CI (`.github/workflows/`) | Sí |
| Generador de QR del comensal (`app/comensal/qr.js`) | — | Código propio del equipo | Dibuja el QR del cobro sin librerías; se hizo durante el hackatón (no es de terceros; se anota para distinguirlo de `qrcode-generator`) | No |
| [Docker](https://www.docker.com/) y la imagen `node:24-slim` (`Dockerfile`, `docker-compose.yml`) | 24 | Imagen oficial de Node (MIT) | Definidos para un despliegue futuro; aún sin usar en ningún servidor | Sí |
| [Poppins](https://fonts.google.com/specimen/Poppins) vía [@fontsource/poppins](https://fontsource.org/fonts/poppins) | 5.3.1 | SIL OFL 1.1 | Tipografía del logotipo y del pie "Con tecnologías de". Solo `poppins-latin-700.woff2` copiado a `diseno/fuentes/`, con su licencia (`LICENSE-poppins.txt`); se sirve local, sin CDN. El paquete es devDependency | No |
| Logotipo de Mesa v2 (`diseno/logo/`) | — | Diseño propio del equipo (Jorge) | Símbolo y logotipo en SVG, hechos durante el hackatón | No |

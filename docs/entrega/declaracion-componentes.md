# Declaración de componentes previos y de terceros (Portal)

Obligatoria (reglamento 9 y 10.1). Se pega solo el texto entre `INICIO` y `FIN`. La lista viva está en [`docs/terceros.md`](../terceros.md); cada dato se verificó abriendo los archivos del repositorio en la rama `integracion` (versiones de `node_modules/*/package.json`, licencias en los archivos `LICENSE`).

El uso de herramientas de IA **no se declara** (reglamento 9.2 y 9.3), por eso no aparece.

**Pendientes para Jorge:** todo lo marcado `[A CONFIRMAR POR JORGE]`.

<!-- INICIO -->
# Declaración de componentes previos y de terceros: Mesa

## Qué existía antes del hackatón

- **Ninguna parte de Mesa existía antes del 14 de noviembre de 2026.** El primer commit del repositorio es del 8 de diciembre de 2026. Todo el código, el sistema de diseño y la documentación se escribieron durante el hackatón. [A CONFIRMAR POR JORGE: que no hay código, diseños o bocetos previos del equipo que se hayan reutilizado.]
- Existía antes lo de terceros que se lista abajo: Node.js, las librerías, las tipografías y el API de Pey.

## Qué se hizo durante el hackatón

Todo el contenido del repositorio https://github.com/notyorch/mesa, salvo lo de terceros:

- Backend: servidor, base de datos, motor de reglas de cobro y API (`src/`).
- Integración con el API de Pey: cliente del cobro push CoDi (`POST /codi/pn`, medio por omisión), con el QR (`POST /codi/qr`) y el enlace de pago (`POST /payment-link/create`) como opciones; receptor de webhooks con verificación de firma; conciliación por consulta (`GET /transaction/{id}`); reloj de expiración y modo simulado solo para desarrollo (`src/pey/`).
- Panel del mesero y web móvil del comensal (`app/panel/`, `app/comensal/`), incluido el generador de QR del comensal (`app/comensal/qr.js`), escrito sin librerías.
- Recibos simbólicos (no fiscales) y su vista imprimible, que se guarda en PDF con el diálogo de impresión del navegador, sin librerías (`app/recibo/`, rutas de recibo en `src/`).
- Sistema de diseño y brandbook, con tokens, CSS, JS y 22 iconos propios (`diseno/`).
- Animación del video con three.js (`video/animacion/escenas.js`), guion y pitch (`docs/`).

## Componentes de terceros

| Componente | Versión | Licencia | Uso |
|---|---|---|---|
| Node.js (incluye `node:sqlite` y `node:test`) | 24 | MIT | Entorno de ejecución y base SQLite |
| Fastify | 5.12.8 | MIT | Servidor HTTP |
| @fastify/static | 11.0.0 | MIT | Servir las apps y `diseno/` |
| TypeScript (solo desarrollo) | 7.0.2 | Apache-2.0 | Revisión de tipos |
| @types/node (solo desarrollo) | 24.19.4 | MIT | Tipos de Node |
| qrcode-generator, de Kazuhiko Arase | 2.0.4 | MIT | QR de la mesa en el panel; copia sin cambios en `app/panel/vendor/qrcode.js` |
| three.js | 0.187.0 | MIT | Animación del video; copia en `video/animacion/vendor/`. No se usa en la demo |
| Bricolage Grotesque y Figtree, tipografías | n/d | SIL Open Font License 1.1 | Se cargan desde Google Fonts por `diseno/bundle.css` |
| Google Fonts, servicio | n/d | Términos de Google | Entrega las dos tipografías |
| API de Pey, servicio | OpenAPI 2026-10-20 | Términos de Pey | Cobros push CoDi, consulta de transacciones y webhooks (también QR y enlace de pago, como opciones). Se usa con `fetch`, sin SDK; la firma se verifica con `node:crypto` |
| GitHub y GitHub Actions | n/d | Términos de GitHub | Repositorio, issues y CI |

No hay plantillas, kits de interfaz, librerías de iconos, fotos ni ilustraciones de terceros: los iconos y la animación del recibo se hicieron para Mesa. El recibo no añade dependencias: `package.json` sigue con Fastify y @fastify/static (más TypeScript y @types/node en desarrollo). El CEP de Banxico solo se menciona con un enlace en el recibo; Mesa no lo llama. Docker y la imagen `node:24-slim` están definidos para un despliegue futuro y aún no se usan.

## Video, música y otros recursos

[A CONFIRMAR POR JORGE: música, efectos de sonido, voz en off, herramientas de grabación y edición, y cualquier recurso del video. Isa debe listarlos con su licencia.] [A CONFIRMAR POR JORGE: consentimiento de toda persona identificable que aparezca en los materiales, reglamento 9.5.]

## Otros concursos

[A CONFIRMAR POR JORGE: si Mesa se presentó en otro programa o concurso (reglamento 9, "Proyectos en otros concursos").]

## Marcas

Mesa no usa logos ni colores de CoDi, Pey ni Banxico. No es un producto oficial de ellos.
<!-- FIN -->

## Verificación

```bash
sed -n '/^<!-- INICIO -->$/,/^<!-- FIN -->$/p' docs/entrega/declaracion-componentes.md | sed '1d;$d' | wc -w
```

Resultado: **642** palabras (sin límite en el reglamento).

## Notas para Jorge (no se pegan)

- `docs/terceros.md` dice que three.js tiene su licencia en `vendor/LICENSE-three`. La ruta real es `video/animacion/vendor/LICENSE-three`. No se cambió esa fila; corrígela si quieres.
- Si el despliegue en `mesa.ichkin.com` usa otro servicio (hosting, dominio, proxy, base de datos), agrégalo aquí y en `docs/terceros.md`.
- three.js solo se usa para el video: si la demo no lo carga, conviene decirlo (así queda arriba).

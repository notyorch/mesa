# Cómo contribuir a Mesa

Gracias por querer ayudar. Antes de escribir código lee [`AGENTS.md`](AGENTS.md) completo: ahí están el producto, las reglas de cobro (sección 3) y las reglas de trabajo.

## Flujo de trabajo (AGENTS.md §10)

- El trabajo se asigna como **issues** de GitHub. Revisa los tuyos con `gh issue list --assignee @me`.
- Una rama por issue: `issue-<número>-<descripcion-corta>`.
- Commits **en español** que mencionen el issue (`Refs #12`).
- Pull request a `main`, revisado por otra persona del equipo.
- Las reglas de cobro (R1 a R9) llevan pruebas; empieza por el ejemplo de Ana, Beto y Carla (AGENTS.md §3.4). Corre `npm test` y `npm run tipos` antes de abrir el PR.
- No subas secretos ni `.env` (el repositorio es público) y no agregues marcas reales de restaurantes.
- Si usas una librería, fuente o servicio nuevo, agrégalo a [`docs/terceros.md`](docs/terceros.md) y confirma que su licencia es compatible con AGPL-3.0.
- La interfaz sigue [`diseno/README.md`](diseno/README.md).

## Licencia del proyecto

Mesa se distribuye bajo **AGPL-3.0-only** (ver [`LICENSE`](LICENSE)). Los titulares del proyecto (Jorge Vargas, Isabella Cuevas, David Martín e Isabella Morales) también pueden ofrecer licencias comerciales.

## Acuerdo de licencia del contribuidor

> **Plantilla: debe revisarla un abogado antes de depender de ella.** Este texto es un borrador sencillo, no asesoría legal.

Al enviar un pull request, tú (la persona que contribuye):

1. **Conservas la autoría** de tu aporte.
2. Otorgas a los titulares del proyecto Mesa una licencia **perpetua, mundial, no exclusiva, gratuita, irrevocable y sublicenciable** para usar, copiar, modificar, distribuir y sublicenciar tu aporte, incluso bajo **otras licencias distintas de la AGPL-3.0, entre ellas licencias comerciales**.
3. Declaras que **tienes derecho a hacerlo**: el aporte es tuyo, o tienes permiso de quien lo es (por ejemplo tu empleador), y no incluye código de terceros cuya licencia lo impida. Si incluyes código de terceros, lo señalas en el PR.

Tu aporte también queda disponible para todo el mundo bajo AGPL-3.0-only, como el resto del proyecto. Si no estás de acuerdo con estos términos, no envíes el pull request.

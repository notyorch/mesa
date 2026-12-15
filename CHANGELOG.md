# Cambios

Formato: una sección por versión, de la más nueva a la más vieja.

## 0.1.0 (15 de diciembre de 2026)

Primera versión instalable. Refs #5

- **Imagen Docker multi-arquitectura** (`linux/amd64` y `linux/arm64`) publicada en `ghcr.io/notyorch/mesa:<versión>` y `:latest` por el workflow `.github/workflows/release.yml` al empujar un tag `vX.Y.Z`. Etiquetas OCI de origen, versión y revisión.
- **Paquete instalable plug & connect** (`instalador/`, adjunto al release como `mesa-instalador-<versión>.tar.gz`): `instalar.sh` interactivo (dominio, correo, medio de cobro, claves de Pey sin eco, tokens y llave maestra generados), Caddy con TLS automático de Let's Encrypt, `actualizar.sh`, `respaldar.sh` y una guía en español. Modo `./instalar.sh --local` para probar con Pey simulado y certificado interno.
- **Verificación TLS opcional** (`scripts/verificar-tls.ts`, perfil `verificar-tls` del compose): cadena de confianza, nombre (SAN), fechas (aviso a menos de 15 días), TLS 1.2 como mínimo y TLS 1.3, huella del certificado servido contra el que Caddy guardó, OCSP si existe y HSTS. Modo periódico opcional (perfil `vigilar-tls`). Mesa funciona igual sin ella.
- Documentación: `docs/seguridad.md` apunta al instalador; `docs/terceros.md` suma Caddy, Let's Encrypt, Docker y las acciones del release.
- Sin cambios en el API (`docs/api.md`).

## 0.0.1 (15 de diciembre de 2026)

Integración completa del hackatón: backend con las reglas de cobro (R1 a R9), cobros CoDi con Pey (push, enlace de pago y QR) con webhook y conciliación por consulta, web móvil del comensal, panel del mesero, panel del restaurante con aviso a POS y white label, meseros y turnos, auditoría de seguridad y QA. Refs #26

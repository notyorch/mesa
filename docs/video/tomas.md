# Lista de tomas para la prueba interna del 13 dic (#18, #21)

Apoya a `docs/video/guion.md`. Todo se graba en **producción**, con cobros CoDi reales de $1 o $2 que después se devuelven. Nada de dobles de prueba.

## Preparación

- [ ] Mesa de prueba lista con 3 comensales y una cuenta chica. Una parte compartida entre dos y una parte "Para toda la mesa".
- [ ] Dos celulares para comensales y una tablet o navegador para el mesero. Pantallas limpias: sin notificaciones personales, modo no molestar activado.
- [ ] Grabación de pantalla en cada celular y en el panel. Voz en off se graba después, no en las tomas.
- [ ] Orientación vertical para celulares, horizontal para el panel. Brillo alto.
- [ ] Ocultar o desenfocar después: número de cuenta, nombre completo, saldos y notificaciones del banco.
- [ ] Credenciales de Pey fuera de cuadro. Nunca abrir la consola, variables de entorno ni archivos `.env` en pantalla.
- [ ] Formatos de consentimiento firmados antes de grabar (ver abajo).
- [ ] Reloj de la mesa visible o anotar la hora de cada toma para sincronizar.

## Tomas

Cada toma dice qué escena del guion cubre. Grabar cada una al menos dos veces. Las que dependen del cobro real quedan marcadas [PENDIENTE DE DEMO REAL] hasta que se confirme que funcionan.

| # | Toma | Escena | Dispositivo | Qué debe verse | Duración útil |
|---|---|---|---|---|---|
| T1 | Mesero abre la mesa y captura la cuenta | 4.1 | Panel | Abrir mesa, capturar, QR, "Falta" con el total | 15 s |
| T2 | Escaneo del QR | 4.2 | Celular A | Cámara escaneando el QR de la pantalla del mesero, "¡Hola! Estás en la Mesa …" | 8 s |
| T3 | Reclamar platillos | 4.2 | Celular A | Tocar lo propio, compartir un platillo con otra persona, "Para toda la mesa" | 20 s |
| T4 | Segundo comensal reclamando | 4.2 | Celular B | Reclama el platillo compartido; se ve la parte de cada quien | 15 s |
| T5 | Revisar total y propina | 4.3 | Celular A | "Tu total", subtotal, propina del 10%, editar y volver, total final | 15 s |
| T6 | Generar cobro | 4.3 | Celular A | "Listo, generar mi cobro" y el cobro generado por Mesa (QR, notificación o enlace) [PENDIENTE DE DEMO REAL] | 12 s |
| T7 | Pago en el banco | 4.4 | Celular A | Llega el cobro, se abre el banco, se confirma. Cuidar datos personales [PENDIENTE DE DEMO REAL] | 20 s |
| T8 | Reacción del comensal | 4.5 | Celular A | "¡Listo, pagaste tu parte!" con el limón y la palomita [PENDIENTE DE DEMO REAL] | 8 s |
| T9 | Reacción del panel (misma toma de tiempo que T8) | 4.5 | Panel | La persona pasa a "Pagado" y baja "Falta $X" [PENDIENTE DE DEMO REAL] | 15 s |
| T10 | Evidencia del webhook | 4.5 | Panel o pantalla del servidor | Registro del evento de estatus recibido, sin llaves ni datos sensibles. Si el registro no es legible, usar un rótulo | 10 s |
| T11 | Pagos restantes | 4.6 | Celular B y C, panel | Los demás pagan; el panel va bajando a "Falta $0.00" [PENDIENTE DE DEMO REAL] | 30 s |
| T12 | Cierre de mesa | 4.6 | Panel y celulares | "Cubierta al 100%", "Cerrar mesa", "Mesa cerrada · $… pagados", "¡La mesa quedó pagada! Gracias." [PENDIENTE DE DEMO REAL] | 15 s |
| T13 | Plano general de la mesa | 6 | Cámara externa | La gente con celulares en mano, sin rostros si no hay consentimiento (opcional) | 10 s |
| T14 | Pantalla de la demo pública | 6 | Navegador | La URL pública abierta sin sesión iniciada | 6 s |

### Tomas de respaldo

- [ ] B1. Un pago fallido o rechazado, con el texto calmado de la interfaz. Solo se usa si ocurre de forma natural; no se provoca para el video.
- [ ] B2. Cobro vencido y regla del faltante (R7), solo si Pey permite cancelar o vencer un cobro y la función quedó lista. Si no, no se graba.
- [ ] B3. Cada pantalla en tiempo real con el reloj de la cuenta regresiva `m:ss`.

### Reglas de grabación

- No simular ningún paso. Si un pago falla, repetir la toma completa; no editar para parecer que funcionó.
- Grabar con los montos reales de la prueba. No cambiar cifras en la edición.
- Anotar en una hoja la hora de cada toma y quién la hizo, para la declaración de componentes y para ubicarlas al editar.
- Devolver los $1 o $2 a quien los puso. Registrar la devolución fuera del repositorio.

## Formato de consentimiento (reglamento §9.5)

Toda persona identificable que aparezca (cara, voz, nombre, pantalla con datos personales) debe dar su consentimiento. Una hoja por persona. Guardarla fuera del repositorio público. Se conserva hasta que termine el hackatón.

Este formato es una propuesta práctica del equipo, no asesoría legal. Si el reglamento pide algo más, manda el reglamento.

---

**Consentimiento para aparecer en el video de Mesa**

**Proyecto:** Mesa, para Hackatón México 2026.
**Responsable de la grabación:** ______________________ (integrante del equipo).
**Fecha y lugar de la grabación:** ______________________

Yo, ______________________________________ (nombre completo), declaro que:

1. Tengo 18 años cumplidos o más.
2. Acepto que me graben en imagen, voz y pantalla de mi celular durante la prueba de Mesa.
3. Entiendo que el video durará hasta 3 minutos, se enviará al hackatón y se publicará o se compartirá por enlace, y que podría seguir disponible hasta el 31 de enero de 2027.
4. Entiendo que el equipo de Mesa y los organizadores del hackatón podrán usar el video para evaluar y difundir el proyecto.
5. Sé que los pagos de la prueba son reales, de $1 o $2, y que se me devolverán.
6. Cuidaré que mi pantalla no muestre datos que no quiera enseñar. Si aparece alguno por accidente, el equipo lo ocultará en la edición.
7. Puedo pedir que me quiten del video antes de la entrega. Después de la entrega, el equipo hará lo posible por atender mi solicitud.

Marca una opción:

- [ ] Puedo aparecer con cara y voz.
- [ ] Solo quiero aparecer de espaldas o sin cara.
- [ ] Solo mi voz, sin imagen.
- [ ] Solo mi pantalla, sin cara ni voz.

Nombre: ______________________________
Contacto (correo o teléfono): ______________________________
Firma: ______________________________
Fecha: ______________________________

---

### Casos especiales

- **Menores de edad:** no aparecen. Si alguien menor sale por accidente, se corta o se desenfoca la toma.
- **Gente del restaurante o de otras mesas:** no se graba en un lugar público con terceros identificables. La prueba interna se hace con el equipo y con personas que firmaron.
- **Voz en off:** la persona que la graba también firma el formato.
- **Registro:** guardar una lista con nombre, tomas en las que sale y si firmó. No subirla al repositorio.

## Verificación antes de editar

- [ ] Todas las personas que salen tienen su hoja firmada.
- [ ] Las tomas marcadas [PENDIENTE DE DEMO REAL] se grabaron con el cobro real, y se quitó la marca en `guion.md`.
- [ ] Ningún cuadro muestra llaves, `.env`, tokens o datos bancarios.
- [ ] Los montos de la grabación coinciden con la prueba.
- [ ] Se grabaron al menos dos versiones de T6, T7, T8, T9 y T12.

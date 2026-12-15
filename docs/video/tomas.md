# Lista de tomas reales para la prueba (#18, #21)

Apoya a `docs/video/guion-blender.md` (guion vigente: animación en Blender, voz de Bella). El guion de three.js (`guion.md`) queda como respaldo. Esta lista se actualizó para el flujo de hoy: **cobro por push CoDi**, confirmación por webhook o consulta, cierre de mesa y recibo simbólico en PDF.

Todo se graba en **producción**, con cobros CoDi reales de **$0.05 o $1** que después se devuelven. Nada de dobles de prueba ni de `PEY_MODO=doble`.

## Preparación

- [ ] Mesa de prueba con 3 comensales (A, B, C) y una cuenta chica: un platillo compartido entre dos, uno «Para toda la mesa» y el consumo propio de cada uno. Montos de prueba de centavos o $1.
- [ ] **Dispositivos:** panel del mesero en tablet o laptop (horizontal, pantalla completa); celular A (el que graba el flujo completo); celulares B y C; un celular o cámara externa para grabar la pantalla del banco si el banco bloquea la grabación [CONFIRMAR EN LA PRUEBA REAL].
- [ ] Cada comensal con un celular cuyo banco tenga CoDi activo y la notificación push de solicitudes habilitada. Verificar con $0.05 antes de grabar.
- [ ] Pantallas limpias: modo no molestar, sin notificaciones personales. Brillo alto. Celulares en vertical, panel en horizontal.
- [ ] Grabación de pantalla en cada celular y en el panel. La voz en off se graba aparte (Bella).
- [ ] **Privacidad:** no mostrar el celular completo (usar número de prueba o difuminar el campo), ni nombre completo, saldo, cuenta ni notificaciones del banco. Credenciales de Pey, `.env` y consola fuera de cuadro.
- [ ] Consentimiento firmado por cada persona que salga, y por Bella (voz). Ver abajo.
- [ ] Reloj visible o una hoja con la hora de cada toma, para sincronizar.

## Orden de grabación (una sola corrida continua, y luego repeticiones)

1. Corrida completa de principio a fin, con todos los dispositivos grabando a la vez (T1 → T12). Es la que garantiza que lo que se ve sea real y consistente.
2. Repetir las tomas marcadas con ★ (las dependen del pago real), con otra mesa y montos de $0.05.
3. Tomas de marca (T15), recibo (T13, T14) y cierre (T16, T17) al final.

## Tomas

| # | Toma | Escena | Dispositivo | Qué debe verse | Duración útil |
|---|---|---|---|---|---|
| T1 | Mesero abre la mesa y captura la cuenta | 4.1 | Panel | Abrir mesa, capturar artículos, QR de la mesa, «Falta» con el total | 15 s |
| T2 | Escaneo del QR | 4.2 | Celular A | La cámara escanea el QR del panel y abre «¡Hola! Estás en la Mesa …» | 8 s |
| T3 | Reclamar platillos | 4.2 | Celular A | Tocar lo propio, compartir un platillo con B, «Para toda la mesa» | 15 s |
| T4 | Segundo comensal reclamando | 4.2 | Celular B | Reclama el platillo compartido; se ve la parte de cada quien | 10 s |
| T5 | Revisar total y propina | 4.3 | Celular A | «Tu total»: subtotal, propina del 10 %, editar y volver, total | 15 s |
| T6 ★ | «Listo» y celular | 4.3 | Celular A | «Listo, generar mi cobro», campo «Tu celular (10 dígitos)» con número de prueba o difuminado, y el envío | 12 s |
| T7 ★ | Pantalla de espera | 4.4 | Celular A | «Abre la app de tu banco y acepta la solicitud de $X» con el monto exacto y la cuenta regresiva `m:ss` | 8 s |
| T8 ★ | Solicitud push en el banco | 4.4 | Celular A (o segunda cámara) | Llega la solicitud de CoDi a la app del banco, se abre y se acepta. Sin datos personales | 20 s |
| T9 ★ | Reacción del comensal | 4.5 | Celular A | «¡Listo, pagaste tu parte!» con el limón y la palomita | 8 s |
| T10 ★ | Reacción del panel (misma hora que T9) | 4.5 | Panel | A pasa a «Pagado» y baja «Falta $X» | 12 s |
| T11 | Evidencia de la confirmación | 4.5 | Panel o registro del servidor | Registro del evento recibido, sin llaves ni datos sensibles. Anotar si llegó por webhook (`codi.pn.payment_received`) o por consulta [CONFIRMAR EN LA PRUEBA REAL]. Si el registro no se lee, se usa un rótulo | 10 s |
| T12 ★ | Pagos restantes | 4.6 | Celulares B y C, panel | B y C aceptan su solicitud; el panel baja a «Falta $0.00» | 25 s |
| T13 ★ | Cierre de mesa | 4.6 | Panel y celular A | «Cubierta al 100 %», «Cerrar mesa», «Mesa cerrada · $… pagados», «¡La mesa quedó pagada! Gracias.» | 12 s |
| T14 ★ | Recibo simbólico | 4.6 | Celular A | La animación de ticket impreso en pantalla y el guardado en PDF; se ve el archivo [CONFIRMAR EN LA PRUEBA REAL: que funcione en el celular usado]. Es un recibo simbólico, no una factura | 15 s |
| T15 | Marca de ejemplo (La Cigarra Zurda, ficticio) | 4.7 | Celular A y panel, de la copia con marca | Orden de grabación en la sección «T15» más abajo. La misma pantalla con la marca de Mesa y luego con la de La Cigarra Zurda (nombre, logo, terracota `#b23a1e`, letra DM Serif Display). Rótulo «Ejemplo: restaurante ficticio» | 20 s |
| T16 | Plano general de la mesa | 6 | Cámara externa | La gente con celulares, sin rostros si no hay consentimiento (opcional) | 10 s |
| T17 | Pantalla de la demo pública | 6 | Navegador | La URL pública abierta sin sesión iniciada | 6 s |

Duración útil total de la demo real en el video: 113 s (4.1 a 4.7; la 4.7 queda en 7 s porque la complementan las escenas [BLENDER] 4.8 y 4.9). Se graban más segundos para poder editar.

### T15. Marca de ejemplo (La Cigarra Zurda, restaurante ficticio)

La marca ya existe: `marca/ejemplos/cigarra-zurda/marca.json` (rama `issue-35-white-label`), con terracota `#b23a1e`, fondo `#fbf3e6`, combinación `bistro` (DM Serif Display + Work Sans) y su logo. Sin pagos: es solo mirar pantallas, no se genera ningún cobro. La copia con marca corre en el puerto 3070 con `MESA_MARCA=marca/ejemplos/cigarra-zurda/marca.json`; la de Mesa por omisión es la URL pública.

Grabar en este orden (celular vertical para el comensal; laptop o tablet para el panel):

1. **Con la marca de Mesa:** abrir `https://lime-server.tailcfcf99.ts.net:8113/m/demo` (la pantalla del comensal; es la misma que en T2 a T5). 5 s quieto.
2. **Con la marca de ejemplo, la misma pantalla:** abrir la misma ruta en la copia con `MESA_MARCA` de La Cigarra Zurda (puerto 3070, `/m/demo`, o la URL pública equivalente si Jorge la publica). Se ve el nombre «La Cigarra Zurda», el logo, el botón terracota y la letra distinta. 8 s quieto y 2 toques (reclamar un platillo) para que se vea que es el mismo flujo.
3. **Panel con la marca:** `/panel` de la copia con marca (tema Noche: fondo `#1f130d`, primario `#f08a63`). 6 s.
4. **Muestras de tipografía:** `https://lime-server.tailcfcf99.ts.net:8113/marca/muestras` (título, monto `$203.50` y botón de cada combinación con los colores de la marca activa; en la copia con marca se ven con la terracota). Un desplazamiento lento de arriba abajo, 6 s, y detenerse en `bistro`.

Cuidados: rótulo «Ejemplo: restaurante ficticio» en edición; no grabar nunca la ruta del token del panel ni el campo de celular; si en una URL se ve un token, recortar. Para el corte de 4.7 se usan los pasos 1 y 2; los 3 y 4 son material extra para la edición. Las escenas [BLENDER] 4.8 y 4.9 no necesitan grabación.

### Tomas de respaldo

- [ ] B1. Pago fallido o solicitud vencida, con el texto calmado de la interfaz («Tu solicitud venció»). Solo si pasa de forma natural; no se provoca para el video.
- [ ] B2. Cobro vencido y regla del faltante (R7), solo si funciona de punta a punta. Si no, no se graba ni se menciona.
- [ ] B3. Cuenta regresiva `m:ss` en pantalla.
- [ ] B4. Si el banco bloquea la grabación de pantalla, grabar el celular con una segunda cámara (T8), sin enseñar datos personales.

### Reglas de grabación

- No simular ningún paso. Si un pago falla, repetir la toma completa; no editar para parecer que funcionó.
- Grabar con los montos reales de la prueba. No cambiar cifras en la edición.
- Anotar la hora de cada toma y quién la hizo, para ubicarlas al editar y para la declaración de componentes.
- Devolver los $0.05 o $1 a quien los puso. Registrar la devolución fuera del repositorio.
- Si la app del banco muestra marcas ajenas, déjalas fuera de foco o recórtalas en lo posible. No las resaltes.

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
- [ ] Las tomas marcadas [CONFIRMAR EN LA PRUEBA REAL] se grabaron con el cobro real, y se quitó la marca en `guion-blender.md`.
- [ ] Ningún cuadro muestra llaves, `.env`, tokens o datos bancarios.
- [ ] Los montos de la grabación coinciden con la prueba.
- [ ] La toma T15 (marca de ejemplo) se grabó con La Cigarra Zurda ya lista (ver «T15») y se rotuló «Ejemplo: restaurante ficticio».
- [ ] Se grabaron al menos dos versiones de T6, T8, T9, T10, T13 y T14.

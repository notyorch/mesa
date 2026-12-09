# FlujoComensal

El recorrido completo del comensal en cinco pantallas, con los datos de Ana del ejemplo de AGENTS.md: unirse, reclamar, revisar total, pagar y pagado.

| Paso | Pantalla | Acción principal | Componentes |
|---|---|---|---|
| 1 | Unirse: "¡Hola! Estás en la Mesa 7", quién ya está y "¿Cómo te llamas?" | "Entrar a la mesa" | Avatar, CampoMonto (variante de texto), Boton |
| 2 | Reclamar ("¿Qué te comiste?"): la cuenta completa; Tacos y Nachos marcados; Postre sin reclamar | "Revisar mi total" (con "Tu parte hasta ahora") | TarjetaPlatillo, Avatar |
| 3 | Revisar total: desglose, propina 10% y total $203.50 | "Listo, generar mi cobro" | ResumenTotal, SelectorPropina |
| 4 | Pagar: monto, cuenta regresiva y formas de pago | "Pagar con mi banco" | Cobro |
| 5 | Pagado: confirmación y cuánto le falta a la mesa | — | Cobro (resultado), BarraProgreso, Chip |

**Reglas del flujo**
- Una acción principal por pantalla, siempre abajo en `m-barra-accion`.
- Se puede volver de 3 a 2 hasta tocar "Listo". Después, la selección queda bloqueada (R9, **propuesta**).
- Si el cobro vence en el paso 4, la pantalla pasa a "Tu cobro venció" con "Generar un cobro nuevo".
- La pantalla 5 se actualiza sola mientras pagan los demás; al llegar al 100% muestra "¡La mesa quedó pagada! Gracias."
- Tema: `Mesa.tema('auto')`.

**Pendiente:** en la pantalla 4, el orden de los canales (enlace, push, QR) depende de lo que confirme el API de Pey. La sección "Para toda la mesa" aparece vacía porque falta definir quién mueve platillos ahí.

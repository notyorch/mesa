import { abrirDb, sembrarPrueba } from "./db.ts";
import { crearApp } from "./app.ts";

const puerto = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "127.0.0.1";

const db = abrirDb(process.env.DB_RUTA || ":memory:");
// Los datos de prueba son solo para desarrollo; en producción SEMBRAR_PRUEBA=0.
if (process.env.SEMBRAR_PRUEBA !== "0") sembrarPrueba(db);

await crearApp(db).listen({ port: puerto, host });
console.log(`Mesa lista en http://${host}:${puerto}  (comensal: /m/demo · mesero: /panel)`);

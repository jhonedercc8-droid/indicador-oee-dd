# Indicador OEE DD

App web para registrar desde el celular la producción, merma y paradas de la línea Producción de Donuts, y ver el OEE en tiempo real.

## Publicación en Vercel

- `public/` es la app y `api/` es una sola función que guarda todo en Postgres (Neon, desde Storage en Vercel).
- Para que cada cambio en `main` se publique solo, conecta el repositorio en Vercel: Settings > Git.
- Variables: `DATABASE_URL` (la crea Neon al conectarse al proyecto) y `CODIGO_INICIAL` (código para crear el primer supervisor).
- Las tablas y los datos de arranque se crean solos en el primer uso.
- El tablero se actualiza cada 5 segundos.

Para probar en una computadora con Postgres: `npm ci` y luego `DATABASE_URL=... CODIGO_INICIAL=... npm run local`.

## Cómo calcula

Usa las fórmulas del Excel. Todas las paradas, también refrigerio y limpieza, restan disponibilidad.

- Disponibilidad = (tiempo del turno - paradas) / tiempo del turno
- Rendimiento = (producción real + merma) / (tiempo operativo x velocidad estándar)
- Calidad = producción real / (producción real + merma)
- OEE = Disponibilidad x Rendimiento x Calidad

Los totales suman primero y dividen después, como la fila de totales del Excel.

## Sin conexión

Los registros quedan en el celular y se envían solos al volver la señal, sin duplicarse. La app pide el PIN cada vez que se abre (y tras 2 minutos en segundo plano), así que sin conexión no conviene cerrarla: para volver a entrar hace falta señal.

## Pruebas

`npm test` verifica, entre otras reglas, que los 3 turnos de enero den lo mismo que el Excel.

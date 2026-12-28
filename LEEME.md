# Indicador OEE DD

App web para registrar desde el celular la producción, merma y paradas de la línea Producción de Donuts, y ver el OEE en tiempo real.

## Piloto en una PC de la planta (Windows)

1. Instala Node.js LTS (22.13 o superior) desde https://nodejs.org
2. Descomprime esta carpeta en la PC y abre `iniciar.bat`. La primera vez necesita internet.
3. Si Windows pregunta por el firewall, permite el acceso en redes privadas.
4. En esa PC abre http://localhost:3000 y crea tu cuenta de supervisor con el código que muestra la ventana negra.
5. En Ajustes, agrega un usuario y un PIN por operario.
6. En cada celular, conectado al mismo wifi, abre la dirección que muestra la ventana (por ejemplo http://192.168.1.20:3000).

La PC debe quedar encendida y con la ventana abierta. Pide a Sistemas una dirección IP fija para ella.
En el piloto la conexión es http, sin cifrar: úsala solo en el wifi interno y con PIN que no uses en otros sitios.

## Uso definitivo en la nube

Permite verlo fuera de la planta, instalarlo como app en el celular y abrirlo sin conexión. Entrega esta carpeta a Sistemas:

- Incluye `Dockerfile`. Necesita **un disco persistente montado en `/datos`**, una sola instancia y https.
- Variables: `PORT`, `DATOS` (carpeta de la base) y `CODIGO_INICIAL` (código para crear el primer supervisor).
- El proxy debe enviar `X-Forwarded-Proto` y no almacenar en búfer `/api/vivo` (eventos en tiempo real).

## Cómo calcula

Usa las fórmulas del Excel. Todas las paradas, también refrigerio y limpieza, restan disponibilidad.

- Disponibilidad = (tiempo del turno - paradas) / tiempo del turno
- Rendimiento = (producción real + merma) / (tiempo operativo x velocidad estándar)
- Calidad = producción real / (producción real + merma)
- OEE = Disponibilidad x Rendimiento x Calidad

Los totales suman primero y dividen después, como la fila de totales del Excel.

## Sin conexión

Si se cae la red con la app abierta, los registros quedan en el celular y se envían solos al volver la señal, sin duplicarse.
Con https, además, la app se puede cerrar y volver a abrir sin conexión.

## Copia de seguridad

Cierra la app y copia la carpeta `datos` completa. Ahí está todo el historial.

## Pruebas

`npm test` verifica, entre otras reglas, que los 3 turnos de enero den lo mismo que el Excel.

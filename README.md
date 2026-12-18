# FORKY

App sencilla para el gym, con estética de juguete espacial (blanco, morado, verde y azul).

- **Hoy:** el entreno que toca con un botón para empezar (o aviso de descanso), los días de la semana que has ido y un resumen con días entrenados, series, kilos y semanas seguidas.
- **Entreno:** los ejercicios del día en orden. En cada serie ves en gris lo que hiciste la última vez; apuntas peso y repeticiones y la marcas. Al marcarla empieza el descanso, que vibra al acabar. Puedes saltar, cambiar o añadir ejercicios y series. Si superas tu mejor marca sale la pelota de récord. Al terminar, resumen del día.
- **Rutina:** tu semana tipo (precargada la rutina de 4 días) y se puede editar: nombre del día, ejercicios y series.
- **Progreso:** gráfica de peso por ejercicio con tu mejor marca, e historial de días entrenados que se pueden abrir.
- **Ajustes:** tiempo de descanso, modo día o noche y kg o lb.

Datos en Firebase con tu cuenta de Google (proyecto `forky-a02f0`, ver `js/config.js` y `firestore.rules`). Funciona sin conexión y sincroniza al volver la red.

## Probar en el ordenador

```
python3 -m http.server 8765
```
y abre http://localhost:8765/?local&demo (datos de ejemplo, no guarda nada).

## Pruebas

```
npm test
```

Al cambiar cualquier archivo, sube `VERSION` en `sw.js` para que el móvil descargue la versión nueva.

Fuentes: Luckiest Guy y Nunito (licencia OFL, en `fonts/`).

/* Datos de ejemplo (solo para ?local&demo): tu rutina de 4 días y unas
   8 semanas de entrenos con progresión. Siempre salen iguales. */
import { rutinaParaCargar } from "./rutina-pdf.js";
import { hoyISO, sumarDias, lunesDe, diaSemana } from "./calc.js";

export function datosDemo() {
  const { ejercicios, plan } = rutinaParaCargar([], "2026-10-01T00:00:00Z");
  let semilla = 7; const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const base = Object.fromEntries(ejercicios.map((e, i) => [e.id, 10 + (i * 7) % 60]));
  const sesiones = [];
  const hoy = hoyISO(), inicio = sumarDias(lunesDe(hoy), -7 * 8);
  for (let f = inicio; f < hoy; f = sumarDias(f, 1)) {
    const dia = plan.dias[diaSemana(f)];
    if (!dia.ejercicios.length || azar() < 0.12) continue;
    const semana = Math.floor((new Date(f) - new Date(inicio)) / 6048e5);
    sesiones.push({
      fecha: f, nombreDia: dia.nombre, inicio: f + "T18:00:00", fin: f + "T19:10:00",
      ejercicios: dia.ejercicios.map(x => ({
        ejercicioId: x.ejercicioId,
        series: Array.from({ length: x.series }, (_, j) => ({
          peso: Math.round((base[x.ejercicioId] + semana * 1.25 + (azar() < 0.3 ? 2.5 : 0)) * 2) / 2,
          reps: 8 + Math.floor(azar() * 4) - j, hecha: true
        }))
      }))
    });
  }
  return { ajustes: { schema: 2, descanso: 90, tema: "dia", unidad: "kg", rutinaCargada: true }, ejercicios, planes: [plan], sesiones };
}

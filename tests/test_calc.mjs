/* node tests/test_calc.mjs */
import * as C from "../js/calc.js";
let fallos = 0; const ok = (c, m) => { if (!c) { fallos++; console.log("FALLO:", m); } };
const S = (fecha, id, series) => ({ fecha, ejercicios: [{ ejercicioId: id, series: series.map(([peso, reps]) => ({ peso, reps })) }] });

ok(C.diaSemana("2026-12-14") === 0 && C.diaSemana("2026-12-20") === 6, "lunes 0, domingo 6");
ok(C.lunesDe("2026-12-17") === "2026-12-14", "lunes de la semana");

const ses = [
  S("2026-11-30", "press", [[50, 10], [50, 8]]),
  S("2026-12-08", "press", [[55, 8]]),
  S("2026-12-14", "press", [[55, 10], [57.5, 6]]),
  S("2026-12-16", "jalon", [[40, 12]]),
  { fecha: "2026-12-17", ejercicios: [{ ejercicioId: "press", series: [{ peso: 60, reps: 5, hecha: false }] }] }
];
const r = C.resumenSemana(ses, "2026-12-17");
ok(r.sesiones === 2 && r.series === 3, "semana: 2 días y 3 series " + JSON.stringify(r));
ok(r.kilos === 55 * 10 + 57.5 * 6 + 40 * 12, "kilos de la semana");
ok(JSON.stringify(r.dias) === "[true,false,true,false,false,false,false]", "días marcados");
ok(r.racha === 3, "racha de 3 semanas: " + r.racha);
ok(C.racha(ses, "2026-12-21") === 3, "la racha sigue viva el lunes siguiente");
ok(C.racha(ses, "2026-12-28") === 0, "se rompe tras una semana sin ir");

const u = C.ultimaVez(ses, "press", "2026-12-17");
ok(u && u.fecha === "2026-12-14" && u.series.length === 2, "última vez");
ok(C.ultimaVez(ses, "press", "2026-11-30") === null, "sin historial previo");

const m = C.mejorMarca(ses, "press", "2026-12-14");
ok(m.peso === 55 && m.reps === 8, "mejor marca antes del 14");
const rec = C.recordsDeSesion(ses, ses[2]);
ok(rec.length === 1 && rec[0].peso === 57.5, "récord el 14 con 57,5");
ok(C.recordsDeSesion(ses, ses[0]).length === 0, "primera vez no es récord");
ok(C.recordsDeSesion(ses, ses[3]).length === 0, "jalón primera vez no es récord");

const p = C.puntosEjercicio(ses, "press");
ok(p.length === 3 && p[2].peso === 57.5, "puntos de la gráfica sin la serie sin marcar");

const nueva = C.sesionDesdeDia({ nombre: "Día 1", ejercicios: [{ ejercicioId: "a", series: 3 }] }, "2026-12-17");
ok(nueva.ejercicios[0].series.length === 3 && C.seriesTotales(nueva) === 3 && C.seriesHechas(nueva) === 0, "sesión desde rutina");

ok(C.aUnidad(100, "lb") === 220.5 && Math.abs(C.aKg(220.5, "lb") - 100.016) < 0.01, "libras");

console.log(fallos ? `${fallos} fallos` : "calc: todo bien");
process.exit(fallos ? 1 : 0);

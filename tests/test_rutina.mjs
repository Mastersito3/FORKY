/* Rutina precargada: node tests/test_rutina.mjs */
import { rutinaParaCargar, RUTINA_ID } from "../js/rutina-pdf.js";
let fallos = 0; const ok = (c, m) => { if (!c) { fallos++; console.log("FALLO:", m); } };
const series = d => d.ejercicios.reduce((a, x) => a + x.series, 0);

const { ejercicios, plan } = rutinaParaCargar([], "2026-11-23T00:00:00Z");
const ids = new Set(ejercicios.map(e => e.id));
ok(plan.id === RUTINA_ID && plan.dias.length === 7, "plan de 7 días");
ok(JSON.stringify(plan.dias.map(series)) === "[22,20,0,0,21,0,19]", "series por día como en el PDF: " + plan.dias.map(series));
ok(plan.dias.every(d => d.ejercicios.every(x => ids.has(x.ejercicioId))), "todos los ejercicios en el catálogo");

const propio = [{ id: "mio1", nombre: "jalon al pecho" }, { id: "mio2", nombre: "Face Pull" }];
const r2 = rutinaParaCargar(propio);
ok(!r2.ejercicios.some(e => e.nombre === "Jalón al pecho" || e.nombre === "Face pull"), "no duplica ejercicios existentes");
ok(r2.plan.dias[6].ejercicios.some(x => x.ejercicioId === "mio1"), "usa los ids existentes");

console.log(fallos ? `${fallos} fallos` : "rutina: todo bien");
process.exit(fallos ? 1 : 0);

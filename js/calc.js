/* FORKY — cálculos sin interfaz (se prueban con node tests/test_calc.mjs).
   Fechas AAAA-MM-DD en hora local. La semana empieza en lunes.
   Una sesión: { fecha, nombreDia, inicio, fin, ejercicios: [{ ejercicioId, saltado, series: [{ peso, reps, hecha }] }] }
   Peso siempre en kg. Las sesiones de la versión anterior no llevan «hecha»: cuentan si tienen peso y reps. */

const pad = n => String(n).padStart(2, "0");
export const toISO = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const hoyISO = () => toISO(new Date());
export const deISO = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const sumarDias = (s, n) => { const d = deISO(s); d.setDate(d.getDate() + n); return toISO(d); };
/* 0 = lunes … 6 = domingo */
export const diaSemana = s => (deISO(s).getDay() + 6) % 7;
export const lunesDe = s => sumarDias(s, -diaSemana(s));

export const hecha = st => !!st && st.hecha !== false && st.peso != null && st.reps != null && st.reps > 0;
export const seriesHechas = ses => (ses.ejercicios || []).reduce((a, e) => a + (e.series || []).filter(hecha).length, 0);
export const seriesTotales = ses => (ses.ejercicios || []).reduce((a, e) => a + (e.saltado ? 0 : (e.series || []).length), 0);
export const kilos = ses => (ses.ejercicios || []).reduce((a, e) => a + (e.series || []).reduce((t, st) => t + (hecha(st) ? st.peso * st.reps : 0), 0), 0);
export const entrenada = ses => !!ses && seriesHechas(ses) > 0;

/* Resumen de la semana de «fecha»: días entrenados, series, kilos y semanas seguidas */
export function resumenSemana(sesiones, fecha = hoyISO()) {
  const lunes = lunesDe(fecha), domingo = sumarDias(lunes, 6);
  const deSemana = sesiones.filter(s => s.fecha >= lunes && s.fecha <= domingo && entrenada(s));
  const dias = Array.from({ length: 7 }, (_, i) => deSemana.some(s => s.fecha === sumarDias(lunes, i)));
  return {
    lunes, dias,
    sesiones: deSemana.length,
    series: deSemana.reduce((a, s) => a + seriesHechas(s), 0),
    kilos: Math.round(deSemana.reduce((a, s) => a + kilos(s), 0)),
    racha: racha(sesiones, fecha)
  };
}

/* Semanas seguidas con al menos un entreno. La semana actual cuenta si ya
   has entrenado; si aún no, la racha sigue viva desde la semana pasada. */
export function racha(sesiones, fecha = hoyISO()) {
  const semanas = new Set(sesiones.filter(entrenada).map(s => lunesDe(s.fecha)));
  let l = lunesDe(fecha);
  if (!semanas.has(l)) l = sumarDias(l, -7);
  let n = 0;
  while (semanas.has(l)) { n++; l = sumarDias(l, -7); }
  return n;
}

const ordenadas = sesiones => sesiones.slice().sort((a, b) => a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0);

/* Las series que hiciste la última vez en un ejercicio, antes de «fecha» */
export function ultimaVez(sesiones, ejercicioId, fecha = hoyISO()) {
  const previas = ordenadas(sesiones).filter(s => s.fecha < fecha).reverse();
  for (const s of previas) {
    const e = (s.ejercicios || []).find(x => x.ejercicioId === ejercicioId && (x.series || []).some(hecha));
    if (e) return { fecha: s.fecha, series: e.series.filter(hecha) };
  }
  return null;
}

/* ¿Es mejor la serie a que la b? Más peso; a igual peso, más repeticiones */
export const mejorQue = (a, b) => !b || a.peso > b.peso || (a.peso === b.peso && a.reps > b.reps);

/* Mejor marca de un ejercicio antes de «fecha» (sin incluirla) o en total */
export function mejorMarca(sesiones, ejercicioId, fecha = null) {
  let mejor = null;
  sesiones.forEach(s => {
    if (fecha && s.fecha >= fecha) return;
    (s.ejercicios || []).forEach(e => {
      if (e.ejercicioId !== ejercicioId) return;
      (e.series || []).filter(hecha).forEach(st => { if (mejorQue(st, mejor)) mejor = { peso: st.peso, reps: st.reps, fecha: s.fecha }; });
    });
  });
  return mejor;
}

/* Récords batidos en una sesión: la mejor serie de cada ejercicio que supera la marca anterior.
   Si es la primera vez que haces el ejercicio no cuenta como récord. */
export function recordsDeSesion(sesiones, ses) {
  const out = [];
  (ses.ejercicios || []).forEach(e => {
    const antes = mejorMarca(sesiones, e.ejercicioId, ses.fecha);
    if (!antes) return;
    let top = null;
    (e.series || []).filter(hecha).forEach(st => { if (mejorQue(st, top)) top = st; });
    if (top && mejorQue(top, antes)) out.push({ ejercicioId: e.ejercicioId, peso: top.peso, reps: top.reps, antes });
  });
  return out;
}

/* Puntos para la gráfica de un ejercicio: peso máximo de cada día */
export function puntosEjercicio(sesiones, ejercicioId) {
  const out = [];
  ordenadas(sesiones).forEach(s => {
    const e = (s.ejercicios || []).find(x => x.ejercicioId === ejercicioId);
    const hs = e ? (e.series || []).filter(hecha) : [];
    if (hs.length) out.push({ fecha: s.fecha, peso: Math.max(...hs.map(x => x.peso)) });
  });
  return out;
}

/* Sesión nueva a partir de un día de la rutina */
export function sesionDesdeDia(dia, fecha, ahora = new Date().toISOString()) {
  return {
    fecha, nombreDia: dia ? dia.nombre : "Entreno libre", inicio: ahora, fin: null,
    ejercicios: (dia ? dia.ejercicios : []).map(x => ({
      ejercicioId: x.ejercicioId,
      series: Array.from({ length: Math.max(1, x.series || 1) }, () => ({ peso: null, reps: null, hecha: false }))
    }))
  };
}

/* Conversión de unidades para mostrar; se guarda siempre en kg */
export const LB = 2.20462;
export const aUnidad = (kg, u) => kg == null ? null : u === "lb" ? Math.round(kg * LB * 10) / 10 : Math.round(kg * 100) / 100;
export const aKg = (v, u) => v == null ? null : u === "lb" ? Math.round(v / LB * 1000) / 1000 : v;

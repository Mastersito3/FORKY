/* FORKY — la app entera (versión 2, rediseño «juguete espacial»).
   Pantallas: Hoy · Entreno (se abre desde Hoy) · Rutina · Progreso · Ajustes.
   Datos en Firebase con tu cuenta de Google. Para probar sin Firebase:
   sirve la carpeta y abre localhost:8765/?local&demo */

import * as C from "./calc.js";
import { rutinaParaCargar, RUTINA_ID } from "./rutina-pdf.js";
import { GOOGLE_CLIENT_ID } from "./config.js";

export const VERSION = "2.0.3";
const LOCAL = new URLSearchParams(location.search).has("local");
const DB = await import(LOCAL ? "./db-local.js" : "./db.js");

/* ---------- estado ---------- */
const S = {
  user: null, ajustesRaw: null, ejercicios: [], sesiones: [], planes: [],
  servidor: {}, pendiente: false,
  vista: "hoy",            // hoy | entreno | rutina | dia | progreso | ajustes
  trabajo: null,           // la sesión que estás haciendo (copia de trabajo)
  borrador: null,          // el día de la rutina que estás editando { i, dia }
  prog: { modo: "graficas", ej: null },
  descanso: null,          // { fin, total }
  hoja: null,              // ventana abierta: { tipo, ... }
  repintar: false
};
const $app = document.getElementById("app");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (n, d = 1) => n == null ? "" : Number(n).toLocaleString("es-ES", { maximumFractionDigits: d, useGrouping: "always" });
const fechaLarga = iso => C.deISO(iso).toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" }).replace(/\./g, "").replace(",", "");
const LETRAS = ["L", "M", "X", "J", "V", "S", "D"];
const NOMBRES_DIA = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];

/* ---------- ajustes ---------- */
const aj = () => {
  const a = S.ajustesRaw || {};
  const viejo = a.entreno && a.entreno.descansoMin ? a.entreno.descansoMin * 60 : null;
  return { descanso: a.descanso ?? viejo ?? 90, sonido: a.sonido !== false, tema: a.tema === "noche" ? "noche" : "dia", unidad: a.unidad === "lb" ? "lb" : "kg" };
};
const U = () => aj().unidad;
const peso = kg => `${fmt(C.aUnidad(kg, U()))} ${U()}`;
function guardarAjustes(cambios) {
  S.ajustesRaw = { ...(S.ajustesRaw || {}), schema: 2, ...cambios };
  pintar();
  return DB.guardarAjustes(S.user.uid, S.ajustesRaw).catch(fallo);
}
function aplicarTema() {
  const t = aj().tema;
  document.documentElement.dataset.theme = t;
  try { localStorage.setItem("forky:tema", t); } catch (e) {}
  const m = document.querySelector('meta[name="theme-color"]');
  if (m) m.content = t === "noche" ? "#1A1450" : "#6FC4FF";
}

/* ---------- datos ---------- */
const plan = () => S.planes.find(p => p.id === RUTINA_ID) || S.planes[0] || null;
const diaDe = fecha => { const p = plan(); return p ? p.dias[C.diaSemana(fecha)] : null; };
const ejPorId = id => S.ejercicios.find(e => e.id === id);
const nombreEj = id => (ejPorId(id) || {}).nombre || "Ejercicio borrado";
const sesionDe = fecha => S.sesiones.find(s => s.fecha === fecha);

function fallo(e) { console.error(e); toast("No se ha podido guardar. Se reintentará al volver la conexión."); }

let tGuardar = null;
function guardarTrabajo(ya = false) {
  clearTimeout(tGuardar);
  const ses = S.trabajo; if (!ses) return;
  const hacer = () => {
    const i = S.sesiones.findIndex(s => s.fecha === ses.fecha);
    const copia = JSON.parse(JSON.stringify(ses));
    if (i >= 0) S.sesiones[i] = copia; else S.sesiones.push(copia);
    DB.guardarDoc(S.user.uid, "sesiones", ses.fecha, copia).catch(fallo);
  };
  if (ya) hacer(); else tGuardar = setTimeout(hacer, 600);
}

/* Carga tu rutina de 4 días la primera vez (solo con datos del servidor, para no pisar nada) */
async function sembrarRutina() {
  if (S.planes.length || !S.servidor.planes || !S.servidor.ejercicios || S.sembrando) return;
  S.sembrando = true;
  const { ejercicios, plan } = rutinaParaCargar(S.ejercicios);
  try {
    if (ejercicios.length) await DB.guardarVarios(S.user.uid, "ejercicios", ejercicios.map(e => [e.id, e]));
    await DB.guardarDoc(S.user.uid, "planes", plan.id, plan);
  } catch (e) { fallo(e); }
}

/* ---------- arranque ---------- */
async function iniciar() {
  try { await DB.iniciarFirebase(); }
  catch (e) { $app.innerHTML = `<div class="entrada"><p class="panel liso">No se ha podido conectar. Revisa la conexión y vuelve a abrir FORKY.</p></div>`; return; }
  // Si se entró con redirección (algunos móviles), aquí llega el resultado o el error
  if (!LOCAL && DB.resultadoRedireccion) DB.resultadoRedireccion().catch(e => { S.errorEntrada = mensajeError(e); if (!S.user) pintarEntrada(); });
  let quitar = null;
  DB.alCambiarUsuario(u => {
    if (quitar) { quitar(); quitar = null; }
    S.user = u;
    if (!u) { pintarEntrada(); return; }
    S.ejercicios = []; S.sesiones = []; S.planes = []; S.servidor = {}; S.ajustesRaw = null; S.cargado = false;
    $app.innerHTML = `<div class="cargando"><img src="icons/icon.svg" alt="Cargando"></div>`;
    quitar = DB.escuchar(u.uid, (nombre, valor, pendiente, cache) => {
      if (nombre === "ajustes") S.ajustesRaw = valor; else S[nombre] = valor || [];
      if (!cache) S.servidor[nombre] = true;
      S.pendiente = !!pendiente;
      S.cargado = true;
      aplicarTema();
      sembrarRutina();
      pintarSiSePuede();
    }, e => { console.error(e); toast("Error al leer tus datos: " + (e.code || e.message)); });
  });
}

const mensajeError = e => {
  const c = (e && e.code) || "";
  if (c === "auth/popup-closed-by-user" || c === "auth/cancelled-popup-request") return "";
  if (c === "auth/unauthorized-domain") return "Este dominio no está autorizado en Firebase (Authentication → Configuración → Dominios autorizados).";
  if (c === "auth/network-request-failed") return "Sin conexión. Prueba otra vez con internet.";
  return "No se ha podido entrar" + (c ? ` (${c})` : "") + ".";
};

/* Botón oficial de Google (Google Identity Services). En el móvil es la forma
   fiable de entrar: Google devuelve la cuenta directamente a la página, sin
   ventanas ni redirecciones que el navegador puede cortar. Necesita
   GOOGLE_CLIENT_ID en js/config.js. */
let gis = null;
function cargarGIS() {
  if (gis) return gis;
  gis = new Promise((res, rej) => {
    const sc = document.createElement("script");
    sc.src = "https://accounts.google.com/gsi/client"; sc.async = true;
    sc.onload = () => {
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID, ux_mode: "popup",
        callback: r => DB.entrarConToken(r.credential).catch(e => { S.errorEntrada = mensajeError(e); pintarEntrada(); })
      });
      res();
    };
    sc.onerror = () => { gis = null; rej(new Error("No se pudo cargar el botón de Google.")); };
    document.head.appendChild(sc);
  });
  return gis;
}

function pintarEntrada() {
  const conGIS = !!GOOGLE_CLIENT_ID && !LOCAL;
  $app.innerHTML = `<div class="entrada">
    <img src="icons/icon.svg" alt="">
    <div class="logo">FORKY</div>
    <div class="panel">
      <p class="sub" style="margin-bottom:14px">Tus pesos, tus descansos y tus récords, en tu cuenta de Google.</p>
      ${conGIS ? `<div id="gbtn" style="display:flex;justify-content:center;min-height:44px;margin-bottom:12px"></div>` : ""}
      <button class="${conGIS ? "boton2" : "boton"}" data-a="entrar">${conGIS ? "Otra forma de entrar" : "Entrar con Google"}</button>
      ${S.errorEntrada ? `<p class="sub" style="margin-top:12px;color:#C0242C">${esc(S.errorEntrada)}</p>` : ""}
    </div>
  </div>`;
  if (conGIS) cargarGIS().then(() => {
    const h = document.getElementById("gbtn"); if (!h) return;
    window.google.accounts.id.renderButton(h, { type: "standard", theme: "filled_blue", size: "large", text: "continue_with", shape: "pill", locale: "es", width: 260 });
  }).catch(e => { const h = document.getElementById("gbtn"); if (h) h.textContent = e.message; });
}

/* No repinta mientras escribes un peso: se perdería el cursor */
function pintarSiSePuede() {
  const f = document.activeElement;
  if (f && f.tagName === "INPUT" && $app.contains(f)) { S.repintar = true; return; }
  pintar();
}
document.addEventListener("focusout", () => setTimeout(() => {
  const f = document.activeElement;
  if (S.repintar && !(f && f.tagName === "INPUT")) { S.repintar = false; pintar(); }
}, 0));

/* ---------- pintar ---------- */
function pintar() {
  if (!S.user || !S.cargado) return;
  const vistas = { hoy: vHoy, entreno: vEntreno, rutina: vRutina, dia: vDia, progreso: vProgreso, ajustes: vAjustes };
  const conPestanas = !["entreno", "dia"].includes(S.vista);
  const y = window.scrollY;
  $app.innerHTML = (vistas[S.vista] || vHoy)() + (conPestanas ? pestanas() : "") + pintarHoja();
  if (S.mismoScroll) window.scrollTo(0, y);
  S.mismoScroll = false;
  pintarDescanso();
}
const repintar = () => { S.mismoScroll = true; pintar(); };
function ir(v) { S.vista = v; S.hoja = null; pintar(); window.scrollTo(0, 0); }

function cabecera(titulo, atras) {
  if (atras) return `<header class="cab"><button class="atras" data-a="${atras}" aria-label="Volver">‹</button><h1>${esc(titulo)}</h1>${estado()}</header>`;
  return `<header class="cab"><img src="icons/icon.svg" alt=""><span class="logo">FORKY</span>${estado()}</header>`;
}
const estado = () => navigator.onLine === false ? `<span class="pill off">Sin conexión</span>`
  : S.pendiente ? `<span class="pill off">Guardando…</span>` : `<span class="pill">● Guardado</span>`;

const ICON = {
  hoy: '<path d="M3 11 12 4l9 7v9H3z" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"/>',
  rutina: '<path d="M2 12h3M19 12h3M5 7v10M19 7v10M8 9v6M16 9v6M8 12h8" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>',
  progreso: '<path d="M3 20h18M5 16l5-5 4 3 6-7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>',
  ajustes: '<circle cx="12" cy="12" r="3.5" fill="none" stroke="currentColor" stroke-width="2.6"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/>'
};
function pestanas() {
  const t = [["hoy", "Hoy"], ["rutina", "Rutina"], ["progreso", "Progreso"], ["ajustes", "Ajustes"]];
  return `<nav class="pestanas">${t.map(([k, n]) => `<button class="${S.vista === k ? "on" : ""}" data-a="ir" data-v="${k}"><i><svg viewBox="0 0 24 24">${ICON[k]}</svg></i>${n.toUpperCase()}</button>`).join("")}</nav>`;
}

/* Pelota de juguete para los récords (diseño propio) */
function pelota(cls = "") {
  return `<svg class="${cls}" viewBox="0 0 100 100" aria-hidden="true"><defs><clipPath id="pc"><circle cx="50" cy="50" r="44"/></clipPath></defs>
    <circle cx="53" cy="54" r="44" fill="#1E1640"/>
    <g clip-path="url(#pc)"><rect width="100" height="100" fill="#fff"/>
      <path d="M0 0h100v30Q50 44 0 30z" fill="#7B4FE0"/><path d="M0 100h100V72Q50 58 0 72z" fill="#7EE04A"/>
      <path d="M0 30Q50 44 100 30v6Q50 50 0 36z" fill="#3FA9F5"/></g>
    <circle cx="50" cy="50" r="44" fill="none" stroke="#1E1640" stroke-width="4"/>
    <path d="M50 37l4.2 8.6 9.4 1.3-6.8 6.6 1.6 9.4L50 58.5l-8.4 4.4 1.6-9.4-6.8-6.6 9.4-1.3z" fill="#3FA9F5" stroke="#1E1640" stroke-width="3" stroke-linejoin="round"/>
    <path d="M22 26a32 32 0 0 1 18-12" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".8"/></svg>`;
}

/* ---------- HOY ---------- */
function vHoy() {
  const hoy = C.hoyISO(), dia = diaDe(hoy), ses = sesionDe(hoy);
  const r = C.resumenSemana(S.sesiones, hoy), hoyN = C.diaSemana(hoy);
  let mision;
  if (ses || (dia && dia.ejercicios.length)) {
    const total = ses ? C.seriesTotales(ses) : dia.ejercicios.reduce((a, x) => a + x.series, 0);
    const hechas = ses ? C.seriesHechas(ses) : 0;
    const terminado = ses && ses.fin;
    const boton = terminado
      ? `<button class="boton azul" data-a="resumen" data-f="${hoy}">¡Hecho! Ver resumen</button>
         <div class="botones" style="margin-top:14px;justify-content:center"><button class="boton2" data-a="empezar">Seguir entrenando</button></div>`
      : `<button class="boton" data-a="empezar">${ses ? "Seguir entrenando" : "¡Despegamos! A entrenar"}</button>`;
    mision = `<div class="mision">
        <div class="anillo" style="--p:${total ? Math.round(hechas / total * 100) : 0}"><div><span><b>${hechas}</b>/${total}<br>series</span></div></div>
        <div><div class="eti">${terminado ? "Misión cumplida" : "Misión de hoy"}</div><div class="titulo">${esc(ses ? ses.nombreDia : dia.nombre)}</div>
        <div class="sub">${ses ? `${fmt(C.aUnidad(C.kilos(ses), U()), 0)} ${U()} movidos` : `${dia.ejercicios.length} ejercicios`}</div></div>
      </div>${boton}`;
  } else {
    mision = `<div class="mision">
        <svg class="descanso-dibujo" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="40" fill="#E9E0FF" stroke="#1E1640" stroke-width="4"/><path d="M62 28a24 24 0 1 0 12 32 18 18 0 1 1-12-32z" fill="#7B4FE0" stroke="#1E1640" stroke-width="4" stroke-linejoin="round"/><path d="M30 30l2 5 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1z" fill="#7EE04A" stroke="#1E1640" stroke-width="2"/></svg>
        <div><div class="eti">Hoy</div><div class="titulo">Toca descanso</div><div class="sub">Recarga pilas para el próximo día.</div></div>
      </div>
      <div class="botones" style="justify-content:center"><button class="boton2" data-a="elegirDia">Entrenar igualmente</button></div>`;
  }
  return cabecera() + `<main>
    <div class="chapa">Hoy · ${esc(fechaLarga(hoy))}</div>
    <section class="panel">${mision}</section>
    <section class="panel">
      <h3>★ Esta semana</h3>
      <div class="dias">${LETRAS.map((l, i) => `<div class="dia ${r.dias[i] ? "ok" : ""} ${i === hoyN ? "hoy" : ""}" title="${NOMBRES_DIA[i]}">${l}</div>`).join("")}</div>
      <div class="datos">
        <div class="dato"><b>${r.sesiones}</b><span>${r.sesiones === 1 ? "Día entrenado" : "Días entrenados"}</span></div>
        <div class="dato"><b>${r.series}</b><span>Series</span></div>
        <div class="dato"><b>${fmt(C.aUnidad(r.kilos, U()), 0)}</b><span>${U()} levantados</span></div>
        <div class="dato"><b>${r.racha}</b><span>${r.racha === 1 ? "Semana seguida" : "Semanas seguidas"}</span></div>
      </div>
    </section>
  </main>`;
}

function empezar(diaElegido) {
  const hoy = C.hoyISO();
  const existente = sesionDe(hoy);
  if (existente) {
    S.trabajo = JSON.parse(JSON.stringify(existente));
    if (S.trabajo.fin) { S.trabajo.fin = null; guardarTrabajo(true); }
  } else {
    const dia = diaElegido !== undefined ? (diaElegido === -1 ? null : plan().dias[diaElegido]) : diaDe(hoy);
    S.trabajo = C.sesionDesdeDia(dia, hoy);
    guardarTrabajo(true);
  }
  despierto(true);
  ir("entreno");
}

/* ---------- ENTRENO ---------- */
function vEntreno() {
  const ses = S.trabajo;
  if (!ses) { S.vista = "hoy"; return vHoy(); }
  const u = U();
  const tarjetas = ses.ejercicios.map((e, i) => {
    const ult = C.ultimaVez(S.sesiones, e.ejercicioId, ses.fecha);
    const hechas = e.series.filter(C.hecha).length;
    const series = e.saltado ? "" : `<div class="series">${e.series.map((st, j) => {
      const ref = ult ? (ult.series[j] || ult.series[ult.series.length - 1]) : null;
      return `<div class="serie ${C.hecha(st) ? "hecha" : ""}">
        <span class="n">${j + 1}</span>
        <label class="campo"><input inputmode="decimal" autocomplete="off" data-i="${i}" data-j="${j}" data-k="peso" value="${st.peso != null ? C.aUnidad(st.peso, u) : ""}" placeholder="${ref ? C.aUnidad(ref.peso, u) : "peso"}" aria-label="Peso serie ${j + 1}"><span>${u}</span></label>
        <label class="campo"><input inputmode="numeric" autocomplete="off" data-i="${i}" data-j="${j}" data-k="reps" value="${st.reps ?? ""}" placeholder="${ref ? ref.reps : "reps"}" aria-label="Repeticiones serie ${j + 1}"><span>rep</span></label>
        <button class="check" data-a="check" data-i="${i}" data-j="${j}" aria-label="Marcar serie ${j + 1}">✓</button>
      </div>`; }).join("")}</div>`;
    return `<section class="panel ej ${e.saltado ? "saltado" : ""}">
      <div class="ej-cab"><span class="nombre">${esc(nombreEj(e.ejercicioId))}</span><span class="cuenta ${hechas && hechas === e.series.length ? "lleno" : ""}">${e.saltado ? "Saltado" : `${hechas}/${e.series.length}`}</span></div>
      <div class="ultima">${ult ? `La última vez (${esc(fechaLarga(ult.fecha))}): ${ult.series.map(s => `<b>${fmt(C.aUnidad(s.peso, u))}×${s.reps}</b>`).join(" · ")}` : "Primera vez: lo que apuntes hoy será tu marca."}</div>
      ${series}
      <div class="ej-pie">
        ${e.saltado ? `<button class="boton2" data-a="saltar" data-i="${i}">Recuperar</button>` : `
        <button class="boton2" data-a="masSerie" data-i="${i}">+ Serie</button>
        <button class="boton2" data-a="menosSerie" data-i="${i}" ${e.series.length < 2 ? "disabled" : ""}>− Serie</button>
        <button class="boton2" data-a="cambiar" data-i="${i}">Cambiar</button>
        <button class="boton2" data-a="saltar" data-i="${i}">Saltar</button>`}
      </div>
    </section>`;
  }).join("");
  return cabecera(ses.nombreDia, "salirEntreno") + `<main>
    ${tarjetas || `<section class="panel liso vacio">Aún no hay ejercicios. Añade el primero.</section>`}
    <button class="boton morado" data-a="anadirEj">+ Añadir ejercicio</button>
    <button class="boton" data-a="terminar">Terminar entreno</button>
  </main>`;
}

function leerNumero(v) {
  const n = parseFloat(String(v).replace(",", "."));
  return isFinite(n) && n >= 0 ? n : null;
}

$app.addEventListener("input", ev => {
  const t = ev.target;
  if (t.dataset.k && S.trabajo) {
    const st = S.trabajo.ejercicios[+t.dataset.i].series[+t.dataset.j];
    const n = leerNumero(t.value);
    st[t.dataset.k] = t.dataset.k === "peso" ? C.aKg(n, U()) : (n == null ? null : Math.round(n));
    guardarTrabajo();
  }
  if (t.dataset.buscar !== undefined && S.hoja) { S.hoja.q = t.value; pintarListaEj(); }
});

function marcarSerie(i, j) {
  const ses = S.trabajo, e = ses.ejercicios[i], st = e.series[j];
  if (C.hecha(st)) { st.hecha = false; guardarTrabajo(true); repintar(); return; }
  // Si no has escrito nada, se usa lo de la última vez (lo que ves en gris)
  const ult = C.ultimaVez(S.sesiones, e.ejercicioId, ses.fecha);
  const ref = ult ? (ult.series[j] || ult.series[ult.series.length - 1]) : null;
  if (st.peso == null && ref) st.peso = ref.peso;
  if (st.reps == null && ref) st.reps = ref.reps;
  if (st.peso == null || !st.reps) { toast("Escribe el peso y las repeticiones"); return; }
  st.hecha = true;
  // ¿Récord? Mejor que tu marca de antes de hoy y que las otras series de hoy
  const antes = C.mejorMarca(S.sesiones.filter(s => s.fecha !== ses.fecha), e.ejercicioId);
  let tope = antes;
  e.series.forEach((x, k) => { if (k !== j && C.hecha(x) && C.mejorQue(x, tope)) tope = x; });
  guardarTrabajo(true);
  empezarDescanso();
  repintar();
  if (antes && C.mejorQue(st, tope)) celebrar(e.ejercicioId, st);
}

/* ---------- descanso ---------- */
/* Sonido de fin de descanso. El audio se prepara al tocar ✓ (el móvil solo deja
   sonar si antes has tocado la pantalla). En iPhone se pide modo «playback» para
   que suene aunque tenga el interruptor de silencio puesto. */
let audio = null;
function prepararSonido() {
  if (!aj().sonido) return;
  try {
    if (navigator.audioSession) navigator.audioSession.type = "playback";
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === "suspended") audio.resume();
  } catch (e) {}
}
function pitido() {
  if (!aj().sonido || !audio) return;
  try {
    const t0 = audio.currentTime + 0.05;
    [0, 0.25, 0.5].forEach((d, k) => {
      const o = audio.createOscillator(), g = audio.createGain();
      o.type = "square"; o.frequency.value = k === 2 ? 1320 : 880;
      g.gain.setValueAtTime(0.0001, t0 + d);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + d + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + (k === 2 ? 0.4 : 0.18));
      o.connect(g).connect(audio.destination);
      o.start(t0 + d); o.stop(t0 + d + 0.45);
    });
  } catch (e) {}
}
let tDescanso = null;
function empezarDescanso() {
  prepararSonido();
  const seg = aj().descanso;
  S.descanso = { fin: Date.now() + seg * 1000, total: seg };
  clearInterval(tDescanso);
  tDescanso = setInterval(pintarDescanso, 250);
  pintarDescanso();
}
function pintarDescanso() {
  let capa = document.getElementById("capa-descanso");
  const d = S.descanso;
  if (!d || S.vista !== "entreno") { if (capa) capa.remove(); return; }
  const queda = Math.ceil((d.fin - Date.now()) / 1000);
  if (!capa) { capa = document.createElement("div"); capa.id = "capa-descanso"; document.body.appendChild(capa); }
  if (queda <= 0) {
    if (!d.avisado) {
      d.avisado = true;
      if (navigator.vibrate) navigator.vibrate([400, 150, 400, 150, 400]);
      pitido();
      setTimeout(() => { if (S.descanso === d) { S.descanso = null; clearInterval(tDescanso); pintarDescanso(); } }, 4000);
    }
    capa.innerHTML = `<div class="descanso fin"><span class="reloj">¡YA!</span><span class="lucky" style="flex:1;font-size:18px">A por la siguiente serie</span><button class="mini" data-a="finDescanso" aria-label="Cerrar">✕</button></div>`;
    return;
  }
  const m = Math.floor(queda / 60), s = String(queda % 60).padStart(2, "0");
  capa.innerHTML = `<div class="descanso" role="timer"><span class="reloj">${m}:${s}</span>
    <span class="barra"><i style="width:${Math.max(0, 100 - (d.fin - Date.now()) / (d.total * 10))}%"></i></span>
    <button class="mini" data-a="masDescanso" aria-label="15 segundos más">+15</button>
    <button class="mini" data-a="finDescanso" aria-label="Saltar descanso">✕</button></div>`;
}

/* Mantiene la pantalla encendida mientras entrenas (si el móvil lo permite) */
let candado = null;
async function despierto(si) {
  try {
    if (si && "wakeLock" in navigator && !candado) { candado = await navigator.wakeLock.request("screen"); candado.addEventListener("release", () => { candado = null; }); }
    if (!si && candado) { await candado.release(); candado = null; }
  } catch (e) {}
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && S.vista === "entreno") despierto(true); });

/* ---------- récord ---------- */
function celebrar(ejId, st) {
  if (navigator.vibrate) navigator.vibrate([80, 60, 80, 60, 200]);
  const capa = document.createElement("div");
  capa.className = "celebra";
  capa.innerHTML = `<div class="panel caja">${pelota("pelota")}
    <div class="titulo">¡Nuevo récord!</div>
    <p class="sub" style="margin:8px 0 16px">${esc(nombreEj(ejId))}<br><b style="color:var(--tinta);font-size:20px">${peso(st.peso)} × ${st.reps}</b></p>
    <button class="boton">¡Genial!</button></div>`;
  capa.addEventListener("click", () => capa.remove());
  document.body.appendChild(capa);
  const colores = ["#7B4FE0", "#7EE04A", "#3FA9F5", "#FFFFFF"];
  for (let k = 0; k < 28; k++) {
    const c = document.createElement("i");
    c.className = "confeti";
    c.style.left = Math.random() * 100 + "vw";
    c.style.background = colores[k % 4];
    c.style.animationDelay = Math.random() * .5 + "s";
    document.body.appendChild(c);
    setTimeout(() => c.remove(), 2400);
  }
}

/* ---------- terminar y resumen ---------- */
function terminar() {
  const ses = S.trabajo;
  if (!C.seriesHechas(ses)) {
    // Sin ninguna serie hecha no se guarda nada
    S.sesiones = S.sesiones.filter(s => s.fecha !== ses.fecha);
    DB.borrarDoc(S.user.uid, "sesiones", ses.fecha).catch(fallo);
    S.trabajo = null; S.descanso = null; despierto(false);
    toast("No has marcado ninguna serie: no se guarda este entreno.");
    ir("hoy"); return;
  }
  ses.fin = new Date().toISOString();
  guardarTrabajo(true);
  S.trabajo = null; S.descanso = null; despierto(false);
  S.vista = "hoy";
  S.hoja = { tipo: "resumen", fecha: ses.fecha };
  pintar(); window.scrollTo(0, 0);
}

function hojaResumen(fecha) {
  const ses = sesionDe(fecha); if (!ses) return "";
  const recs = C.recordsDeSesion(S.sesiones, ses);
  const min = ses.inicio && ses.fin ? Math.round((new Date(ses.fin) - new Date(ses.inicio)) / 60000) : null;
  return `<h2>${esc(ses.nombreDia)}</h2><div class="sub">${esc(fechaLarga(fecha))}</div>
    <div class="datos">
      <div class="dato"><b>${C.seriesHechas(ses)}</b><span>Series</span></div>
      <div class="dato"><b>${fmt(C.aUnidad(C.kilos(ses), U()), 0)}</b><span>${U()} levantados</span></div>
      <div class="dato"><b>${min != null && min < 600 ? min : "—"}</b><span>Minutos</span></div>
      <div class="dato"><b>${recs.length}</b><span>${recs.length === 1 ? "Récord" : "Récords"}</span></div>
    </div>
    ${recs.map(r => `<div class="marca">${pelota()}<div><b>${esc(nombreEj(r.ejercicioId))}</b><div class="sub">${peso(r.peso)} × ${r.reps} (antes ${peso(r.antes.peso)} × ${r.antes.reps})</div></div></div>`).join("")}
    <div class="lista">${ses.ejercicios.filter(e => e.series.some(C.hecha)).map(e => `<div class="item"><span class="principal"><b>${esc(nombreEj(e.ejercicioId))}</b><span>${e.series.filter(C.hecha).map(s => `${fmt(C.aUnidad(s.peso, U()))}×${s.reps}`).join(" · ")}</span></span></div>`).join("")}</div>`;
}

/* ---------- elegir ejercicio (cambiar / añadir) ---------- */
const clave = s => String(s || "").toLocaleLowerCase("es").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
function hojaEjercicios() {
  return `<h2>${S.hoja.titulo}</h2>
    <input type="search" data-buscar placeholder="Busca o escribe uno nuevo" value="${esc(S.hoja.q || "")}" autocomplete="off">
    <div class="lista" id="lista-ej">${listaEj()}</div>`;
}
function listaEj() {
  const q = clave(S.hoja.q);
  const lista = S.ejercicios.filter(e => !q || clave(e.nombre).includes(q)).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const exacto = S.ejercicios.some(e => clave(e.nombre) === q);
  return (q && !exacto ? `<button class="item" data-a="crearEj"><span class="letra" style="background:var(--verde);color:var(--tinta)">+</span><span class="principal"><b>Crear «${esc(S.hoja.q.trim())}»</b><span>Ejercicio nuevo</span></span></button>` : "")
    + lista.map(e => `<button class="item" data-a="elegirEj" data-id="${esc(e.id)}"><span class="principal"><b>${esc(e.nombre)}</b></span><span class="flecha">›</span></button>`).join("");
}
function pintarListaEj() { const l = document.getElementById("lista-ej"); if (l) l.innerHTML = listaEj(); }
function ejercicioElegido(id) {
  const h = S.hoja; S.hoja = null;
  if (h.para === "entreno") {
    const ses = S.trabajo;
    if (h.i != null) {
      const e = ses.ejercicios[h.i];
      ses.ejercicios[h.i] = { ejercicioId: id, series: e.series.map(() => ({ peso: null, reps: null, hecha: false })) };
    } else ses.ejercicios.push({ ejercicioId: id, series: [1, 2, 3].map(() => ({ peso: null, reps: null, hecha: false })) });
    guardarTrabajo(true);
  } else if (h.para === "dia") {
    S.borrador.dia.ejercicios.push({ ejercicioId: id, series: 3 });
  }
  repintar();
}
async function crearEjercicio() {
  const nombre = (S.hoja.q || "").trim(); if (!nombre) return;
  const e = { id: "e-" + Date.now().toString(36), nombre };
  S.ejercicios.push(e);
  DB.guardarDoc(S.user.uid, "ejercicios", e.id, e).catch(fallo);
  ejercicioElegido(e.id);
}

/* ---------- RUTINA ---------- */
function vRutina() {
  const p = plan();
  return cabecera() + `<main>
    <div class="chapa">Tu rutina</div>
    <section class="panel">
      <h3>★ Semana tipo</h3>
      <p class="sub">Toca un día para cambiar sus ejercicios y series.</p>
      <div class="lista">${p ? p.dias.map((d, i) => d.ejercicios.length
        ? `<button class="item" data-a="editarDia" data-i="${i}"><span class="letra">${LETRAS[i]}</span><span class="principal"><b>${esc(d.nombre || NOMBRES_DIA[i])}</b><span>${d.ejercicios.length} ejercicios · ${d.ejercicios.reduce((a, x) => a + x.series, 0)} series</span></span><span class="flecha">›</span></button>`
        : `<button class="item descanso-dia" data-a="editarDia" data-i="${i}"><span class="letra">${LETRAS[i]}</span><span class="principal"><b>${NOMBRES_DIA[i]}</b><span>Descanso</span></span><span class="flecha">+</span></button>`).join("")
        : `<p class="vacio">Cargando tu rutina…</p>`}</div>
    </section>
  </main>`;
}
function vDia() {
  const { i, dia } = S.borrador;
  return cabecera(NOMBRES_DIA[i], "cerrarDia") + `<main>
    <section class="panel">
      <div class="eti">Nombre del día</div>
      <label class="campo"><input type="text" data-nombre value="${esc(dia.nombre)}" placeholder="Por ejemplo: Día 1 · Pierna" style="text-align:left;padding:0 12px;font-size:17px;margin-top:6px"></label>
      <div class="lista">${dia.ejercicios.map((x, k) => `<div class="item editar">
          <span class="principal"><b>${esc(nombreEj(x.ejercicioId))}</b><span>${x.series} ${x.series === 1 ? "serie" : "series"}</span></span>
          <span class="controles"><button class="mini" data-a="serieDia" data-k="${k}" data-d="-1" aria-label="Una serie menos">−</button>
          <button class="mini" data-a="serieDia" data-k="${k}" data-d="1" aria-label="Una serie más">+</button>
          <button class="mini" data-a="subirDia" data-k="${k}" aria-label="Subir" ${k ? "" : "disabled"}>↑</button>
          <button class="mini" data-a="quitarDia" data-k="${k}" aria-label="Quitar" style="background:#FFD9DB">✕</button></span>
        </div>`).join("") || `<p class="vacio">Día de descanso. Añade ejercicios para convertirlo en día de entreno.</p>`}</div>
    </section>
    <button class="boton morado" data-a="anadirEjDia">+ Añadir ejercicio</button>
    <button class="boton" data-a="guardarDia">Guardar</button>
    ${dia.ejercicios.length ? `<div class="botones" style="justify-content:center"><button class="boton2 peligro" data-a="vaciarDia">Dejarlo como descanso</button></div>` : ""}
  </main>`;
}
function guardarDia() {
  const p = JSON.parse(JSON.stringify(plan()));
  const { i, dia } = S.borrador;
  dia.nombre = dia.nombre.trim() || (dia.ejercicios.length ? NOMBRES_DIA[i] : "");
  p.dias[i] = dia; p.actualizado = new Date().toISOString();
  S.planes = S.planes.map(x => x.id === p.id ? p : x);
  DB.guardarDoc(S.user.uid, "planes", p.id, p).catch(fallo);
  S.borrador = null;
  toast("Rutina guardada");
  ir("rutina");
}

/* ---------- PROGRESO ---------- */
function vProgreso() {
  const modo = S.prog.modo;
  return cabecera() + `<main>
    <div class="chapa">Tu progreso</div>
    <div class="segmentos"><button class="${modo === "graficas" ? "on" : ""}" data-a="modo" data-m="graficas">Gráficas</button><button class="${modo === "historial" ? "on" : ""}" data-a="modo" data-m="historial">Historial</button></div>
    ${modo === "graficas" ? graficas() : historial()}
  </main>`;
}
function graficas() {
  const conDatos = S.ejercicios.map(e => ({ e, p: C.puntosEjercicio(S.sesiones, e.id) })).filter(x => x.p.length);
  if (!conDatos.length) return `<section class="panel vacio">Cuando registres tu primer entreno, aquí verás cómo suben tus pesos.</section>`;
  conDatos.sort((a, b) => a.e.nombre.localeCompare(b.e.nombre, "es"));
  let sel = conDatos.find(x => x.e.id === S.prog.ej);
  if (!sel) { sel = conDatos.slice().sort((a, b) => a.p[a.p.length - 1].fecha < b.p[b.p.length - 1].fecha ? 1 : -1)[0]; S.prog.ej = sel.e.id; }
  const m = C.mejorMarca(S.sesiones, sel.e.id);
  const pts = sel.p, primero = pts[0].peso, ultimo = pts[pts.length - 1].peso;
  return `<section class="panel">
    <h3>★ Peso por ejercicio</h3>
    <select class="selector" data-sel-ej aria-label="Ejercicio">${conDatos.map(x => `<option value="${esc(x.e.id)}" ${x === sel ? "selected" : ""}>${esc(x.e.nombre)}</option>`).join("")}</select>
    ${svgGrafica(pts)}
    <div class="datos" style="margin-top:12px">
      <div class="dato"><b>${pts.length}</b><span>${pts.length === 1 ? "Día" : "Días"}</span></div>
      <div class="dato"><b>${ultimo >= primero ? "+" : ""}${fmt(C.aUnidad(ultimo - primero, U()))}</b><span>${U()} desde el inicio</span></div>
    </div>
    ${m ? `<div class="marca">${pelota()}<div><div class="eti">Mejor marca</div><b style="font-size:20px">${peso(m.peso)} × ${m.reps}</b><div class="sub">${esc(fechaLarga(m.fecha))}</div></div></div>` : ""}
  </section>`;
}
function svgGrafica(pts) {
  const W = 340, H = 190, iz = 44, de = 12, ar = 14, ab = 30;
  const u = U(), ys = pts.map(p => C.aUnidad(p.peso, u));
  let lo = Math.min(...ys), hi = Math.max(...ys);
  if (hi - lo < 1) { lo -= 2.5; hi += 2.5; }
  const pad = (hi - lo) * .12; lo = Math.max(0, lo - pad); hi += pad;
  const x = k => pts.length === 1 ? (iz + W - de) / 2 : iz + k * (W - iz - de) / (pts.length - 1);
  const y = v => ar + (hi - v) * (H - ar - ab) / (hi - lo);
  const linea = ys.map((v, k) => `${x(k).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const marcas = [lo, (lo + hi) / 2, hi];
  return `<svg class="grafica" viewBox="0 0 ${W} ${H}" role="img" aria-label="Gráfica de peso">
    <rect x="${iz}" y="${ar}" width="${W - iz - de}" height="${H - ar - ab}" rx="10" fill="#F7F4FF" stroke="#1E1640" stroke-width="2.5"/>
    ${marcas.map(v => `<line x1="${iz}" x2="${W - de}" y1="${y(v)}" y2="${y(v)}" stroke="#D9D2EE" stroke-width="1.5" stroke-dasharray="4 4"/><text x="${iz - 6}" y="${y(v) + 4}" text-anchor="end" font-size="11" fill="#6A6290" font-weight="800">${fmt(v, 0)}</text>`).join("")}
    <polyline points="${linea}" fill="none" stroke="#1E1640" stroke-width="7" stroke-linejoin="round" stroke-linecap="round"/>
    <polyline points="${linea}" fill="none" stroke="#7B4FE0" stroke-width="4" stroke-linejoin="round" stroke-linecap="round"/>
    ${ys.map((v, k) => `<circle cx="${x(k)}" cy="${y(v)}" r="${pts.length > 30 ? 3 : 5}" fill="${k === ys.length - 1 ? "#7EE04A" : "#fff"}" stroke="#1E1640" stroke-width="2.5"/>`).join("")}
    <text x="${iz}" y="${H - 10}" font-size="11" fill="#6A6290" font-weight="800">${esc(fechaLarga(pts[0].fecha))}</text>
    ${pts.length > 1 ? `<text x="${W - de}" y="${H - 10}" text-anchor="end" font-size="11" fill="#6A6290" font-weight="800">${esc(fechaLarga(pts[pts.length - 1].fecha))}</text>` : ""}
  </svg>`;
}
function historial() {
  const ses = S.sesiones.filter(C.entrenada).sort((a, b) => a.fecha < b.fecha ? 1 : -1);
  if (!ses.length) return `<section class="panel vacio">Aún no hay entrenos guardados.</section>`;
  return `<section class="panel"><h3>★ Días entrenados</h3><div class="lista">${ses.map(s => `
    <button class="item" data-a="verDia" data-f="${s.fecha}"><span class="letra">${LETRAS[C.diaSemana(s.fecha)]}</span>
      <span class="principal"><b>${esc(s.nombreDia || "Entreno")}</b><span>${esc(fechaLarga(s.fecha))} · ${C.seriesHechas(s)} series · ${fmt(C.aUnidad(C.kilos(s), U()), 0)} ${U()}</span></span><span class="flecha">›</span></button>`).join("")}</div></section>`;
}

/* ---------- AJUSTES ---------- */
function vAjustes() {
  const a = aj();
  const m = Math.floor(a.descanso / 60), s = String(a.descanso % 60).padStart(2, "0");
  return cabecera() + `<main>
    <div class="chapa">Ajustes</div>
    <section class="panel">
      <div class="ajuste"><div><b>Descanso entre series</b><div class="sub">Vibra y suena al acabar</div></div>
        <div class="fila"><button class="mini" data-a="descanso" data-d="-15" aria-label="Menos">−</button><span class="valor">${m}:${s}</span><button class="mini" data-a="descanso" data-d="15" aria-label="Más">+</button></div></div>
      <div class="ajuste"><div><b>Sonido al acabar el descanso</b><div class="sub">Pitido con la app abierta</div></div><div class="interruptor"><button class="${a.sonido ? "on" : ""}" data-a="sonido" data-s="1">Sí</button><button class="${a.sonido ? "" : "on"}" data-a="sonido" data-s="0">No</button></div></div>
      <div class="ajuste"><b>Modo</b><div class="interruptor"><button class="${a.tema === "dia" ? "on" : ""}" data-a="tema" data-t="dia">Día</button><button class="${a.tema === "noche" ? "on" : ""}" data-a="tema" data-t="noche">Noche</button></div></div>
      <div class="ajuste"><b>Unidad de peso</b><div class="interruptor"><button class="${a.unidad === "kg" ? "on" : ""}" data-a="unidad" data-u="kg">kg</button><button class="${a.unidad === "lb" ? "on" : ""}" data-a="unidad" data-u="lb">lb</button></div></div>
    </section>
    <section class="panel">
      <h3>★ Tu cuenta</h3>
      <p class="sub" style="margin:6px 0 12px">${esc(S.user.email || "")}</p>
      <button class="boton2" data-a="salir">Cerrar sesión</button>
    </section>
    <p class="sub" style="text-align:center">FORKY ${VERSION}</p>
  </main>`;
}

/* ---------- hojas ---------- */
function pintarHoja() {
  const h = S.hoja; if (!h) return "";
  let dentro = "";
  if (h.tipo === "resumen") dentro = hojaResumen(h.fecha) + `<button class="boton" data-a="cerrarHoja">Cerrar</button>`;
  if (h.tipo === "detalle") dentro = hojaResumen(h.fecha) + `<button class="boton" data-a="cerrarHoja">Cerrar</button>
    <div class="botones" style="justify-content:center"><button class="boton2 peligro" data-a="borrarSesion" data-f="${h.fecha}">${h.confirmar ? "¿Seguro? Toca otra vez para borrar" : "Borrar este entreno"}</button></div>`;
  if (h.tipo === "ejercicios") dentro = hojaEjercicios();
  if (h.tipo === "elegirDia") {
    const p = plan();
    dentro = `<h2>¿Qué entrenas hoy?</h2><div class="lista">${p.dias.map((d, i) => d.ejercicios.length ? `<button class="item" data-a="empezarDia" data-i="${i}"><span class="letra">${LETRAS[i]}</span><span class="principal"><b>${esc(d.nombre)}</b><span>${d.ejercicios.length} ejercicios</span></span><span class="flecha">›</span></button>` : "").join("")}
      <button class="item" data-a="empezarDia" data-i="-1"><span class="letra" style="background:var(--verde);color:var(--tinta)">+</span><span class="principal"><b>Entreno libre</b><span>Empiezas vacío y añades lo que hagas</span></span></button></div>`;
  }
  return `<div class="fondo-hoja" data-a="fondoHoja"><div class="hoja" role="dialog">${dentro}</div></div>`;
}

/* ---------- acciones ---------- */
const acciones = {
  entrar: () => { S.errorEntrada = ""; DB.entrar().catch(e => { S.errorEntrada = mensajeError(e); if (S.errorEntrada && !S.user) pintarEntrada(); }); },
  ir: b => ir(b.dataset.v),
  empezar: () => empezar(),
  elegirDia: () => { S.hoja = { tipo: "elegirDia" }; repintar(); },
  empezarDia: b => { S.hoja = null; empezar(+b.dataset.i); },
  resumen: b => { S.hoja = { tipo: "resumen", fecha: b.dataset.f }; repintar(); },
  cerrarHoja: () => { S.hoja = null; repintar(); },
  fondoHoja: (b, ev) => { if (ev.target === b) { S.hoja = null; repintar(); } },
  salirEntreno: () => { guardarTrabajo(true); S.trabajo = null; S.descanso = null; despierto(false); ir("hoy"); },
  check: b => marcarSerie(+b.dataset.i, +b.dataset.j),
  masSerie: b => { const e = S.trabajo.ejercicios[+b.dataset.i]; e.series.push({ peso: null, reps: null, hecha: false }); guardarTrabajo(true); repintar(); },
  menosSerie: b => { const e = S.trabajo.ejercicios[+b.dataset.i]; if (e.series.length > 1) e.series.pop(); guardarTrabajo(true); repintar(); },
  saltar: b => { const e = S.trabajo.ejercicios[+b.dataset.i]; e.saltado = !e.saltado; guardarTrabajo(true); repintar(); },
  cambiar: b => { S.hoja = { tipo: "ejercicios", titulo: "Cambiar por…", para: "entreno", i: +b.dataset.i, q: "" }; repintar(); },
  anadirEj: () => { S.hoja = { tipo: "ejercicios", titulo: "Añadir ejercicio", para: "entreno", i: null, q: "" }; repintar(); },
  elegirEj: b => ejercicioElegido(b.dataset.id),
  crearEj: () => crearEjercicio(),
  terminar: () => terminar(),
  masDescanso: () => { if (S.descanso) { S.descanso.fin += 15000; S.descanso.total += 15; pintarDescanso(); } },
  finDescanso: () => { S.descanso = null; clearInterval(tDescanso); pintarDescanso(); },
  editarDia: b => { const i = +b.dataset.i; S.borrador = { i, dia: JSON.parse(JSON.stringify(plan().dias[i])) }; ir("dia"); },
  cerrarDia: () => { S.borrador = null; ir("rutina"); },
  serieDia: b => { const x = S.borrador.dia.ejercicios[+b.dataset.k]; x.series = Math.min(10, Math.max(1, x.series + +b.dataset.d)); repintar(); },
  subirDia: b => { const k = +b.dataset.k, l = S.borrador.dia.ejercicios; if (k > 0) [l[k - 1], l[k]] = [l[k], l[k - 1]]; repintar(); },
  quitarDia: b => { S.borrador.dia.ejercicios.splice(+b.dataset.k, 1); repintar(); },
  anadirEjDia: () => { S.hoja = { tipo: "ejercicios", titulo: "Añadir ejercicio", para: "dia", q: "" }; repintar(); },
  vaciarDia: () => { S.borrador.dia.ejercicios = []; S.borrador.dia.nombre = ""; repintar(); },
  guardarDia: () => guardarDia(),
  modo: b => { S.prog.modo = b.dataset.m; repintar(); },
  verDia: b => { S.hoja = { tipo: "detalle", fecha: b.dataset.f }; repintar(); },
  borrarSesion: b => {
    if (!S.hoja.confirmar) { S.hoja.confirmar = true; repintar(); return; }
    const f = b.dataset.f;
    S.sesiones = S.sesiones.filter(s => s.fecha !== f);
    DB.borrarDoc(S.user.uid, "sesiones", f).catch(fallo);
    S.hoja = null; toast("Entreno borrado"); repintar();
  },
  descanso: b => guardarAjustes({ descanso: Math.min(300, Math.max(30, aj().descanso + +b.dataset.d)) }),
  tema: b => { guardarAjustes({ tema: b.dataset.t }); aplicarTema(); },
  unidad: b => guardarAjustes({ unidad: b.dataset.u }),
  sonido: b => { guardarAjustes({ sonido: b.dataset.s === "1" }); if (b.dataset.s === "1") { prepararSonido(); pitido(); } },
  salir: () => DB.salir()
};
document.addEventListener("click", ev => {
  const b = ev.target.closest("[data-a]");
  if (!b || b.disabled) return;
  const f = acciones[b.dataset.a];
  if (f) f(b, ev);
});
$app.addEventListener("change", ev => {
  if (ev.target.matches("[data-sel-ej]")) { S.prog.ej = ev.target.value; repintar(); }
});
$app.addEventListener("input", ev => {
  if (ev.target.matches("[data-nombre]") && S.borrador) S.borrador.dia.nombre = ev.target.value;
});
$app.addEventListener("keydown", ev => {
  // Intro en el peso salta a las repeticiones; en las repeticiones, marca la serie
  const t = ev.target;
  if (ev.key !== "Enter" || !t.dataset.k) return;
  ev.preventDefault();
  if (t.dataset.k === "peso") { const r = $app.querySelector(`input[data-i="${t.dataset.i}"][data-j="${t.dataset.j}"][data-k="reps"]`); if (r) r.focus(); }
  else { t.blur(); marcarSerie(+t.dataset.i, +t.dataset.j); }
});
window.addEventListener("online", () => pintarSiSePuede());
window.addEventListener("offline", () => pintarSiSePuede());

/* ---------- aviso corto ---------- */
let tToast = null;
function toast(texto) {
  let t = document.querySelector(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.appendChild(t); }
  t.textContent = texto;
  clearTimeout(tToast); tToast = setTimeout(() => t.remove(), 3200);
}

/* ---------- versión instalable ---------- */
if ("serviceWorker" in navigator && !LOCAL) navigator.serviceWorker.register("sw.js").catch(() => {});

iniciar();

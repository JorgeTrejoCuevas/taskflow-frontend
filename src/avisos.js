// ============================================================
//  TaskFlow — avisos.js
//  Avisos de tareas por vencer y vencidas.
//  - Calcula cuánto falta para la fecha y hora de cada tarea.
//  - Muestra una notificación del sistema (celular o PC) usando
//    el service worker /sw.js, que es lo que Android Chrome exige.
//  - Recuerda qué avisos ya se mandaron para no repetirlos.
// ============================================================

/** Minutos antes del vencimiento en que la tarea se considera "por vencer". */
export const MINUTOS_AVISO = 60;

/** Solo se notifica una tarea vencida si venció hace menos de estas horas
 *  (las tareas viejas olvidadas no deben llenar el celular de avisos). */
export const HORAS_VENCIDA_RECIENTE = 24;

const CLAVE_AVISADOS = "tf_avisos_enviados";

/** Fecha y hora de vencimiento de la tarea en hora local, o null si no tiene fecha. */
export function vencimientoDe(tarea) {
  if (!tarea?.fecha) return null;
  const hora = (tarea.hora || "23:59").toString().slice(0, 5);
  const d = new Date(`${tarea.fecha}T${hora}:00`);
  return isNaN(d.getTime()) ? null : d;
}

/**
 * Estado del aviso de una tarea:
 *  - "vencida": ya pasó su hora y no está finalizada
 *  - "por-vencer": le faltan MINUTOS_AVISO o menos
 *  - null: no requiere aviso
 */
export function estadoAviso(tarea, ahora = new Date()) {
  if (!tarea || (tarea.estado || "").toLowerCase() === "finalizado") return null;
  const vence = vencimientoDe(tarea);
  if (!vence) return null;
  const minutos = (vence - ahora) / 60000;
  if (minutos < 0) return "vencida";
  if (minutos <= MINUTOS_AVISO) return "por-vencer";
  return null;
}

/** true si la tarea está vencida desde hace menos de HORAS_VENCIDA_RECIENTE. */
export function esVencidaReciente(tarea, ahora = new Date()) {
  if (estadoAviso(tarea, ahora) !== "vencida") return false;
  return (ahora - vencimientoDe(tarea)) / 3600000 < HORAS_VENCIDA_RECIENTE;
}

/** Texto corto: "en 15 min", "en 1 h 5 min", "hace 3 min", "hace 104 días". */
export function textoTiempo(tarea, ahora = new Date()) {
  const vence = vencimientoDe(tarea);
  if (!vence) return "";
  const total = Math.round((vence - ahora) / 60000);
  const abs = Math.abs(total);
  const h = Math.floor(abs / 60);
  const m = abs % 60;
  const dias = Math.floor(h / 24);
  const t =
    dias >= 2
      ? `${dias} días`
      : h > 0
        ? `${h} h${m ? ` ${m} min` : ""}`
        : `${m} min`;
  return total >= 0 ? `en ${t}` : `hace ${t}`;
}

// ── Soporte y permisos ─────────────────────────────────────

export function avisosSoportados() {
  return typeof window !== "undefined" && "Notification" in window && "serviceWorker" in navigator;
}

export function permisoActual() {
  return avisosSoportados() ? Notification.permission : "no-soportado";
}

let registro = null;

/** Registra el service worker que muestra las notificaciones. */
export async function registrarServiceWorker() {
  if (!avisosSoportados()) return null;
  try {
    registro = await navigator.serviceWorker.register("/sw.js");
    return registro;
  } catch {
    return null;
  }
}

/** Pide permiso al usuario. Debe llamarse desde un clic (botón). */
export async function pedirPermiso() {
  if (!avisosSoportados()) return "no-soportado";
  const r = await Notification.requestPermission();
  if (r === "granted") await registrarServiceWorker();
  return r;
}

/** Muestra una notificación del sistema. */
export async function notificar(titulo, cuerpo, etiqueta) {
  if (permisoActual() !== "granted") return false;
  try {
    const reg = registro || (await navigator.serviceWorker.ready);
    await reg.showNotification(titulo, {
      body: cuerpo,
      tag: etiqueta,
      icon: "/taskflow-logo.png",
      badge: "/taskflow-logo.png",
      vibrate: [200, 100, 200],
      data: { url: "/dashboard" },
    });
    return true;
  } catch {
    try {
      new Notification(titulo, { body: cuerpo, tag: etiqueta, icon: "/taskflow-logo.png" });
      return true;
    } catch {
      return false;
    }
  }
}

// ── Avisos ya enviados (para no repetir) ───────────────────

function leerAvisados() {
  try {
    return JSON.parse(localStorage.getItem(CLAVE_AVISADOS) || "{}");
  } catch {
    return {};
  }
}

function guardarAvisados(obj) {
  try {
    localStorage.setItem(CLAVE_AVISADOS, JSON.stringify(obj));
  } catch {
    /* sin almacenamiento: puede repetirse el aviso, no es grave */
  }
}

/**
 * Revisa las tareas y manda una notificación por cada una que acaba de
 * entrar en "por vencer" o "vencida". Cada aviso se manda una sola vez
 * por tarea, fecha y hora (si cambias la hora, vuelve a avisar).
 */
export async function revisarYNotificar(tareas, ahora = new Date()) {
  if (permisoActual() !== "granted") return;
  const avisados = leerAvisados();
  let cambios = false;

  for (const t of tareas) {
    const estado = estadoAviso(t, ahora);
    if (!estado) continue;
    if (estado === "vencida" && !esVencidaReciente(t, ahora)) continue;
    const clave = `${t.id}|${t.fecha}|${(t.hora || "").toString().slice(0, 5)}|${estado}`;
    if (avisados[clave]) continue;

    const enviado =
      estado === "por-vencer"
        ? await notificar("Tarea por vencer", `"${t.titulo}" vence ${textoTiempo(t, ahora)}.`, `tf-${t.id}`)
        : await notificar("Tarea vencida", `"${t.titulo}" venció ${textoTiempo(t, ahora)} y no está finalizada.`, `tf-${t.id}`);

    if (enviado) {
      avisados[clave] = Date.now();
      cambios = true;
    }
  }
  if (cambios) guardarAvisados(avisados);
}

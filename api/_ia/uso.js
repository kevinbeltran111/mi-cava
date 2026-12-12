// =============================================================================
// Etapa 7.4 — B1: lectura del uso de IA para los límites.
// =============================================================================
// Lee con service_role la función public.qt_ai_usage() de la migración B1
// (supabase/migrations/20261201000000_etapa7_4_conversacion.sql; aplicada en
// Mi Cava Dev, todavía no en Producción). Donde la función no existe, la
// lectura falla y el llamador no llama al modelo (evaluarCuota trata uso null
// como no disponible).
//
//   qt_ai_usage(p_user_id, p_day_start, p_month_start) →
//     user_turns_day     turnos del asistente con IA del usuario desde el
//                        inicio del día local
//     user_turns_month   ídem desde el inicio del mes local
//     global_cost_month  suma de cost_usd de todos los usuarios en el mes
// =============================================================================

import { inicioDePeriodos } from "./limites.js";

// admin: cliente supabase-js con service_role.
// → { ok: true, uso: { turnosUsuarioDia, turnosUsuarioMes, costoGlobalMesUsd } }
// | { ok: false }
export async function leerUsoIA(admin, { userId, ahoraMs, zona }) {
  try {
    const { desdeDia, desdeMes } = inicioDePeriodos(ahoraMs, zona);
    const { data, error } = await admin.rpc("qt_ai_usage", {
      p_user_id: userId,
      p_day_start: desdeDia,
      p_month_start: desdeMes,
    });
    if (error) return { ok: false };
    const fila = Array.isArray(data) ? data[0] : data;
    const n = (v) => (v === null || v === undefined ? NaN : Number(v));
    const uso = {
      turnosUsuarioDia: n(fila?.user_turns_day),
      turnosUsuarioMes: n(fila?.user_turns_month),
      costoGlobalMesUsd: n(fila?.global_cost_month),
    };
    if (!Object.values(uso).every((v) => Number.isFinite(v) && v >= 0)) return { ok: false };
    return { ok: true, uso };
  } catch {
    return { ok: false };
  }
}

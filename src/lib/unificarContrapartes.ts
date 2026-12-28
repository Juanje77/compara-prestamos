// Unificar dos contrapartes que son la misma persona escrita distinto.
//
// La comparación automática (identidadContraparte.ts) junta lo que es seguro: mayúsculas, acentos y
// espacios de más. No junta "Costantini SA" con "Costantini S.A." ni con "Costantini Hermanos",
// porque adivinar ahí es arriesgado: dos proveedores con nombres parecidos pueden ser dos. Eso lo
// decide el usuario, y esto es lo que se lo deja hacer.
//
// Nunca unifica sola: planificarUnificacion dice qué cambiaría, sin tocar nada, para mostrárselo y
// que confirme. Recién aplicarUnificacion escribe, y lo único que escribe es el texto de
// `contraparte`: ni un importe, ni una fecha, ni un id.

import type { Factura, RemitoPresupuesto } from './cfo'
import { claveContraparte } from './identidadContraparte'

export interface PlanDeUnificacion {
  /** Con qué nombre quedan todos. */
  destino: string
  /** Los nombres que dejan de existir. */
  absorbidos: string[]
  /** Los comprobantes a los que les va a cambiar el nombre. Es lo que se le muestra al usuario. */
  facturasAfectadas: Factura[]
  remitosAfectados: RemitoPresupuesto[]
}

export function planificarUnificacion(
  destino: string,
  aUnificar: string[],
  facturas: Factura[],
  remitos: RemitoPresupuesto[],
): PlanDeUnificacion {
  const claveDestino = claveContraparte(destino)
  // Si el destino viene en la lista, se ignora: nadie se absorbe a sí mismo.
  const absorbidos = aUnificar.filter((n) => claveContraparte(n) !== claveDestino)
  // Por clave y no por texto exacto: así alcanza a todas las variantes de cada nombre absorbido,
  // que si no quedarían sueltas justo después de unificar.
  const claves = new Set(absorbidos.map((n) => claveContraparte(n)))
  const alcanzado = (contraparte: string) => claves.has(claveContraparte(contraparte))

  return {
    destino,
    absorbidos,
    facturasAfectadas: facturas.filter((f) => alcanzado(f.contraparte)),
    remitosAfectados: remitos.filter((r) => alcanzado(r.contraparte)),
  }
}

/** Aplica el plan. Devuelve las listas completas, con el nombre cambiado solo donde corresponde. */
export function aplicarUnificacion(
  plan: PlanDeUnificacion,
  facturas: Factura[],
  remitos: RemitoPresupuesto[],
): { facturas: Factura[]; remitos: RemitoPresupuesto[] } {
  if (plan.absorbidos.length === 0) return { facturas, remitos }
  const idsFacturas = new Set(plan.facturasAfectadas.map((f) => f.id))
  const idsRemitos = new Set(plan.remitosAfectados.map((r) => r.id))
  return {
    facturas: facturas.map((f) => (idsFacturas.has(f.id) ? { ...f, contraparte: plan.destino } : f)),
    remitos: remitos.map((r) => (idsRemitos.has(r.id) ? { ...r, contraparte: plan.destino } : r)),
  }
}

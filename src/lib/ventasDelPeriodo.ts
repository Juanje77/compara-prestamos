// Qué vendió y qué compró el negocio en un período. Una sola definición, para todas las pantallas.
//
// Había cuatro copias del mismo bucle y no decían lo mismo: el Dashboard salteaba los
// comprobantes internos y Márgenes, Presupuesto vs. Real y el Estado de resultados los contaban.
// Para un diciembre con cinco ventas cargadas desde Ingresos y gastos, eso daba $944.300 en una
// pantalla y $1.518.000 en la otra, por el mismo mes. Ninguna de las dos estaba "mal": estaban
// respondiendo preguntas distintas sin decirlo.
//
// Acá se responden las dos, separadas y a la vista:
//   facturado   — lo que tiene respaldo fiscal, lo que existe para ARCA
//   sinFactura  — ventas reales sin comprobante fiscal (internas)
//   total       — lo que el negocio vendió de verdad
//
// Lo fiscal NO cambia por esto. IVA, Ingresos Brutos, Monotributo y el Excel para el contador
// siguen usando únicamente `facturado`, que es exactamente lo que miraban antes.

import { montoConSigno, type Factura } from './cfo'

export interface TotalDelPeriodo {
  /** Comprobantes fiscales: la base de IVA, Ingresos Brutos y Monotributo. */
  facturado: number
  /** Comprobantes internos: plata que se movió de verdad, sin respaldo fiscal. */
  sinFactura: number
  /** facturado + sinFactura. Lo que el negocio movió, mire o no ARCA. */
  total: number
}

const VACIO: TotalDelPeriodo = { facturado: 0, sinFactura: 0, total: 0 }

/**
 * `medir` es cómo se valora cada comprobante, y por eso es un parámetro y no una decisión de acá:
 * el Dashboard, Presupuesto vs. Real y Márgenes miran el monto completo, y el Estado de resultados
 * mira el neto sin IVA, porque un estado de resultados no incluye el impuesto. Son dos medidas
 * legítimamente distintas. Lo que no puede diferir —y es lo que esta función fija de una vez— es
 * QUÉ comprobantes entran y cómo se separan.
 */
function totalDelPeriodo(
  facturas: Factura[],
  tipo: 'emitida' | 'recibida',
  enElPeriodo: (f: Factura) => boolean,
  medir: (f: Factura) => number,
): TotalDelPeriodo {
  const r = { ...VACIO }
  for (const f of facturas) {
    if (f.tipo !== tipo || !enElPeriodo(f)) continue
    const monto = medir(f)
    if (f.esInterna) r.sinFactura += monto
    else r.facturado += monto
  }
  r.total = r.facturado + r.sinFactura
  return r
}

export function ventasDelPeriodo(
  facturas: Factura[],
  enElPeriodo: (f: Factura) => boolean,
  medir: (f: Factura) => number = montoConSigno,
): TotalDelPeriodo {
  return totalDelPeriodo(facturas, 'emitida', enElPeriodo, medir)
}

export function comprasDelPeriodo(
  facturas: Factura[],
  enElPeriodo: (f: Factura) => boolean,
  medir: (f: Factura) => number = montoConSigno,
): TotalDelPeriodo {
  return totalDelPeriodo(facturas, 'recibida', enElPeriodo, medir)
}

/** Los comprobantes de un mes (YYYY-MM). */
export function enElMes(mes: string) {
  return (f: Factura) => f.fecha.slice(0, 7) === mes
}

/** Los comprobantes de un año. */
export function enElAnio(anio: number) {
  return (f: Factura) => f.fecha.slice(0, 4) === String(anio)
}

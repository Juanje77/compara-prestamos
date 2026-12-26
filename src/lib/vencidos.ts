// Lo vencido de verdad: lo que falta cobrar o pagar y cuya fecha ya pasó.
//
// Por qué existe este archivo: la pantalla de Cobranzas y pagos venía calculando el vencido con
// un reduce propio que miraba la fecha pero NO el estado. Como cada carga de Ingresos y gastos se
// guarda como un comprobante ya cumplido (ver facturaDesdeMovimientoDiario), el renglón terminaba
// sumando meses de movimientos ya cobrados: $67.073.963 en 115 movimientos mientras el Dashboard,
// dos clics más allá, decía "Nada vencido".
//
// El criterio es el mismo que usa resumenCuentasPendientes para el Dashboard —impago, con fecha
// estrictamente anterior a hoy, por su saldo pendiente— pero aplicado sobre Movimiento, que es lo
// que esta pantalla maneja y que además de comprobantes incluye cheques, sueldos y lo cargado a
// mano. El saldo pendiente ya viene resuelto: facturaAMovimiento entrega el saldo y no el monto
// cuando hay pagos parciales imputados.

import type { Movimiento } from './movimientosSemana'

const MS_POR_DIA = 86_400_000

export interface ItemVencido {
  movimiento: Movimiento
  /** Días completos desde que venció. 1 = venció ayer. Nunca 0: lo de hoy no está vencido. */
  diasDeAtraso: number
}

export interface LadoVencido {
  /** Del más atrasado al menos atrasado: el que más tiempo lleva es el que peor está. */
  items: ItemVencido[]
  total: number
  cantidad: number
}

export interface ResumenVencidos {
  /** Lo que me deben. */
  aCobrar: LadoVencido
  /** Lo que debo. */
  aPagar: LadoVencido
  /** A cobrar menos a pagar. Se informa, pero nunca solo: un neto en cero puede ser "no hay nada"
   * o "me deben diez millones y debo diez millones", que no es lo mismo ni parecido. */
  neto: number
  hayVencido: boolean
}

function aMedianoche(fechaISO: string): number {
  return new Date(`${fechaISO}T00:00:00`).getTime()
}

function ladoVacio(): LadoVencido {
  return { items: [], total: 0, cantidad: 0 }
}

export function resumirVencidos(movimientos: Movimiento[], hoyISO: string): ResumenVencidos {
  const hoy = aMedianoche(hoyISO)
  const aCobrar = ladoVacio()
  const aPagar = ladoVacio()

  for (const m of movimientos) {
    // Lo cumplido ya entró o salió: su plata está en el saldo de las cuentas, no es una deuda.
    if (m.cumplido) continue
    const vence = aMedianoche(m.fecha)
    // Estrictamente anterior: lo que vence hoy todavía tiene el día entero para cumplirse.
    if (!(vence < hoy)) continue

    const lado = m.tipo === 'cobro' ? aCobrar : aPagar
    lado.items.push({ movimiento: m, diasDeAtraso: Math.round((hoy - vence) / MS_POR_DIA) })
    lado.total += m.monto
    lado.cantidad += 1
  }

  for (const lado of [aCobrar, aPagar]) lado.items.sort((a, b) => b.diasDeAtraso - a.diasDeAtraso)

  return {
    aCobrar,
    aPagar,
    neto: aCobrar.total - aPagar.total,
    hayVencido: aCobrar.cantidad > 0 || aPagar.cantidad > 0,
  }
}

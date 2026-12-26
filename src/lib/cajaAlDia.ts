// La caja que de verdad hay hoy, separada de la que todavía no llegó.
//
// Por qué hace falta: cuando se marca una factura como cobrada y se elige la cuenta, el movimiento
// de Tesorería se fecha con la FECHA ESTIMADA DE COBRO de la factura, que puede ser futura
// (EmpresasPage.tsx), y aplicarMovimientoTesoreria la suma al saldo en el acto, sin mirar la
// fecha. El saldo guardado es entonces un acumulado que incluye plata que no llegó: la pantalla
// mostraba $18.423.161 de "Caja y bancos hoy" cuando lo disponible eran $18.134.861.
//
// No hace falta migrar nada ni cambiar cómo se guarda el saldo. El saldo es siempre el inicial más
// TODOS los movimientos de la lista (cada aplicarMovimientoTesoreria va con un alta en
// movimientosTesoreria, y al borrar se revierte el saldo y se saca el movimiento), así que la
// caja de hoy sale de restarle los movimientos fechados más adelante. Es un cálculo, no un dato
// nuevo, y por eso no puede desincronizarse de lo guardado.
//
// Trabaja sobre las cuentas SIN convertir, a propósito: el monto de un movimiento está en la
// moneda de su cuenta, así que restarle dólares a un total ya pasado a pesos contaría un dólar
// como un peso. Los montos programados se devuelven como saldos por cuenta para poder pasarlos por
// el mismo cuentasEnPesos que el resto.

import { deltaDeMovimientoTesoreria, type CuentaBancaria, type MovimientoTesoreria } from './cfo'

export interface CajaAlDia {
  /** Las cuentas con su saldo al día: sin la plata fechada más adelante. */
  cuentas: CuentaBancaria[]
  /** Los cobros ya registrados con fecha posterior a hoy, por cuenta y en su moneda. */
  cobrosProgramados: CuentaBancaria[]
  /** Los pagos ya registrados con fecha posterior a hoy, por cuenta y en su moneda. */
  pagosProgramados: CuentaBancaria[]
  /** La primera fecha en la que entra algo, para poder decir "entra el 31/12" y no solo cuánto. */
  primerCobro?: string
  /** Lo mismo del otro lado. */
  primerPago?: string
}

function aMedianoche(fechaISO: string): number {
  return new Date(`${fechaISO}T00:00:00`).getTime()
}

export function calcularCajaAlDia(
  cuentas: CuentaBancaria[],
  movimientosTesoreria: MovimientoTesoreria[],
  hoyISO: string,
): CajaAlDia {
  const hoy = aMedianoche(hoyISO)
  const conocidas = new Map(cuentas.map((c) => [c.id, c]))
  const porCuenta = new Map<string, { cobros: number; pagos: number }>()
  let primerCobro: string | undefined
  let primerPago: string | undefined

  for (const m of movimientosTesoreria) {
    // Una transferencia cambia la plata de lugar: sus dos patas se anulan en el total, así que no
    // hay nada que descontar. Contarlas mostraría un "cobro programado" que no entra de ningún
    // lado.
    if (m.origen === 'transferencia') continue
    // Una cuenta borrada ya no aporta su saldo al total: descontarle algo lo dejaría de menos.
    if (!conocidas.has(m.cuentaId)) continue
    // Lo de hoy ya está disponible: solo lo estrictamente posterior está por llegar.
    if (aMedianoche(m.fecha) <= hoy) continue

    const delta = deltaDeMovimientoTesoreria(m)
    if (delta === 0) continue
    const acumulado = porCuenta.get(m.cuentaId) ?? { cobros: 0, pagos: 0 }
    if (delta > 0) {
      acumulado.cobros += delta
      if (!primerCobro || m.fecha < primerCobro) primerCobro = m.fecha
    } else {
      acumulado.pagos += -delta
      if (!primerPago || m.fecha < primerPago) primerPago = m.fecha
    }
    porCuenta.set(m.cuentaId, acumulado)
  }

  if (porCuenta.size === 0) return { cuentas, cobrosProgramados: [], pagosProgramados: [] }


  const cobrosProgramados: CuentaBancaria[] = []
  const pagosProgramados: CuentaBancaria[] = []
  for (const [id, { cobros, pagos }] of porCuenta) {
    const cuenta = conocidas.get(id)
    if (!cuenta) continue
    if (cobros !== 0) cobrosProgramados.push({ ...cuenta, saldo: cobros })
    if (pagos !== 0) pagosProgramados.push({ ...cuenta, saldo: pagos })
  }

  return {
    cuentas: cuentas.map((c) => {
      const a = porCuenta.get(c.id)
      // Un cobro futuro está sumado al saldo y todavía no llegó, así que se resta. Un pago futuro
      // está restado y todavía no salió, así que se devuelve.
      return a ? { ...c, saldo: c.saldo - a.cobros + a.pagos } : c
    }),
    cobrosProgramados,
    pagosProgramados,
    ...(primerCobro ? { primerCobro } : {}),
    ...(primerPago ? { primerPago } : {}),
  }
}

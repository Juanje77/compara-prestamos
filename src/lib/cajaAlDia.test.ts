import { describe, expect, it } from 'vitest'
import { calcularCajaAlDia } from './cajaAlDia'
import { calcularSaldoTotalBancos, type CuentaBancaria, type MovimientoTesoreria } from './cfo'
import { cuentasEnPesos } from './convertirMonedas'

const HOY = '2026-12-26'

function cuenta(id: string, saldo: number, moneda?: 'USD'): CuentaBancaria {
  return { id, nombre: id, saldo, ...(moneda ? { moneda } : {}) }
}

function movimiento(
  cuentaId: string,
  tipo: 'ingreso' | 'egreso',
  monto: number,
  fecha: string,
  origen: MovimientoTesoreria['origen'] = 'factura',
): MovimientoTesoreria {
  return { id: `${cuentaId}-${fecha}-${monto}`, cuentaId, tipo, monto, fecha, origen }
}

describe('calcularCajaAlDia', () => {
  // El caso del punto 1.1: una factura marcada como cobrada se registra en Tesorería con la FECHA
  // ESTIMADA DE COBRO (EmpresasPage.tsx:1083), que puede ser futura, y aplicarMovimientoTesoreria
  // la suma al saldo en el acto. El resultado es un saldo que contiene plata que todavía no llegó:
  // la app mostraba $18.423.161 de "Caja y bancos hoy" cuando lo que había era $18.134.861.
  const CUENTAS = [cuenta('banco', 18_423_161)]
  const COBRO_DEL_31 = [movimiento('banco', 'ingreso', 288_300, '2026-12-31')]

  it('descuenta del saldo la plata fechada más adelante', () => {
    const r = calcularCajaAlDia(CUENTAS, COBRO_DEL_31, HOY)
    expect(calcularSaldoTotalBancos(r.cuentas)).toBe(18_134_861)
  })

  it('la informa aparte, para poder mostrarla como cobro programado', () => {
    const r = calcularCajaAlDia(CUENTAS, COBRO_DEL_31, HOY)
    expect(calcularSaldoTotalBancos(r.cobrosProgramados)).toBe(288_300)
  })

  it('lo de hoy ya está disponible', () => {
    const r = calcularCajaAlDia(CUENTAS, [movimiento('banco', 'ingreso', 288_300, HOY)], HOY)
    expect(calcularSaldoTotalBancos(r.cuentas)).toBe(18_423_161)
    expect(r.cobrosProgramados).toHaveLength(0)
  })

  it('lo de antes de hoy también', () => {
    const r = calcularCajaAlDia(CUENTAS, [movimiento('banco', 'ingreso', 9_000, '2026-01-02')], HOY)
    expect(calcularSaldoTotalBancos(r.cuentas)).toBe(18_423_161)
  })

  it('un pago fechado adelante todavía no salió: suma al saldo de hoy', () => {
    const r = calcularCajaAlDia(CUENTAS, [movimiento('banco', 'egreso', 500_000, '2026-12-31')], HOY)
    expect(calcularSaldoTotalBancos(r.cuentas)).toBe(18_923_161)
    expect(calcularSaldoTotalBancos(r.pagosProgramados)).toBe(500_000)
  })

  it('una transferencia futura no es plata que entra ni que sale: no toca nada', () => {
    // Las dos patas se anulan en el total. Contarlas mostraría un "cobro programado" fantasma.
    const r = calcularCajaAlDia(
      [cuenta('a', 1_000_000), cuenta('b', 500_000)],
      [
        movimiento('a', 'egreso', 200_000, '2026-12-31', 'transferencia'),
        movimiento('b', 'ingreso', 200_000, '2026-12-31', 'transferencia'),
      ],
      HOY,
    )
    expect(calcularSaldoTotalBancos(r.cuentas)).toBe(1_500_000)
    expect(r.cobrosProgramados).toHaveLength(0)
    expect(r.pagosProgramados).toHaveLength(0)
  })

  it('un movimiento de una cuenta que ya no existe se ignora', () => {
    // Su plata nunca estuvo en el total, así que restarla lo dejaría de menos.
    const r = calcularCajaAlDia(CUENTAS, [movimiento('borrada', 'ingreso', 700_000, '2026-12-31')], HOY)
    expect(calcularSaldoTotalBancos(r.cuentas)).toBe(18_423_161)
  })

  it('una cuenta en dólares se descuenta en dólares, y recién después se convierte', () => {
    // El monto del movimiento está en la moneda de SU cuenta: restarle dólares a un total en pesos
    // contaría un dólar como un peso. Por eso esto trabaja sobre las cuentas sin convertir.
    const r = calcularCajaAlDia(
      [cuenta('usd', 10_000, 'USD')],
      [movimiento('usd', 'ingreso', 1_000, '2026-12-31')],
      HOY,
    )
    const cotizacion = { casa: 'oficial' as const, compra: 1_000, venta: 1_000, actualizado: HOY }
    expect(calcularSaldoTotalBancos(cuentasEnPesos(r.cuentas, cotizacion))).toBe(9_000_000)
    expect(calcularSaldoTotalBancos(cuentasEnPesos(r.cobrosProgramados, cotizacion))).toBe(1_000_000)
  })
})

describe('la fecha en que entra', () => {
  it('informa la más cercana de cada lado', () => {
    const r = calcularCajaAlDia(
      [cuenta('banco', 1_000_000)],
      [
        movimiento('banco', 'ingreso', 100, '2027-02-10'),
        movimiento('banco', 'ingreso', 200, '2026-12-31'),
        movimiento('banco', 'egreso', 300, '2027-01-15'),
      ],
      HOY,
    )
    expect(r.primerCobro).toBe('2026-12-31')
    expect(r.primerPago).toBe('2027-01-15')
  })

  it('sin nada programado no hay fecha que informar', () => {
    const r = calcularCajaAlDia([cuenta('banco', 1_000_000)], [], HOY)
    expect(r.primerCobro).toBeUndefined()
    expect(r.primerPago).toBeUndefined()
  })
})

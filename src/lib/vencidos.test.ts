import { describe, expect, it } from 'vitest'
import { resumirVencidos } from './vencidos'
import type { Movimiento } from './movimientosSemana'
import { facturaAMovimiento } from './movimientosDelNegocio'
import { resumenCuentasPendientes, type Factura, type Pago } from './cfo'

const HOY = '2026-12-26'

function mov(tipo: 'cobro' | 'pago', monto: number, fecha: string, cumplido = false): Movimiento {
  return { id: `${tipo}-${fecha}-${monto}`, tipo, concepto: 'x', monto, fecha, cumplido }
}

describe('resumirVencidos', () => {
  // El caso tal cual se vio en la app el 26/12: 109 cobros y 7 pagos YA CUMPLIDOS con fecha
  // anterior, y nada realmente impago. La pantalla mostraba $67.073.963 en 115 movimientos
  // mientras el Dashboard decía "Nada vencido".
  it('no cuenta lo que ya se cobró ni lo que ya se pagó', () => {
    const r = resumirVencidos(
      [mov('cobro', 70_833_711, '2026-12-01', true), mov('pago', 3_471_448, '2026-12-05', true)],
      HOY,
    )
    expect(r.aCobrar.total).toBe(0)
    expect(r.aPagar.total).toBe(0)
    expect(r.neto).toBe(0)
    expect(r.hayVencido).toBe(false)
  })

  it('separa lo que me deben de lo que debo, y no solo el neto', () => {
    const r = resumirVencidos(
      [mov('cobro', 1_000_000, '2026-12-10'), mov('pago', 1_000_000, '2026-12-10')],
      HOY,
    )
    // El neto da cero, pero la situación es "me deben un palo y debo un palo", que no es lo mismo
    // que "no pasa nada".
    expect(r.neto).toBe(0)
    expect(r.aCobrar.total).toBe(1_000_000)
    expect(r.aPagar.total).toBe(1_000_000)
    expect(r.hayVencido).toBe(true)
  })

  it('dice los días de atraso de cada ítem', () => {
    const r = resumirVencidos([mov('cobro', 100, '2026-12-25'), mov('cobro', 200, '2026-11-26')], HOY)
    expect(r.aCobrar.items.map((i) => i.diasDeAtraso)).toEqual([30, 1])
  })

  it('ordena por atraso: el que más tiempo lleva, primero', () => {
    const r = resumirVencidos([mov('cobro', 100, '2026-12-25'), mov('cobro', 200, '2026-11-26')], HOY)
    expect(r.aCobrar.items.map((i) => i.movimiento.monto)).toEqual([200, 100])
  })

  it('lo que vence hoy todavía no está vencido', () => {
    const r = resumirVencidos([mov('cobro', 500_000, HOY)], HOY)
    expect(r.hayVencido).toBe(false)
    expect(r.aCobrar.total).toBe(0)
  })

  it('lo que vence más adelante tampoco', () => {
    expect(resumirVencidos([mov('cobro', 288_300, '2026-12-31')], HOY).hayVencido).toBe(false)
  })

  it('sin nada vencido lo dice, en vez de mostrar un cero suelto', () => {
    expect(resumirVencidos([], HOY).hayVencido).toBe(false)
    expect(resumirVencidos([mov('cobro', 9_000, '2026-12-01', true)], HOY).hayVencido).toBe(false)
  })
})

// El requisito que más importa del punto 1.2: que la pantalla deje de contradecir al Dashboard.
// Los dos tienen que responder lo mismo sobre los mismos comprobantes, aunque cada uno llegue por
// su camino (el Dashboard lee facturas; esta pantalla, movimientos que además traen cheques).
describe('coincide con el Dashboard', () => {
  function factura(tipo: 'emitida' | 'recibida', monto: number, fecha: string, cumplido = false): Factura {
    return { id: `f-${tipo}-${fecha}-${monto}`, tipo, tipoComprobante: 'factura', contraparte: 'X', monto, fecha, cumplido }
  }

  const facturas: Factura[] = [
    factura('emitida', 656_000, '2026-12-10'),
    factura('emitida', 70_833_711, '2026-12-01', true),
    factura('recibida', 3_471_448, '2026-12-05', true),
    factura('recibida', 992_000, '2026-12-02'),
    factura('emitida', 288_300, '2026-12-31'),
  ]

  it('da el mismo vencido que resumenCuentasPendientes', () => {
    const delDashboard = resumenCuentasPendientes(facturas, [], HOY)
    const deLaPantalla = resumirVencidos(facturas.map((f) => facturaAMovimiento(f, [])), HOY)

    expect(deLaPantalla.aCobrar.total).toBe(delDashboard.cobrar.vencido)
    expect(deLaPantalla.aPagar.total).toBe(delDashboard.pagar.vencido)
    expect(deLaPantalla.aCobrar.cantidad).toBe(delDashboard.cobrar.cantidadVencida)
    expect(deLaPantalla.aPagar.cantidad).toBe(delDashboard.pagar.cantidadVencida)
  })

  it('cuenta el saldo pendiente y no el monto completo cuando hay un pago parcial', () => {
    const f = factura('emitida', 1_000_000, '2026-12-10')
    const pagos: Pago[] = [{ id: 'p1', facturaId: f.id, monto: 600_000, fecha: '2026-12-15' }]
    expect(resumirVencidos([facturaAMovimiento(f, pagos)], HOY).aCobrar.total).toBe(400_000)
  })
})

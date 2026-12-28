import { describe, expect, it } from 'vitest'
import { aplicarUnificacion, planificarUnificacion } from './unificarContrapartes'
import type { Factura, RemitoPresupuesto } from './cfo'

function factura(contraparte: string, i: number): Factura {
  return { id: `f${i}`, tipo: 'emitida', tipoComprobante: 'factura', contraparte, monto: 1000, fecha: '2026-12-01' }
}

const FACTURAS = [
  factura('Costantini SA', 1),
  factura('Costantini S.A.', 2),
  factura('costantini s.a.', 3),
  factura('Barbería', 4),
]

describe('planificarUnificacion', () => {
  it('dice exactamente qué comprobantes cambian', () => {
    const plan = planificarUnificacion('Costantini SA', ['Costantini S.A.'], FACTURAS, [])
    expect(plan.facturasAfectadas.map((f) => f.id)).toEqual(['f2', 'f3'])
  })

  it('no toca a los que no entran en la unificación', () => {
    const plan = planificarUnificacion('Costantini SA', ['Costantini S.A.'], FACTURAS, [])
    expect(plan.facturasAfectadas.map((f) => f.id)).not.toContain('f4')
    expect(plan.facturasAfectadas.map((f) => f.id)).not.toContain('f1')
  })

  it('alcanza a las variantes del nombre absorbido, no solo a su forma exacta', () => {
    // "costantini s.a." es la misma clave que "Costantini S.A.": si no entrara, quedaría suelta
    // justo después de unificar.
    const plan = planificarUnificacion('Costantini SA', ['Costantini S.A.'], FACTURAS, [])
    expect(plan.facturasAfectadas).toHaveLength(2)
  })

  it('el destino no se absorbe a sí mismo', () => {
    const plan = planificarUnificacion('Costantini SA', ['Costantini SA', 'Costantini S.A.'], FACTURAS, [])
    expect(plan.absorbidos).toEqual(['Costantini S.A.'])
    expect(plan.facturasAfectadas.map((f) => f.id)).toEqual(['f2', 'f3'])
  })

  it('también alcanza a los remitos', () => {
    const remitos = [
      { id: 'r1', tipo: 'emitida', contraparte: 'Costantini S.A.', monto: 500, fecha: '2026-12-01', estado: 'pendiente' },
      { id: 'r2', tipo: 'emitida', contraparte: 'Otro', monto: 500, fecha: '2026-12-01', estado: 'pendiente' },
    ] as unknown as RemitoPresupuesto[]
    const plan = planificarUnificacion('Costantini SA', ['Costantini S.A.'], FACTURAS, remitos)
    expect(plan.remitosAfectados.map((r) => r.id)).toEqual(['r1'])
  })

  it('sin nada que unificar, el plan queda vacío', () => {
    const plan = planificarUnificacion('Costantini SA', [], FACTURAS, [])
    expect(plan.absorbidos).toHaveLength(0)
    expect(plan.facturasAfectadas).toHaveLength(0)
  })
})

describe('aplicarUnificacion', () => {
  it('deja a todos con el nombre elegido', () => {
    const plan = planificarUnificacion('Costantini SA', ['Costantini S.A.'], FACTURAS, [])
    const { facturas } = aplicarUnificacion(plan, FACTURAS, [])
    expect(facturas.filter((f) => f.contraparte === 'Costantini SA')).toHaveLength(3)
  })

  it('lo único que cambia es el nombre: ni un importe, ni una fecha, ni un id', () => {
    const plan = planificarUnificacion('Costantini SA', ['Costantini S.A.'], FACTURAS, [])
    const { facturas } = aplicarUnificacion(plan, FACTURAS, [])
    expect(facturas).toHaveLength(FACTURAS.length)
    for (const [i, f] of facturas.entries()) {
      expect(f.id).toBe(FACTURAS[i].id)
      expect(f.monto).toBe(FACTURAS[i].monto)
      expect(f.fecha).toBe(FACTURAS[i].fecha)
    }
  })

  it('no toca al que quedó afuera', () => {
    const plan = planificarUnificacion('Costantini SA', ['Costantini S.A.'], FACTURAS, [])
    const { facturas } = aplicarUnificacion(plan, FACTURAS, [])
    expect(facturas.find((f) => f.id === 'f4')?.contraparte).toBe('Barbería')
  })

  it('un plan vacío devuelve exactamente lo mismo', () => {
    const plan = planificarUnificacion('Costantini SA', [], FACTURAS, [])
    const { facturas } = aplicarUnificacion(plan, FACTURAS, [])
    expect(facturas).toEqual(FACTURAS)
  })
})

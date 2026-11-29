import { describe, expect, it } from 'vitest'
import { calcularPlazoDeCobro, diasEntre, medirTrabajos } from './plazoDeCobro'
import type { Factura, Pago, RemitoPresupuesto, Sector } from './cfo'

const HOY = '2026-11-30'

function f(p: Partial<Factura> & { id: string }): Factura {
  return {
    tipo: 'emitida', tipoComprobante: 'factura', contraparte: 'Agro Sur',
    monto: 100_000, fecha: '2026-10-01', ...p,
  } as Factura
}
const pago = (facturaId: string, fecha: string, monto = 100_000): Pago => ({ id: `p-${facturaId}-${fecha}`, facturaId, monto, fecha })
const remito = (p: Partial<RemitoPresupuesto> & { id: string }): RemitoPresupuesto =>
  ({ tipo: 'emitida', tipoDocumento: 'remito', contraparte: 'Agro Sur', monto: 100_000, fecha: '2026-09-20', estado: 'facturado', ...p }) as RemitoPresupuesto

describe('diasEntre', () => {
  it('cuenta los días del calendario', () => {
    expect(diasEntre('2026-10-01', '2026-10-31')).toBe(30)
  })
})

describe('medirTrabajos', () => {
  it('mide desde la factura hasta el último pago', () => {
    const { trabajos } = medirTrabajos([f({ id: 'a' })], [pago('a', '2026-10-31')], [], HOY)
    expect(trabajos[0]).toMatchObject({ dias: 30, cobrado: true, fechaCobro: '2026-10-31' })
  })

  it('con remito vinculado, el trabajo terminó al entregar, no al facturar', () => {
    // La demora en facturar es parte del plazo: esconderla sería justamente perder el dato.
    const { trabajos } = medirTrabajos(
      [f({ id: 'a', fecha: '2026-10-01' })],
      [pago('a', '2026-10-31')],
      [remito({ id: 'r', facturaId: 'a', fecha: '2026-09-20' })],
      HOY,
    )
    expect(trabajos[0].fechaFin).toBe('2026-09-20')
    expect(trabajos[0].dias).toBe(41)
  })

  it('con varios remitos manda el último: el trabajo terminó con la última entrega', () => {
    const { trabajos } = medirTrabajos(
      [f({ id: 'a' })],
      [pago('a', '2026-10-31')],
      [remito({ id: 'r1', facturaId: 'a', fecha: '2026-09-01' }), remito({ id: 'r2', facturaId: 'a', fecha: '2026-09-25' })],
      HOY,
    )
    expect(trabajos[0].fechaFin).toBe('2026-09-25')
  })

  it('un presupuesto no es una entrega', () => {
    const { trabajos } = medirTrabajos(
      [f({ id: 'a', fecha: '2026-10-01' })],
      [pago('a', '2026-10-31')],
      [remito({ id: 'r', facturaId: 'a', fecha: '2026-08-01', tipoDocumento: 'presupuesto' })],
      HOY,
    )
    expect(trabajos[0].fechaFin).toBe('2026-10-01')
  })

  it('con cobros parciales, el plazo se cierra con el último peso', () => {
    const { trabajos } = medirTrabajos(
      [f({ id: 'a', monto: 100_000 })],
      [pago('a', '2026-10-05', 30_000), pago('a', '2026-11-04', 70_000)],
      [], HOY,
    )
    expect(trabajos[0].dias).toBe(34)
  })

  it('lo todavía no cobrado se mide hasta hoy y queda marcado en curso', () => {
    const { trabajos } = medirTrabajos([f({ id: 'a', fecha: '2026-11-10' })], [], [], HOY)
    expect(trabajos[0]).toMatchObject({ cobrado: false, dias: 20 })
    expect(trabajos[0].fechaCobro).toBeUndefined()
  })

  it('una factura cobrada sin pagos registrados no se puede medir, y se cuenta aparte', () => {
    // Pasa cuando se tilda "cobrada" sin pasar por Cuentas corrientes: se sabe que entró, no cuándo.
    const r = medirTrabajos([f({ id: 'a', cumplido: true })], [], [], HOY)
    expect(r.trabajos).toHaveLength(0)
    expect(r.sinFechaDeCobro).toBe(1)
  })

  it('cobrar por adelantado da cero días, no negativo', () => {
    const { trabajos } = medirTrabajos(
      [f({ id: 'a', fecha: '2026-10-10' })],
      [pago('a', '2026-10-01')],
      [], HOY,
    )
    expect(trabajos[0].dias).toBe(0)
  })

  it('ignora compras y notas: no son trabajos entregados', () => {
    const facturas = [
      f({ id: 'compra', tipo: 'recibida' }),
      f({ id: 'nota', tipoComprobante: 'nota_credito' }),
    ]
    expect(medirTrabajos(facturas, [], [], HOY).trabajos).toHaveLength(0)
  })
})

describe('calcularPlazoDeCobro', () => {
  const sectores: Sector[] = [{ id: 'metal', nombre: 'Metalúrgica' }, { id: 'obra', nombre: 'Obra civil' }]

  it('promedia los días por sector y ordena de peor a mejor', () => {
    const facturas = [
      f({ id: 'm1', sectorId: 'metal', fecha: '2026-10-01' }),
      f({ id: 'm2', sectorId: 'metal', fecha: '2026-10-01' }),
      f({ id: 'o1', sectorId: 'obra', fecha: '2026-09-01' }),
    ]
    const pagos = [pago('m1', '2026-10-21'), pago('m2', '2026-11-10'), pago('o1', '2026-11-07')]
    const r = calcularPlazoDeCobro(facturas, pagos, sectores, [], HOY)
    // Metalúrgica: 20 y 40 → 30. Obra civil: 67. Primero el que más tarda.
    expect(r.porSector.map((s) => [s.etiqueta, s.diasPromedio])).toEqual([
      ['Obra civil', 67],
      ['Metalúrgica', 30],
    ])
  })

  it('separa lo cobrado de lo que sigue en curso, con el más viejo a la vista', () => {
    const facturas = [
      f({ id: 'a', contraparte: 'Agro Sur', fecha: '2026-10-01' }),
      f({ id: 'b', contraparte: 'Agro Sur', fecha: '2026-09-01' }),
    ]
    const r = calcularPlazoDeCobro(facturas, [pago('a', '2026-10-21')], [], [], HOY)
    const agro = r.porCliente[0]
    expect(agro).toMatchObject({ cantidadCobrados: 1, diasPromedio: 20, cantidadEnCurso: 1, diasDelMasViejo: 90 })
  })

  it('los trabajos sin sector se muestran juntos, no se esconden', () => {
    // Esconderlos haría que los promedios por sector no expliquen el total.
    const r = calcularPlazoDeCobro([f({ id: 'a' })], [pago('a', '2026-10-21')], sectores, [], HOY)
    expect(r.porSector.map((s) => s.etiqueta)).toEqual(['Sin sector'])
  })

  it('un sector borrado se nombra como tal en vez de desaparecer', () => {
    const r = calcularPlazoDeCobro([f({ id: 'a', sectorId: 'viejo' })], [pago('a', '2026-10-21')], sectores, [], HOY)
    expect(r.porSector[0].etiqueta).toBe('Sector borrado')
  })

  it('sin nada cobrado todavía, el promedio es null y no cero', () => {
    // Cero diría "cobro el mismo día", que es lo contrario de "todavía no cobré nada".
    const r = calcularPlazoDeCobro([f({ id: 'a' })], [], [], [], HOY)
    expect(r.porCliente[0].diasPromedio).toBe(null)
    expect(r.general?.diasPromedio).toBe(null)
  })

  it('sin facturas no hay general', () => {
    expect(calcularPlazoDeCobro([], [], [], [], HOY).general).toBe(null)
  })
})

describe('objetivos de plazo por sector', () => {
  const sectores: Sector[] = [{ id: 'metal', nombre: 'Metalúrgica' }, { id: 'obra', nombre: 'Obra civil' }]
  const conPlazo = (id: string, sectorId: string, dias: number) => ({
    factura: f({ id, sectorId, fecha: '2026-10-01' }),
    pago: pago(id, new Date(Date.UTC(2026, 9, 1 + dias)).toISOString().slice(0, 10)),
  })

  it('marca cumple cuando está dentro de la meta', () => {
    const { factura, pago: p } = conPlazo('a', 'metal', 25)
    const r = calcularPlazoDeCobro([factura], [p], sectores, [], HOY, { metal: 30 })
    expect(r.porSector[0]).toMatchObject({ objetivo: 30, diasPromedio: 25, cumplimiento: 'cumple' })
  })

  it('justo en la meta cumple', () => {
    const { factura, pago: p } = conPlazo('a', 'metal', 30)
    expect(calcularPlazoDeCobro([factura], [p], sectores, [], HOY, { metal: 30 }).porSector[0].cumplimiento).toBe('cumple')
  })

  it('pasarse poco es "cerca", no rojo', () => {
    // Pasarse dos días de treinta no es lo mismo que pasarse quince, y pintar las dos de rojo
    // hace que el rojo deje de significar algo.
    const { factura, pago: p } = conPlazo('a', 'metal', 35)
    expect(calcularPlazoDeCobro([factura], [p], sectores, [], HOY, { metal: 30 }).porSector[0].cumplimiento).toBe('cerca')
  })

  it('pasarse mucho no cumple', () => {
    const { factura, pago: p } = conPlazo('a', 'metal', 60)
    expect(calcularPlazoDeCobro([factura], [p], sectores, [], HOY, { metal: 30 }).porSector[0].cumplimiento).toBe('no-cumple')
  })

  it('un sector sin meta no se evalúa', () => {
    const { factura, pago: p } = conPlazo('a', 'obra', 90)
    const r = calcularPlazoDeCobro([factura], [p], sectores, [], HOY, { metal: 30 })
    expect(r.porSector[0].objetivo).toBeUndefined()
    expect(r.porSector[0].cumplimiento).toBeUndefined()
  })

  it('con meta pero sin nada cobrado todavía, no se dice que cumple ni que no', () => {
    const r = calcularPlazoDeCobro([f({ id: 'a', sectorId: 'metal' })], [], sectores, [], HOY, { metal: 30 })
    expect(r.porSector[0].objetivo).toBe(30)
    expect(r.porSector[0].cumplimiento).toBeUndefined()
  })
})

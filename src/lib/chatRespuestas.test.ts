import { describe, expect, it } from 'vitest'
import { responderCaja, responderCheques, responderSaldo, responderSemana, type DatosParaConsulta } from './chatRespuestas'

const formato = (n: number) => `$${n.toLocaleString('es-AR')}`

function cuenta(contraparte: string, saldo: number, extra: Record<string, unknown> = {}) {
  return {
    contraparte, saldo, totalFacturado: saldo, totalPagado: 0, totalAcreditado: 0,
    facturas: [], notas: [], canceladasPorNota: [], creditoSinAplicar: 0, remitos: [],
    ...extra,
  } as never
}

const VACIO: DatosParaConsulta = { cobrar: [], pagar: [], cuentas: [], cheques: [], hoyISO: '2026-12-12' }

describe('responderSaldo', () => {
  it('contesta el saldo de un cliente puntual con cuántos comprobantes son', () => {
    const datos = { ...VACIO, cobrar: [cuenta('Metalúrgica Sur', 150_000, { facturas: [{}, {}] })] }
    const r = responderSaldo('emitida', 'Metalúrgica Sur', datos, formato)
    expect(r).toContain('$150.000')
    expect(r).toContain('2 comprobantes')
  })

  it('avisa cuando el cliente no tiene saldo, en vez de contestar cero', () => {
    const r = responderSaldo('emitida', 'Panadería Rivadavia', VACIO, formato)
    expect(r).toContain('no tiene saldo pendiente')
  })

  it('menciona el crédito de notas a favor, que si no parece un saldo mal calculado', () => {
    const datos = { ...VACIO, cobrar: [cuenta('Metalúrgica Sur', 50_000, { creditoSinAplicar: 20_000 })] }
    expect(responderSaldo('emitida', 'Metalúrgica Sur', datos, formato)).toContain('notas de crédito a favor')
  })

  it('sin nombre, da el total y los tres más grandes', () => {
    const datos = {
      ...VACIO,
      cobrar: [cuenta('Chico', 1_000), cuenta('Grande', 900_000), cuenta('Medio', 50_000)],
    }
    const r = responderSaldo('emitida', undefined, datos, formato)
    expect(r).toContain('$951.000')
    expect(r.indexOf('Grande')).toBeLessThan(r.indexOf('Medio'))
  })

  it('usa el verbo correcto de cada lado', () => {
    expect(responderSaldo('emitida', undefined, VACIO, formato)).toContain('te deben')
    expect(responderSaldo('recibida', undefined, VACIO, formato)).toContain('debés')
  })
})

describe('responderCaja', () => {
  it('con una sola cuenta no inventa un total', () => {
    const datos = { ...VACIO, cuentas: [{ id: 'a', nombre: 'Caja', saldo: 80_000 }] }
    expect(responderCaja(datos, formato)).toBe('Caja $80.000.')
  })

  it('con varias, suma y detalla', () => {
    const datos = { ...VACIO, cuentas: [{ id: 'a', nombre: 'Caja', saldo: 80_000 }, { id: 'b', nombre: 'Galicia', saldo: 20_000 }] }
    const r = responderCaja(datos, formato)
    expect(r).toContain('$100.000')
    expect(r).toContain('Galicia')
  })

  it('avisa si no hay ninguna cargada', () => {
    expect(responderCaja(VACIO, formato)).toContain('Todavía no cargaste')
  })
})

describe('responderCheques', () => {
  const cheque = (p: Record<string, unknown>) =>
    ({ id: 'c', banco: 'Galicia', contraparte: 'Metalúrgica', fechaEmision: '2026-11-01', estado: 'cartera', ...p }) as never

  it('separa los a cobrar de los emitidos y anuncia el próximo', () => {
    const datos = {
      ...VACIO,
      cheques: [
        cheque({ tipo: 'recibido', monto: 100_000, fechaCobro: '2026-12-20' }),
        cheque({ tipo: 'emitido', monto: 40_000, fechaCobro: '2026-12-15' }),
      ],
    }
    const r = responderCheques(datos, formato)
    expect(r).toContain('1 a cobrar por $100.000')
    expect(r).toContain('1 emitidos por $40.000')
    expect(r).toContain('15/12')
  })

  it('solo cuenta los que están en cartera', () => {
    const datos = { ...VACIO, cheques: [cheque({ tipo: 'recibido', monto: 1, fechaCobro: '2026-12-20', estado: 'cobrado' })] }
    expect(responderCheques(datos, formato)).toBe('No tenés cheques en cartera.')
  })

  it('dice "venció" y no "vence" cuando la fecha ya pasó', () => {
    const datos = { ...VACIO, cheques: [cheque({ tipo: 'recibido', monto: 1, fechaCobro: '2026-12-01' })] }
    expect(responderCheques(datos, formato)).toContain('venció')
  })
})

describe('responderSemana', () => {
  const conFactura = (fecha: string, saldo: number) => cuenta('X', saldo, { facturas: [{ fecha, saldo }] })

  it('suma solo lo que cae dentro de los próximos 7 días', () => {
    const datos = { ...VACIO, cobrar: [conFactura('2026-12-15', 10_000), conFactura('2027-03-01', 999_000)] }
    expect(responderSemana('emitida', datos, formato)).toContain('$10.000')
  })

  it('con los dos lados da el neto', () => {
    const datos = { ...VACIO, cobrar: [conFactura('2026-12-15', 100_000)], pagar: [conFactura('2026-12-14', 30_000)] }
    const r = responderSemana('todo', datos, formato)
    expect(r).toContain('$70.000 a favor')
  })

  it('avisa cuando la semana cierra en rojo', () => {
    const datos = { ...VACIO, cobrar: [conFactura('2026-12-15', 10_000)], pagar: [conFactura('2026-12-14', 50_000)] }
    expect(responderSemana('todo', datos, formato)).toContain('Te faltan $40.000')
  })

  it('no miente cuando no hay nada', () => {
    expect(responderSemana('emitida', VACIO, formato)).toContain('no hay nada para cobrar')
  })
})

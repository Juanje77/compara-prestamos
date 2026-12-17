import { describe, expect, it } from 'vitest'
import { coincideEstado, contarPorEstado, filtrarCheques, normalizar } from './filtrarCheques'
import type { Cheque } from './cfo'

function cheque(p: Partial<Cheque> & { id: string }): Cheque {
  return {
    tipo: 'recibido', banco: 'Nación', contraparte: 'Cliente', monto: 100_000,
    fechaEmision: '2026-11-01', fechaCobro: '2026-12-01', estado: 'cartera', ...p,
  } as Cheque
}

describe('normalizar', () => {
  it('ignora acentos, mayúsculas y puntos', () => {
    expect(normalizar('NACIÓN')).toBe('nacion')
    expect(normalizar('1.234')).toBe('1 234')
  })
})

describe('filtrarCheques', () => {
  const cheques = [
    cheque({ id: 'a', tipo: 'recibido', contraparte: 'Metalúrgica Sur', banco: 'Galicia', numero: '1234', monto: 400_000, fechaCobro: '2026-12-10' }),
    cheque({ id: 'b', tipo: 'emitido', contraparte: 'Proveedor Acero', banco: 'Nación', numero: '9876', monto: 50_000, fechaCobro: '2026-12-01' }),
    cheque({ id: 'c', tipo: 'recibido', contraparte: 'Cliente Norte', banco: 'Santander', monto: 4_000, fechaCobro: '2026-12-05', estado: 'entregado', endosadoA: 'Ferretería Oeste' }),
  ]

  it('sin filtros devuelve todo, ordenado por fecha de cobro', () => {
    expect(filtrarCheques(cheques).map((c) => c.id)).toEqual(['b', 'c', 'a'])
  })

  it('filtra por tipo', () => {
    expect(filtrarCheques(cheques, { tipo: 'emitido' }).map((c) => c.id)).toEqual(['b'])
    expect(filtrarCheques(cheques, { tipo: 'recibido' }).map((c) => c.id)).toEqual(['c', 'a'])
  })

  it('busca por nombre sin que importen los acentos', () => {
    expect(filtrarCheques(cheques, { busqueda: 'metalurgica' }).map((c) => c.id)).toEqual(['a'])
  })

  it('busca por banco, por número y por a quién se endosó', () => {
    expect(filtrarCheques(cheques, { busqueda: 'galicia' }).map((c) => c.id)).toEqual(['a'])
    expect(filtrarCheques(cheques, { busqueda: '9876' }).map((c) => c.id)).toEqual(['b'])
    expect(filtrarCheques(cheques, { busqueda: 'ferreteria' }).map((c) => c.id)).toEqual(['c'])
  })

  it('busca por importe, y escribir más dígitos achica la lista', () => {
    expect(filtrarCheques(cheques, { busqueda: '400' }).map((c) => c.id).sort()).toEqual(['a', 'c'])
    expect(filtrarCheques(cheques, { busqueda: '400000' }).map((c) => c.id)).toEqual(['a'])
  })

  it('combina el tipo con la búsqueda', () => {
    expect(filtrarCheques(cheques, { tipo: 'recibido', busqueda: 'norte' }).map((c) => c.id)).toEqual(['c'])
    expect(filtrarCheques(cheques, { tipo: 'emitido', busqueda: 'norte' })).toEqual([])
  })

  it('una búsqueda que no encuentra nada devuelve vacío, no todo', () => {
    expect(filtrarCheques(cheques, { busqueda: 'xyz' })).toEqual([])
  })
})

describe('filtro por situación del cheque', () => {
  const todos = [
    cheque({ id: 'a', estado: 'cartera' }),
    cheque({ id: 'b', estado: 'cobrado' }),
    cheque({ id: 'c', estado: 'vendido' }),
    cheque({ id: 'd', estado: 'entregado' }),
    cheque({ id: 'e', estado: 'rechazado' }),
  ]
  const ids = (estado: Parameters<typeof filtrarCheques>[1] extends undefined ? never : 'todos' | 'cartera' | 'cerrados' | 'rechazados') =>
    filtrarCheques(todos, { estado }).map((c) => c.id)

  it('"en cartera" deja solo los que todavía están en tu poder', () => {
    expect(ids('cartera')).toEqual(['a'])
  })

  it('"cerrados" junta cobrados, vendidos y endosados: la plata ya se movió', () => {
    expect(ids('cerrados').sort()).toEqual(['b', 'c', 'd'])
  })

  it('un cheque rechazado NO cuenta como cerrado: es un problema abierto', () => {
    expect(ids('cerrados')).not.toContain('e')
    expect(ids('rechazados')).toEqual(['e'])
  })

  it('sin filtro no esconde nada, para no romper lo que ya andaba', () => {
    expect(filtrarCheques(todos).map((c) => c.id).sort()).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(ids('todos').length).toBe(5)
  })

  it('se combina con el filtro de tipo y con la búsqueda', () => {
    const mezcla = [
      cheque({ id: 'r1', tipo: 'recibido', estado: 'cartera', contraparte: 'Metalúrgica' }),
      cheque({ id: 'e1', tipo: 'emitido', estado: 'cartera', contraparte: 'Metalúrgica' }),
      cheque({ id: 'r2', tipo: 'recibido', estado: 'cobrado', contraparte: 'Metalúrgica' }),
    ]
    expect(filtrarCheques(mezcla, { tipo: 'recibido', estado: 'cartera' }).map((c) => c.id)).toEqual(['r1'])
    expect(filtrarCheques(mezcla, { estado: 'cartera', busqueda: 'metalurgica' }).map((c) => c.id).sort()).toEqual(['e1', 'r1'])
  })

  it('cuenta cuántos hay en cada situación, para mostrarlo al lado del filtro', () => {
    expect(contarPorEstado(todos)).toEqual({ todos: 5, cartera: 1, cerrados: 3, rechazados: 1 })
  })

  it('coincideEstado cubre cada estado que existe, sin dejar ninguno afuera', () => {
    for (const estado of ['cartera', 'cobrado', 'vendido', 'entregado', 'rechazado'] as const) {
      expect(coincideEstado(estado, 'todos')).toBe(true)
      // Cada estado cae exactamente en uno de los tres grupos, nunca en ninguno ni en dos.
      const grupos = (['cartera', 'cerrados', 'rechazados'] as const).filter((g) => coincideEstado(estado, g))
      expect(grupos).toHaveLength(1)
    }
  })
})

import { describe, expect, it } from 'vitest'
import { diaDe, idDeFranja, repartirBackups, type EntradaBackup } from './politicaBackups'

const auto = (id: string): EntradaBackup => ({ id, creadoEn: 1 })
const manual = (id: string): EntradaBackup => ({ id, creadoEn: 1, manual: true })

describe('idDeFranja', () => {
  it('agrupa por franja: trabajar dentro de la misma no genera copias nuevas', () => {
    expect(idDeFranja(new Date('2026-12-17T14:05:00Z'))).toBe('2026-12-17T14-00')
    expect(idDeFranja(new Date('2026-12-17T15:59:00Z'))).toBe('2026-12-17T14-00')
    expect(idDeFranja(new Date('2026-12-17T16:00:00Z'))).toBe('2026-12-17T16-00')
  })

  it('la hora va con dos dígitos, para que ordenar por texto sea ordenar en el tiempo', () => {
    expect(idDeFranja(new Date('2026-12-17T03:00:00Z'))).toBe('2026-12-17T02-00')
    expect(idDeFranja(new Date('2026-12-17T00:10:00Z'))).toBe('2026-12-17T00-00')
  })

  it('un id con hora sigue ordenando después del de la misma fecha sin hora', () => {
    expect('2026-12-17'.localeCompare('2026-12-17T00-00')).toBeLessThan(0)
  })
})

describe('diaDe', () => {
  it('saca el día de los dos formatos', () => {
    expect(diaDe('2026-12-17')).toBe('2026-12-17')
    expect(diaDe('2026-12-17T14-00')).toBe('2026-12-17')
  })
})

describe('repartirBackups', () => {
  it('no borra nada mientras entre todo', () => {
    const r = repartirBackups([auto('2026-12-17T10-00'), auto('2026-12-16')])
    expect(r.borrar).toEqual([])
  })

  it('conserva las últimas automáticas para poder volver a hace un rato', () => {
    const muchas = Array.from({ length: 20 }, (_, i) => auto(`2026-12-17T${String(i).padStart(2, '0')}-00`))
    const r = repartirBackups(muchas, { recientes: 5, dias: 14 })
    // Las 5 más nuevas, más la última del día (que ya es una de esas 5).
    expect(r.conservar.map((b) => b.id)).toEqual([
      '2026-12-17T19-00', '2026-12-17T18-00', '2026-12-17T17-00', '2026-12-17T16-00', '2026-12-17T15-00',
    ])
  })

  it('guarda una por día hacia atrás, aunque no estén entre las recientes', () => {
    const entradas = [
      auto('2026-12-17T10-00'), auto('2026-12-17T08-00'),
      auto('2026-12-16T10-00'), auto('2026-12-16T08-00'),
      auto('2026-12-15T10-00'),
    ]
    const r = repartirBackups(entradas, { recientes: 2, dias: 14 })
    const ids = r.conservar.map((b) => b.id)
    // Las 2 recientes, más la última de cada día anterior.
    expect(ids).toContain('2026-12-16T10-00')
    expect(ids).toContain('2026-12-15T10-00')
    // La segunda del 16 ya no hace falta: alcanza con una por día.
    expect(r.borrar.map((b) => b.id)).toEqual(['2026-12-16T08-00'])
  })

  it('corta la historia en la cantidad de días pedida', () => {
    const entradas = Array.from({ length: 20 }, (_, i) => auto(`2026-12-${String(20 - i).padStart(2, '0')}`))
    const r = repartirBackups(entradas, { recientes: 1, dias: 3 })
    expect(r.conservar.map((b) => b.id)).toEqual(['2026-12-20', '2026-12-19', '2026-12-18'])
  })

  it('NUNCA borra una copia manual por culpa de las automáticas: tienen cupos aparte', () => {
    const entradas = [
      manual('2026-12-01T09-00'),
      ...Array.from({ length: 30 }, (_, i) => auto(`2026-12-17T${String(i % 24).padStart(2, '0')}-${String(i).padStart(2, '0')}`)),
    ]
    const r = repartirBackups(entradas, { recientes: 2, dias: 1 })
    expect(r.conservar.map((b) => b.id)).toContain('2026-12-01T09-00')
    expect(r.borrar.some((b) => b.manual)).toBe(false)
  })

  it('las manuales sí tienen su propio límite, para no crecer sin fin', () => {
    const entradas = Array.from({ length: 12 }, (_, i) => manual(`2026-12-${String(i + 1).padStart(2, '0')}T09-00`))
    const r = repartirBackups(entradas, { maxManuales: 3 })
    expect(r.conservar.map((b) => b.id)).toEqual(['2026-12-12T09-00', '2026-12-11T09-00', '2026-12-10T09-00'])
    expect(r.borrar).toHaveLength(9)
  })

  it('una copia que entra por dos reglas se cuenta una sola vez', () => {
    const entradas = [auto('2026-12-17T10-00'), auto('2026-12-16T10-00')]
    const r = repartirBackups(entradas, { recientes: 5, dias: 5 })
    expect(r.conservar).toHaveLength(2)
  })

  it('convive con los ids viejos sin hora, que son los que ya están guardados', () => {
    const entradas = [auto('2026-12-17T10-00'), auto('2026-12-16'), auto('2026-12-15')]
    const r = repartirBackups(entradas, { recientes: 1, dias: 14 })
    expect(r.borrar).toEqual([])
  })

  it('con la lista vacía no explota', () => {
    expect(repartirBackups([])).toEqual({ conservar: [], borrar: [] })
  })
})

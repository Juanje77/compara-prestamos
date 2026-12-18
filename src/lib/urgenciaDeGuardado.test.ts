import { describe, expect, it } from 'vitest'
import { contarRegistros, esCambioUrgente } from './urgenciaDeGuardado'

describe('contarRegistros', () => {
  it('suma los registros de todas las listas que importan', () => {
    expect(contarRegistros({ facturas: [1, 2], cheques: [3], pagos: [] })).toBe(3)
  })

  it('ignora lo que no es una lista: un total o un nombre no son registros', () => {
    expect(contarRegistros({ facturas: [1], ingresos: 7_000_000, nombreNegocio: 'X' })).toBe(1)
  })

  it('no explota con datos vacíos o ausentes', () => {
    expect(contarRegistros(null)).toBe(0)
    expect(contarRegistros(undefined)).toBe(0)
    expect(contarRegistros({})).toBe(0)
  })
})

describe('esCambioUrgente', () => {
  it('agregar un comprobante sale sin esperar', () => {
    expect(esCambioUrgente(10, 11)).toBe(true)
  })

  it('borrar algo también: es un hecho, no una corrección', () => {
    expect(esCambioUrgente(10, 9)).toBe(true)
  })

  it('corregir un importe no es urgente: la espera evita una escritura por tecla', () => {
    expect(esCambioUrgente(10, 10)).toBe(false)
  })

  it('sin conteo anterior espera: puede ser el acomodo inicial del estado', () => {
    expect(esCambioUrgente(null, 10)).toBe(false)
  })
})

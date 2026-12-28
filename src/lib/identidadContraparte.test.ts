import { describe, expect, it } from 'vitest'
import {
  SIN_IDENTIFICAR,
  claveContraparte,
  esSinIdentificar,
  nombreParaMostrar,
  normalizarNombre,
} from './identidadContraparte'

describe('normalizarNombre', () => {
  it('ignora mayúsculas', () => {
    expect(normalizarNombre('CLIENTES')).toBe(normalizarNombre('clientes'))
    expect(normalizarNombre('BARBERIA')).toBe(normalizarNombre('barberia'))
  })

  it('ignora acentos', () => {
    expect(normalizarNombre('Martínez')).toBe(normalizarNombre('Martinez'))
    expect(normalizarNombre('PEÑA')).toBe(normalizarNombre('peña'))
  })

  it('ignora los espacios de más', () => {
    expect(normalizarNombre('  Costantini   SA ')).toBe(normalizarNombre('Costantini SA'))
  })

  it('no confunde a dos clientes distintos', () => {
    expect(normalizarNombre('Costantini')).not.toBe(normalizarNombre('Costantino'))
  })
})

describe('claveContraparte', () => {
  it('agrupa las variantes de un mismo nombre', () => {
    expect(claveContraparte('CLIENTES')).toBe(claveContraparte('clientes'))
    expect(claveContraparte('Barbería ')).toBe(claveContraparte('BARBERIA'))
  })

  it('si hay CUIT, manda el CUIT', () => {
    // Dos razones sociales escritas distinto con el mismo CUIT son la misma persona.
    expect(claveContraparte('Costantini SA', '20-41548860-3')).toBe(
      claveContraparte('COSTANTINI S.A.', '20415488603'),
    )
  })

  it('con CUIT distinto son dos, aunque se llamen igual', () => {
    expect(claveContraparte('Juan Pérez', '20111111111')).not.toBe(
      claveContraparte('Juan Pérez', '20222222222'),
    )
  })

  it('un CUIT incompleto no se usa: se cae al nombre', () => {
    // Medio CUIT no identifica a nadie, y usarlo partiría un cliente en dos.
    expect(claveContraparte('Costantini SA', '2041')).toBe(claveContraparte('costantini sa'))
  })
})

describe('esSinIdentificar', () => {
  it('reconoce lo que el chat cargaba sin contraparte', () => {
    // Ya hay registros con este texto guardado: reconocerlo los saca de la lista de clientes sin
    // tener que tocar un solo dato.
    expect(esSinIdentificar('Movimiento cargado desde el chat')).toBe(true)
    expect(esSinIdentificar(SIN_IDENTIFICAR)).toBe(true)
    expect(esSinIdentificar('')).toBe(true)
    expect(esSinIdentificar('   ')).toBe(true)
  })

  it('no se lleva puesto a un cliente de verdad', () => {
    expect(esSinIdentificar('Barbería')).toBe(false)
    expect(esSinIdentificar('Movimiento SRL')).toBe(false)
  })
})

describe('nombreParaMostrar', () => {
  it('conserva el nombre como lo escribió el usuario', () => {
    expect(nombreParaMostrar(['Costantini SA'])).toBe('Costantini SA')
  })

  it('entre varias formas, la que más veces se usó', () => {
    expect(nombreParaMostrar(['clientes', 'CLIENTES', 'CLIENTES'])).toBe('CLIENTES')
  })

  it('ante empate, la primera que se cargó', () => {
    expect(nombreParaMostrar(['Barbería', 'BARBERIA'])).toBe('Barbería')
  })

  it('nunca inventa una versión que el usuario no escribió', () => {
    const elegido = nombreParaMostrar(['CLIENTES', 'clientes'])
    expect(['CLIENTES', 'clientes']).toContain(elegido)
  })
})

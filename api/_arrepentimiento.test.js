import { describe, expect, it } from 'vitest'
import { mailDeConstancia, mailParaElTitular, validarPedido } from './_arrepentimiento.js'

describe('validarPedido', () => {
  const base = { nombre: 'Juan Costantini', correo: 'juan@ejemplo.com.ar', motivo: 'No lo voy a usar' }

  it('acepta un pedido completo y limpia los espacios', () => {
    const r = validarPedido({ ...base, nombre: '  Juan Costantini  ' })
    expect(r.valido).toBe(true)
    expect(r.pedido.nombre).toBe('Juan Costantini')
  })

  it('no exige el motivo: la ley no obliga a justificar el arrepentimiento', () => {
    expect(validarPedido({ nombre: base.nombre, correo: base.correo }).valido).toBe(true)
  })

  it('rechaza un correo que no es un correo', () => {
    expect(validarPedido({ ...base, correo: 'juan' }).valido).toBe(false)
    expect(validarPedido({ ...base, correo: '' }).valido).toBe(false)
  })

  it('rechaza un nombre vacío', () => {
    expect(validarPedido({ ...base, nombre: ' ' }).valido).toBe(false)
  })

  it('pone tope al motivo para que el formulario abierto no sea un buzón de basura', () => {
    expect(validarPedido({ ...base, motivo: 'a'.repeat(2001) }).valido).toBe(false)
    expect(validarPedido({ ...base, motivo: 'a'.repeat(2000) }).valido).toBe(true)
  })

  it('no explota con un cuerpo vacío', () => {
    expect(validarPedido(undefined).valido).toBe(false)
  })
})

describe('los mails del pedido', () => {
  const pedido = { nombre: 'Ana Pérez', correo: 'ana@ejemplo.com.ar', motivo: '' }

  it('el del titular lleva los datos para actuar sin preguntar nada más', () => {
    const m = mailParaElTitular(pedido, '2026-12-07')
    expect(m.texto).toContain('ana@ejemplo.com.ar')
    expect(m.texto).toContain('2026-12-07')
    expect(m.texto).toContain('(no indicó)')
  })

  it('la constancia va dirigida a la persona y deja la fecha asentada', () => {
    const m = mailDeConstancia(pedido, '2026-12-07')
    expect(m.texto).toContain('Hola Ana Pérez')
    expect(m.texto).toContain('2026-12-07')
    expect(m.asunto).toContain('FinCorp')
  })
})

import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  estadoGuardadoActual,
  fijarEstadoGuardado,
  recargarPuedePerderDatos,
  reiniciarEstadoGuardado,
  suscribirAEstadoGuardado,
} from './estadoGuardado'

beforeEach(() => reiniciarEstadoGuardado())

describe('estadoGuardado', () => {
  it('arranca en guardado: sin cambios, recargar no pierde nada', () => {
    expect(estadoGuardadoActual()).toBe('guardado')
    expect(recargarPuedePerderDatos()).toBe(false)
  })

  it('con algo pendiente, recargar puede perder datos', () => {
    fijarEstadoGuardado('pendiente')
    expect(recargarPuedePerderDatos()).toBe(true)
  })

  it('sin sincronizar también frena: no se guardó nada en toda la sesión', () => {
    fijarEstadoGuardado('sin-sincronizar')
    expect(recargarPuedePerderDatos()).toBe(true)
  })

  it('avisa a quien esté escuchando cuando cambia', () => {
    const oyente = vi.fn()
    suscribirAEstadoGuardado(oyente)
    fijarEstadoGuardado('pendiente')
    expect(oyente).toHaveBeenCalledWith('pendiente')
  })

  it('no avisa de más si el estado no cambió', () => {
    const oyente = vi.fn()
    suscribirAEstadoGuardado(oyente)
    fijarEstadoGuardado('guardado')
    expect(oyente).not.toHaveBeenCalled()
  })

  it('al desuscribirse deja de recibir', () => {
    const oyente = vi.fn()
    const baja = suscribirAEstadoGuardado(oyente)
    baja()
    fijarEstadoGuardado('pendiente')
    expect(oyente).not.toHaveBeenCalled()
  })
})

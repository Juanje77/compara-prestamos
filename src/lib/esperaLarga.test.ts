import { describe, expect, it, vi } from 'vitest'
import { conLimite } from './esperaLarga'

describe('conLimite', () => {
  it('deja pasar el valor cuando la promesa contesta a tiempo', async () => {
    await expect(conLimite(Promise.resolve('ok'), 50, 'La prueba')).resolves.toBe('ok')
  })

  it('deja pasar el error original cuando la promesa falla', async () => {
    await expect(conLimite(Promise.reject(new Error('rota')), 50, 'La prueba')).rejects.toThrow('rota')
  })

  it('falla cuando la promesa no contesta, en vez de esperar para siempre', async () => {
    vi.useFakeTimers()
    const colgada = new Promise(() => {})
    const esperando = conLimite(colgada, 5000, 'El servidor')
    const assertion = expect(esperando).rejects.toThrow('El servidor no respondió en 5 segundos.')
    await vi.advanceTimersByTimeAsync(5000)
    await assertion
    vi.useRealTimers()
  })

  it('una promesa que contesta justo antes del límite no se da por vencida', async () => {
    vi.useFakeTimers()
    let cumplir: (v: string) => void = () => {}
    const lenta = new Promise<string>((r) => { cumplir = r })
    const esperando = conLimite(lenta, 5000, 'El servidor')
    await vi.advanceTimersByTimeAsync(4000)
    cumplir('llegó')
    await expect(esperando).resolves.toBe('llegó')
    vi.useRealTimers()
  })
})

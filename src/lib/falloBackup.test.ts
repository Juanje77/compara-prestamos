import { describe, expect, it } from 'vitest'
import { clasificarFallo } from './falloBackup'

describe('clasificarFallo', () => {
  it('reconoce el documento que pasó el tope de 1 MiB y avisa', () => {
    const r = clasificarFallo(
      Object.assign(new Error('Document exceeds maximum allowed size of 1048576 bytes'), { code: 'invalid-argument' }),
    )
    expect(r.motivo).toBe('demasiado-grande')
    expect(r.avisar).toBe(true)
    expect(r.mensaje).toContain('sin copia')
  })

  it('no molesta cuando es falta de conexión: se reintenta solo', () => {
    const r = clasificarFallo(Object.assign(new Error('Failed to get document because the client is offline'), { code: 'unavailable' }))
    expect(r.motivo).toBe('sin-conexion')
    expect(r.avisar).toBe(false)
  })

  it('avisa por permisos, que no se arreglan esperando', () => {
    const r = clasificarFallo(Object.assign(new Error('Missing or insufficient permissions'), { code: 'permission-denied' }))
    expect(r.motivo).toBe('permisos')
    expect(r.avisar).toBe(true)
  })

  it('cualquier otra cosa avisa, para no volver a tragarse un error desconocido', () => {
    expect(clasificarFallo(new Error('vaya a saber')).avisar).toBe(true)
    expect(clasificarFallo(undefined).avisar).toBe(true)
    expect(clasificarFallo('texto suelto').motivo).toBe('otro')
  })

  it('el tamaño manda sobre el código: invalid-argument también cubre otras cosas', () => {
    const r = clasificarFallo(new Error('entity is too large'))
    expect(r.motivo).toBe('demasiado-grande')
  })
})

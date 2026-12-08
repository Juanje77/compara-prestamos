import { describe, expect, it } from 'vitest'
import {
  LIMITE_DOCUMENTO,
  avisoDeEspacio,
  medirBloques,
  nivelDeOcupacion,
  peorBloque,
} from './tamanoDatos'

/** Facturas de un tamaño parecido al real, para llenar el bloque comercial a voluntad. */
function facturas(cantidad: number) {
  return Array.from({ length: cantidad }, (_, i) => ({
    id: `f_${String(i).padStart(12, '0')}`,
    tipo: 'emitida',
    tipoComprobante: 'factura',
    contraparte: 'METALURGICA DEL SUR SOCIEDAD ANONIMA',
    monto: 1_452_300.55,
    fecha: '2026-11-14',
    numero: `00003-${String(i).padStart(8, '0')}`,
    detalle: 'Servicio de mecanizado de piezas segun orden de compra 4471',
    iva: 251_850.1,
    sector: 'Industria metalúrgica',
    cumplido: false,
  }))
}

describe('nivelDeOcupacion', () => {
  it('separa los tres niveles por sus umbrales', () => {
    expect(nivelDeOcupacion(0.5)).toBe('ok')
    expect(nivelDeOcupacion(0.69)).toBe('ok')
    expect(nivelDeOcupacion(0.7)).toBe('aviso')
    expect(nivelDeOcupacion(0.89)).toBe('aviso')
    expect(nivelDeOcupacion(0.9)).toBe('critico')
    expect(nivelDeOcupacion(1.4)).toBe('critico')
  })
})

describe('medirBloques', () => {
  it('mide cada bloque por separado y también el documento del backup', () => {
    const m = medirBloques({ facturas: facturas(10), empleados: [] })
    expect(m.some((x) => x.bloque === 'comercial')).toBe(true)
    expect(m.some((x) => x.bloque === 'backup')).toBe(true)
  })

  it('el backup ocupa al menos tanto como el bloque más grande: guarda todo junto', () => {
    const m = medirBloques({ facturas: facturas(200), cheques: [{ id: 'c1', monto: 1000 }] })
    const backup = m.find((x) => x.bloque === 'backup')!
    const comercial = m.find((x) => x.bloque === 'comercial')!
    expect(backup.bytes).toBeGreaterThan(comercial.bytes)
  })

  it('un negocio vacío no llena nada', () => {
    expect(peorBloque(medirBloques({}))!.ocupacion).toBeLessThan(0.01)
  })
})

describe('avisoDeEspacio', () => {
  it('no molesta cuando hay margen de sobra', () => {
    expect(avisoDeEspacio({ facturas: facturas(100) })).toBeNull()
  })

  it('avisa pasado el 70% y dice qué es lo que más ocupa', () => {
    // 2.400 facturas de este tamaño dejan el documento en ~75%: dentro de la franja de aviso.
    const aviso = avisoDeEspacio({ facturas: facturas(2400) })
    expect(aviso).not.toBeNull()
    expect(aviso!.nivel).toBe('aviso')
    expect(aviso!.detalle).toContain('comprobantes')
    // Dice cómo salir, no solo que hay un problema.
    expect(aviso!.detalle).toContain('sin perder nada')
  })

  it('pasa a crítico cerca del tope y explica que lo cargado no se pierde', () => {
    const aviso = avisoDeEspacio({ facturas: facturas(3100) })
    expect(aviso!.nivel).toBe('critico')
    expect(aviso!.detalle).toContain('no se pierde')
  })

  it('el porcentaje que informa es coherente con el tope de Firestore', () => {
    const aviso = avisoDeEspacio({ facturas: facturas(3100) })!
    const peor = peorBloque(medirBloques({ facturas: facturas(3100) }))!
    expect(aviso.porcentaje).toBe(Math.round((peor.bytes / LIMITE_DOCUMENTO) * 100))
  })
})

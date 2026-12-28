import { describe, expect, it } from 'vitest'
import {
  agruparCuentaCorriente,
  calcularRanking,
  listarClientes,
  listarProveedores,
  type Factura,
} from './cfo'

function factura(tipo: 'emitida' | 'recibida', contraparte: string, monto: number, i = 0): Factura {
  return {
    id: `f-${contraparte}-${i}-${monto}`,
    tipo,
    tipoComprobante: 'factura',
    contraparte,
    monto,
    fecha: '2026-12-01',
  }
}

describe('Clientes agrupa las variantes de un mismo nombre', () => {
  // Lo observado: "CLIENTES" y "clientes" figuraban como dos clientes distintos.
  const facturas = [
    factura('emitida', 'CLIENTES', 100_000, 1),
    factura('emitida', 'clientes', 50_000, 2),
    factura('emitida', 'CLIENTES', 25_000, 3),
  ]

  it('son uno solo, no tres ni dos', () => {
    expect(listarClientes(facturas, [])).toHaveLength(1)
  })

  it('suma los totales y la cantidad de los dos', () => {
    const [c] = listarClientes(facturas, [])
    expect(c.totalFacturado).toBe(175_000)
    expect(c.cantidad).toBe(3)
  })

  it('conserva el nombre como lo escribió el usuario', () => {
    expect(listarClientes(facturas, [])[0].cliente).toBe('CLIENTES')
  })

  it('no mete en la misma bolsa a dos clientes distintos', () => {
    expect(listarClientes([factura('emitida', 'Costantini', 10), factura('emitida', 'Costantino', 10)], []))
      .toHaveLength(2)
  })

  it('una carga del chat sin contraparte no crea un cliente', () => {
    // facturaDesdeMovimientoDiario copia el concepto a `contraparte`, así que este texto venía
    // apareciendo en la lista como si fuera alguien.
    const conChat = [
      factura('emitida', 'Movimiento cargado desde el chat', 80_000, 1),
      factura('emitida', 'Barbería', 20_000, 2),
    ]
    expect(listarClientes(conChat, []).map((c) => c.cliente)).toEqual(['Barbería'])
  })

  it('un cliente agregado a mano sigue apareciendo aunque no tenga facturas', () => {
    expect(listarClientes([], ['Nuevo SA']).map((c) => c.cliente)).toEqual(['Nuevo SA'])
  })

  it('un cliente a mano que ya tiene facturas no se duplica por como esté escrito', () => {
    expect(listarClientes([factura('emitida', 'BARBERIA', 100)], ['Barbería'])).toHaveLength(1)
  })
})

describe('Proveedores agrupa igual', () => {
  const facturas = [
    factura('recibida', 'BARBERIA', 60_000, 1),
    factura('recibida', 'barberia', 40_000, 2),
  ]

  it('son uno solo', () => {
    const r = listarProveedores(facturas, {})
    expect(r).toHaveLength(1)
    expect(r[0].totalFacturado).toBe(100_000)
  })

  it('respeta la categoría clasificada aunque esté guardada con otra forma del nombre', () => {
    // Las clasificaciones se guardan por nombre: si la comparación no se normaliza también acá, la
    // categoría se perdería justo al unificar.
    const r = listarProveedores(facturas, { barberia: 'servicios' })
    expect(r[0].categoria).toBe('servicios')
  })
})

describe('el ranking agrupa igual', () => {
  it('no muestra dos veces al mismo', () => {
    const r = calcularRanking(
      [factura('emitida', 'CLIENTES', 100_000, 1), factura('emitida', 'clientes', 50_000, 2)],
      'emitida',
    )
    expect(r).toHaveLength(1)
    expect(r[0].monto).toBe(150_000)
  })
})

describe('Cuentas corrientes usa la misma comparación', () => {
  it('junta en una sola cuenta lo que está escrito de dos formas', () => {
    const r = agruparCuentaCorriente(
      [factura('emitida', 'Costantini SA', 300_000, 1), factura('emitida', 'COSTANTINI SA', 200_000, 2)],
      [],
      [],
      [],
      'emitida',
    )
    expect(r).toHaveLength(1)
    expect(r[0].saldo).toBe(500_000)
  })
})

import { describe, expect, it } from 'vitest'
import {
  calcularDesvioVentas,
  calcularMargenPorSector,
  calcularPosicionIngresosBrutosPorMes,
  calcularPosicionIvaPorMes,
  calcularResumenMensual,
  montoNetoConSigno,
  type Factura,
} from './cfo'
import { ingresosUltimos12Meses } from './monotributo'
import { comprasDelPeriodo, enElMes, ventasDelPeriodo } from './ventasDelPeriodo'
import { calcularEstadoResultados } from './estadoResultados'
import { resumenDelMes } from './dashboardMes'

// Diciembre de 2026, los números que reportó el usuario:
//   Dashboard, "Facturaste"            $  944.300
//   Márgenes por sector, todos juntos  $1.518.000
// La diferencia, $573.700, son cinco ventas sin factura cargadas desde Ingresos y gastos.

const SECTOR = { id: 's1', nombre: 'Local' }

function venta(id: string, monto: number, interna: boolean): Factura {
  return {
    id,
    tipo: 'emitida',
    tipoComprobante: 'factura',
    contraparte: interna ? 'Mostrador' : 'Cliente SA',
    monto,
    fecha: '2026-12-10',
    sectorId: SECTOR.id,
    ...(interna ? { esInterna: true, origen: 'carga-diaria' as const, cumplido: true } : {}),
  }
}

// Cinco ventas sin factura que suman 573.700, más lo facturado.
const SIN_FACTURA = [120_000, 98_700, 155_000, 85_000, 115_000]
const FACTURAS: Factura[] = [
  venta('fiscal', 944_300, false),
  ...SIN_FACTURA.map((m, i) => venta(`chat${i}`, m, true)),
]
const TOTAL_VENDIDO = 1_518_000

describe('las cuatro pantallas dan el mismo total de ventas', () => {
  const delDashboard = resumenDelMes(FACTURAS, [], '2026-12')
  const delPresupuesto = calcularDesvioVentas(0, FACTURAS, {}, '2026-12')
  const deMargenes = calcularMargenPorSector([SECTOR], [], [], [], FACTURAS, ['2026-12'])
  const deResultados = calcularEstadoResultados({
    anio: 2026,
    criterio: 'gestion',
    facturas: FACTURAS,
    clasificaciones: {},
    empleados: [],
    bienes: [],
  })

  it('el Dashboard muestra lo vendido, no solo lo facturado', () => {
    expect(delDashboard.ventas.total).toBe(TOTAL_VENDIDO)
  })

  it('y aclara cuánto es facturado y cuánto no', () => {
    expect(delDashboard.ventas.facturado).toBe(944_300)
    expect(delDashboard.ventas.sinFactura).toBe(573_700)
  })

  it('Presupuesto vs. Real da el mismo total', () => {
    expect(delPresupuesto.real).toBe(TOTAL_VENDIDO)
  })

  it('Márgenes por sector da el mismo total', () => {
    expect(deMargenes.reduce((s, m) => s + m.ingreso, 0)).toBe(TOTAL_VENDIDO)
  })

  it('el Estado de resultados por gestión da el mismo total', () => {
    expect(deResultados.ventasNetas).toBe(TOTAL_VENDIDO)
    expect(deResultados.ventasSinFactura).toBe(573_700)
  })
})

describe('"Cobraste" cuenta la plata que ya se movió', () => {
  it('una venta cargada desde Ingresos y gastos cuenta como cobrada en su fecha', () => {
    // Nace cumplida porque se carga DESPUÉS de que la plata entró. No genera un Pago, y por eso
    // el Dashboard mostraba "Cobraste $0" en un mes con ventas cargadas.
    expect(resumenDelMes(FACTURAS, [], '2026-12').cobrado).toBe(573_700)
  })

  it('una factura de ARCA no cobrada no cuenta', () => {
    const soloFiscal = [venta('fiscal', 944_300, false)]
    expect(resumenDelMes(soloFiscal, [], '2026-12').cobrado).toBe(0)
  })
})

describe('lo fiscal no cambia', () => {
  // Monotributo, IVA e Ingresos Brutos siguen mirando SOLO lo facturado. Que el Dashboard ahora
  // muestre el total vendido no puede moverles la base imponible ni un peso.
  it('Monotributo no cuenta las ventas sin factura', () => {
    const hasta = new Date('2026-12-31T00:00:00')
    expect(ingresosUltimos12Meses(FACTURAS, hasta)).toBe(944_300)
  })

  it('la posición de IVA no cuenta las ventas sin factura', () => {
    const conIva: Factura[] = FACTURAS.map((f) => ({ ...f, iva: f.esInterna ? 0 : 164_300 }))
    const mes = calcularPosicionIvaPorMes(conIva).find((m) => m.mes === '2026-12')
    expect(mes?.debitoFiscal).toBe(164_300)
  })

  it('Ingresos Brutos no cuenta las ventas sin factura', () => {
    const mes = calcularPosicionIngresosBrutosPorMes(FACTURAS).find((m) => m.mes === '2026-12')
    expect(mes?.baseImponible).toBe(944_300)
  })
})

describe('ventasDelPeriodo', () => {
  it('una nota de crédito resta del lado donde está', () => {
    const conNota: Factura[] = [
      venta('v', 100_000, false),
      { ...venta('nc', 30_000, false), tipoComprobante: 'nota_credito' },
    ]
    expect(ventasDelPeriodo(conNota, enElMes('2026-12')).facturado).toBe(70_000)
  })

  it('las compras se separan igual que las ventas', () => {
    const compras: Factura[] = [
      { ...venta('c1', 50_000, false), tipo: 'recibida' },
      { ...venta('c2', 20_000, true), tipo: 'recibida' },
    ]
    const r = comprasDelPeriodo(compras, enElMes('2026-12'))
    expect(r).toEqual({ facturado: 50_000, sinFactura: 20_000, total: 70_000 })
  })

  it('no mezcla ventas con compras', () => {
    const mezcla: Factura[] = [venta('v', 100_000, false), { ...venta('c', 40_000, false), tipo: 'recibida' }]
    expect(ventasDelPeriodo(mezcla, enElMes('2026-12')).total).toBe(100_000)
    expect(comprasDelPeriodo(mezcla, enElMes('2026-12')).total).toBe(40_000)
  })

  it('un período sin nada da todo en cero', () => {
    expect(ventasDelPeriodo(FACTURAS, enElMes('2026-07'))).toEqual({ facturado: 0, sinFactura: 0, total: 0 })
  })

  it('el total es siempre la suma de los dos', () => {
    const r = ventasDelPeriodo(FACTURAS, enElMes('2026-12'))
    expect(r.total).toBe(r.facturado + r.sinFactura)
  })

  it('se puede medir por el neto sin IVA, como el Estado de resultados', () => {
    const conIva: Factura[] = [{ ...venta('v', 121_000, false), iva: 21_000 }]
    expect(ventasDelPeriodo(conIva, enElMes('2026-12'), montoNetoConSigno).facturado).toBe(100_000)
  })
})

describe('el resumen mensual de Comprobantes da el mismo total', () => {
  // calcularResumenMensual vive en cfo.ts y no puede importar ventasDelPeriodo (quedaría un ciclo
  // de imports), así que lo que lo mantiene en línea es esta prueba.
  it('coincide mes a mes con ventasDelPeriodo', () => {
    const fila = calcularResumenMensual(FACTURAS).find((r) => r.mes === '2026-12')
    expect(fila?.ventasNetas).toBe(ventasDelPeriodo(FACTURAS, enElMes('2026-12')).total)
  })
})

describe('la plata entra en el mes en que entró', () => {
  it('una factura de noviembre cobrada en diciembre cuenta en diciembre', () => {
    // El tilde de cobrada en Comprobantes mueve la cuenta en Tesorería con esta misma fecha, así
    // que el Dashboard tiene que usarla también: si no, el cobro aparece un mes antes.
    const f: Factura = {
      ...venta('nov', 500_000, false),
      fecha: '2026-11-20',
      cumplido: true,
      fechaEstimadaCobroPago: '2026-12-05',
    }
    expect(resumenDelMes([f], [], '2026-11').cobrado).toBe(0)
    expect(resumenDelMes([f], [], '2026-12').cobrado).toBe(500_000)
  })

  it('sin fecha de cobro estimada vale la del comprobante', () => {
    const f: Factura = { ...venta('dic', 500_000, false), cumplido: true }
    expect(resumenDelMes([f], [], '2026-12').cobrado).toBe(500_000)
  })

  it('una factura sin cobrar no cuenta aunque tenga fecha estimada', () => {
    const f: Factura = { ...venta('pend', 500_000, false), fechaEstimadaCobroPago: '2026-12-05' }
    expect(resumenDelMes([f], [], '2026-12').cobrado).toBe(0)
  })
})

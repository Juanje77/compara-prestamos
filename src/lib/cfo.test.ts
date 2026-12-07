import { describe, expect, it } from 'vitest'
import {
  CARGAS_SOCIALES_ADICIONALES_PCT_DEFAULT,
  MARGEN_DIAS_CONCILIACION,
  agregarProductoALineas,
  aplicarMovimientoStock,
  aplicarMovimientoTesoreria,
  buscarCoincidenciasAutomaticas,
  buscarProductoPorCodigo,
  calcularAguinaldo,
  calcularCostoEmpleado,
  calcularDesvioVentas,
  calcularMargenBrutoTotal,
  calcularMargenPorSector,
  brutoDelMes,
  mesesDelSemestre,
  mejorBrutoDelSemestre,
  calcularNominaTotal,
  calcularPagosSueldos,
  calcularPosicionIngresosBrutosPorMes,
  calcularPosicionIvaPorMes,
  calcularPromediosMensualesReales,
  calcularPuntoEquilibrio,
  calcularRealAutomaticoPorMes,
  calcularResumenConciliacion,
  calcularRunwayMeses,
  cuentaPorFactura,
  distribuirEnCuotas,
  facturaDesdeMovimientoDiario,
  gastosAguinaldoProyectados,
  generarMovimientosDeFactura,
  generarMovimientosDeRemito,
  agruparCuentaCorriente,
  imputarPagoAFIFO,
  listarMovimientosDiarios,
  listarProductosBajoMinimo,
  montoConSigno,
  movimientoDiarioDesdeFactura,
  proyectarFlujoCaja,
  revertirMovimientoTesoreria,
  type CuentaBancaria,
  type Empleado,
  type Factura,
  type LineaProducto,
  type MovimientoBancario,
  type MovimientoDiario,
  type MovimientoTesoreria,
  type Pago,
  type Producto,
  type RemitoPresupuesto,
  type Sector,
} from './cfo'

// Tolerancia para comparar pesos: los porcentajes dan decimales largos y no tiene sentido exigir
// igualdad binaria exacta sobre un monto.
const cerca = (valor: number, esperado: number) => expect(valor).toBeCloseTo(esperado, 2)

function factura(parcial: Partial<Factura> & Pick<Factura, 'id' | 'tipo' | 'monto' | 'fecha'>): Factura {
  return { tipoComprobante: 'factura', contraparte: 'Alguien', ...parcial }
}

// ---------------------------------------------------------------------------
// Sueldos — costo de nómina como gasto del negocio (sin recibo ni liquidación)
// ---------------------------------------------------------------------------

const EMPLEADO: Empleado = {
  id: 'e1',
  nombre: 'Empleado de prueba',
  sueldoBruto: 1000000,
  contribucionesPatronalesPct: 24,
  cargasSocialesAdicionalesPct: 3,
  activo: true,
}

describe('calcularCostoEmpleado', () => {
  it('calcula contribuciones y cargas sobre el sueldo bruto', () => {
    const costo = calcularCostoEmpleado(EMPLEADO)
    expect(costo.sueldoBruto).toBe(1000000)
    cerca(costo.contribucionesPatronales, 240000)
    cerca(costo.cargasSocialesAdicionales, 30000)
    cerca(costo.costoEmpresa, 1270000)
  })

  it('tolera un empleado guardado antes de que existieran las cargas adicionales', () => {
    const viejo = { ...EMPLEADO, cargasSocialesAdicionalesPct: undefined } as unknown as Empleado
    cerca(calcularCostoEmpleado(viejo).cargasSocialesAdicionales, 1000000 * (CARGAS_SOCIALES_ADICIONALES_PCT_DEFAULT / 100))
  })
})

describe('calcularNominaTotal', () => {
  const activo = { ...EMPLEADO, id: 'a' }
  const deBaja = { ...EMPLEADO, id: 'b', activo: false }

  it('suma solo a los empleados activos', () => {
    const nomina = calcularNominaTotal([activo, deBaja])
    expect(nomina.cantidadActivos).toBe(1)
    cerca(nomina.totalBruto, 1000000)
  })

  it('el costo total es la suma de bruto, contribuciones y cargas', () => {
    const n = calcularNominaTotal([activo, { ...activo, id: 'c' }])
    cerca(n.totalBruto + n.totalContribucionesPatronales + n.totalCargasSocialesAdicionales, n.totalCostoEmpresa)
  })
})

describe('calcularAguinaldo', () => {
  it('toma la mitad del sueldo bruto', () => {
    const sac = calcularAguinaldo([EMPLEADO])
    cerca(sac.totalBruto, 500000)
  })
})

describe('calcularPagosSueldos', () => {
  const nomina = calcularNominaTotal([EMPLEADO])
  const sac = calcularAguinaldo([EMPLEADO])

  it('parte la nómina en sueldos y cargas, que juntos dan el costo empresa', () => {
    const pagos = calcularPagosSueldos(nomina, '2026-09', [])
    expect(pagos.map((p) => p.concepto)).toEqual(['netos', 'cargas'])
    cerca(pagos[0].monto + pagos[1].monto, nomina.totalCostoEmpresa)
  })

  it('paga los sueldos del mes al mes siguiente', () => {
    const [netos, cargas] = calcularPagosSueldos(nomina, '2026-09', [])
    expect(netos.fechaEstimada).toBe('2026-10-04')
    expect(cargas.fechaEstimada).toBe('2026-10-15')
  })

  it('agrega el aguinaldo solo en junio y diciembre', () => {
    expect(calcularPagosSueldos(nomina, '2026-09', [], sac)).toHaveLength(2)
    const junio = calcularPagosSueldos(nomina, '2026-06', [], sac)
    expect(junio.map((p) => p.concepto)).toContain('aguinaldoNetos')
    // El SAC se abona dentro del mismo mes que vence, no al siguiente.
    expect(junio.find((p) => p.concepto === 'aguinaldoNetos')!.fechaEstimada).toBe('2026-06-30')
    expect(calcularPagosSueldos(nomina, '2026-12', [], sac).find((p) => p.concepto === 'aguinaldoNetos')!.fechaEstimada).toBe(
      '2026-12-18',
    )
  })

  it('marca como pagado el concepto que ya tiene su movimiento en Tesorería', () => {
    const movimiento: MovimientoTesoreria = {
      id: 'm1', cuentaId: 'c1', tipo: 'egreso', monto: 1, fecha: '2026-10-04',
      origen: 'sueldo', origenId: '2026-09:netos',
    }
    const [netos, cargas] = calcularPagosSueldos(nomina, '2026-09', [movimiento])
    expect(netos.pagado).toBe(true)
    expect(netos.movimientoId).toBe('m1')
    expect(cargas.pagado).toBe(false)
  })

  it('sin empleados activos no hay nada que pagar', () => {
    expect(calcularPagosSueldos(calcularNominaTotal([]), '2026-09', [])).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// Comprobantes e impuestos
// ---------------------------------------------------------------------------

describe('montoConSigno', () => {
  it('resta las notas de crédito y suma las de débito', () => {
    expect(montoConSigno(factura({ id: '1', tipo: 'emitida', monto: 100, fecha: '2026-01-05' }))).toBe(100)
    expect(
      montoConSigno(factura({ id: '2', tipo: 'emitida', monto: 100, fecha: '2026-01-05', tipoComprobante: 'nota_credito' })),
    ).toBe(-100)
    expect(
      montoConSigno(factura({ id: '3', tipo: 'emitida', monto: 100, fecha: '2026-01-05', tipoComprobante: 'nota_debito' })),
    ).toBe(100)
  })
})

describe('calcularPosicionIvaPorMes', () => {
  it('arrastra el saldo a favor al mes siguiente y no lo deja negativo', () => {
    const facturas: Factura[] = [
      // Enero: crédito fiscal mayor al débito -> queda saldo a favor de 500.
      factura({ id: '1', tipo: 'recibida', monto: 6300, iva: 1300, fecha: '2026-01-10' }),
      factura({ id: '2', tipo: 'emitida', monto: 4800, iva: 800, fecha: '2026-01-20' }),
      // Febrero: débito 2000 contra crédito 0 y los 500 arrastrados -> a pagar 1500.
      factura({ id: '3', tipo: 'emitida', monto: 12000, iva: 2000, fecha: '2026-02-10' }),
    ]
    const [enero, febrero] = calcularPosicionIvaPorMes(facturas)
    expect(enero.saldoAFavor).toBe(500)
    expect(enero.saldoAPagar).toBe(0)
    expect(febrero.saldoAFavorAnterior).toBe(500)
    expect(febrero.saldoAPagar).toBe(1500)
    expect(febrero.saldoAFavor).toBe(0)
  })

  it('una nota de crédito revierte el IVA que había generado el comprobante', () => {
    const [mes] = calcularPosicionIvaPorMes([
      factura({ id: '1', tipo: 'emitida', monto: 12100, iva: 2100, fecha: '2026-03-01' }),
      factura({ id: '2', tipo: 'emitida', monto: 12100, iva: 2100, fecha: '2026-03-02', tipoComprobante: 'nota_credito' }),
    ])
    expect(mes.debitoFiscal).toBe(0)
  })

  it('el valor cargado a mano pisa al que sale de los comprobantes', () => {
    const [mes] = calcularPosicionIvaPorMes(
      [factura({ id: '1', tipo: 'emitida', monto: 12100, iva: 2100, fecha: '2026-04-01' })],
      { '2026-04': { debitoFiscal: 5000 } },
    )
    expect(mes.debitoFiscal).toBe(5000)
    expect(mes.debitoFiscalEsManual).toBe(true)
  })

  it('un comprobante interno no tributa: no entra en el débito ni el crédito fiscal', () => {
    const posicion = calcularPosicionIvaPorMes([
      factura({ id: '1', tipo: 'emitida', monto: 12100, iva: 2100, fecha: '2026-07-01', esInterna: true }),
      factura({ id: '2', tipo: 'recibida', monto: 12100, iva: 2100, fecha: '2026-07-01', esInterna: true }),
    ])
    expect(posicion).toEqual([])
  })
})

describe('calcularPosicionIngresosBrutosPorMes', () => {
  it('aplica la alícuota sobre el neto de IVA y descuenta retenciones, sin arrastrar saldo', () => {
    const [mes] = calcularPosicionIngresosBrutosPorMes(
      [factura({ id: '1', tipo: 'emitida', monto: 121000, iva: 21000, fecha: '2026-05-10' })],
      { '2026-05': { alicuotaPct: 3, retenciones: 1000 } },
    )
    expect(mes.baseImponible).toBe(100000)
    expect(mes.impuestoDeterminado).toBe(3000)
    expect(mes.saldoAPagar).toBe(2000)
  })

  it('un comprobante interno no tributa: no entra en la base imponible', () => {
    const posicion = calcularPosicionIngresosBrutosPorMes([
      factura({ id: '1', tipo: 'emitida', monto: 121000, iva: 21000, fecha: '2026-08-10', esInterna: true }),
    ])
    expect(posicion).toEqual([])
  })
})

describe('distribuirEnCuotas', () => {
  it('reparte el monto en cuotas mensuales sin perder plata', () => {
    const cuotas = distribuirEnCuotas(factura({ id: '1', tipo: 'recibida', monto: 3000, fecha: '2026-01-10', cuotas: 3 }))
    expect(cuotas).toHaveLength(3)
    cerca(cuotas.reduce((s, c) => s + c.monto, 0), 3000)
    expect(cuotas[0].fecha).toBe('2026-01-10')
  })

  it('sin cuotas definidas deja el comprobante entero en su fecha', () => {
    expect(distribuirEnCuotas(factura({ id: '1', tipo: 'recibida', monto: 500, fecha: '2026-01-10' }))).toEqual([
      { fecha: '2026-01-10', monto: 500 },
    ])
  })
})

describe('calcularMargenBrutoTotal', () => {
  it('descuenta las notas de crédito de las ventas', () => {
    const m = calcularMargenBrutoTotal([
      factura({ id: '1', tipo: 'emitida', monto: 10000, fecha: '2026-01-01' }),
      factura({ id: '2', tipo: 'emitida', monto: 2000, fecha: '2026-01-02', tipoComprobante: 'nota_credito' }),
      factura({ id: '3', tipo: 'recibida', monto: 3000, fecha: '2026-01-03' }),
    ])
    expect(m.ventasNetas).toBe(8000)
    expect(m.margenBruto).toBe(5000)
    expect(m.margenBrutoPct).toBeCloseTo(62.5, 1)
  })
})

describe('calcularPromediosMensualesReales', () => {
  it('promedia ventas y compras con el mismo denominador de meses', () => {
    // Ventas concentradas en un mes, compras repartidas en dos: si cada lado se promediara por
    // separado el margen quedaría inflado.
    const p = calcularPromediosMensualesReales([
      factura({ id: '1', tipo: 'emitida', monto: 10000, fecha: '2026-01-10' }),
      factura({ id: '2', tipo: 'recibida', monto: 3000, fecha: '2026-01-10' }),
      factura({ id: '3', tipo: 'recibida', monto: 3000, fecha: '2026-02-10' }),
    ])
    expect(p.ventasPromedio).toBe(5000)
    expect(p.comprasPromedio).toBe(3000)
  })
})

describe('calcularRealAutomaticoPorMes', () => {
  it('solo suma proveedores clasificados, repartiendo las cuotas en su mes', () => {
    const real = calcularRealAutomaticoPorMes(
      [
        factura({ id: '1', tipo: 'recibida', contraparte: 'Prov A', monto: 2000, fecha: '2026-01-10', cuotas: 2 }),
        factura({ id: '2', tipo: 'recibida', contraparte: 'Sin clasificar', monto: 9000, fecha: '2026-01-10' }),
      ],
      { 'Prov A': 'insumos' },
      '2026-01',
    )
    expect(real).toEqual({ insumos: 1000 })
  })

  it('distingue "sin datos" de "gastó cero": la categoría sin dato no aparece en el resultado', () => {
    expect(calcularRealAutomaticoPorMes([], {}, '2026-01').insumos).toBeUndefined()
  })
})

describe('calcularDesvioVentas', () => {
  it('se completa solo con las facturas del mes', () => {
    const d = calcularDesvioVentas(5000000, [factura({ id: '1', tipo: 'emitida', monto: 6200000, fecha: '2026-09-10' })], {}, '2026-09')
    expect(d.real).toBe(6200000)
    expect(d.esAutomatico).toBe(true)
    expect(d.desvioMonto).toBe(1200000)
    expect(d.desvioPct).toBeCloseTo(24, 5)
  })

  it('el valor cargado a mano gana y deja de ser automático', () => {
    const d = calcularDesvioVentas(5000000, [factura({ id: '1', tipo: 'emitida', monto: 6200000, fecha: '2026-09-10' })], { '2026-09': 100 }, '2026-09')
    expect(d.real).toBe(100)
    expect(d.esAutomatico).toBe(false)
  })
})

describe('imputarPagoAFIFO', () => {
  const pendientes = [
    { ...factura({ id: 'vieja', tipo: 'emitida', monto: 1000, fecha: '2026-01-01' }), montoPagado: 0, montoAcreditado: 0, saldo: 1000 },
    { ...factura({ id: 'nueva', tipo: 'emitida', monto: 1000, fecha: '2026-02-01' }), montoPagado: 0, montoAcreditado: 0, saldo: 1000 },
  ]

  it('cancela primero la más vieja y deja la diferencia en la siguiente', () => {
    const r = imputarPagoAFIFO(pendientes, 1500, '2026-03-01', 'transferencia', () => 'p')
    expect(r.facturaIdsCubiertas).toEqual(['vieja'])
    expect(r.pagos.map((p) => p.monto)).toEqual([1000, 500])
  })

  it('no inventa un saldo a favor si el pago supera lo adeudado', () => {
    const r = imputarPagoAFIFO(pendientes, 5000, '2026-03-01', undefined, () => 'p')
    expect(r.pagos.reduce((s, p) => s + p.monto, 0)).toBe(2000)
  })
})

// ---------------------------------------------------------------------------
// Tesorería, conciliación y stock
// ---------------------------------------------------------------------------

describe('movimientos de Tesorería', () => {
  const cuentas: CuentaBancaria[] = [{ id: 'c1', nombre: 'Banco', saldo: 1000 }]
  const egreso: MovimientoTesoreria = { id: 'm', cuentaId: 'c1', tipo: 'egreso', monto: 300, fecha: '2026-01-01', origen: 'manual' }

  it('aplicar y revertir deja el saldo como estaba', () => {
    const despues = aplicarMovimientoTesoreria(cuentas, egreso)
    expect(despues[0].saldo).toBe(700)
    expect(revertirMovimientoTesoreria(despues, egreso)[0].saldo).toBe(1000)
  })

  it('un ajuste guarda el signo en el monto', () => {
    const ajuste: MovimientoTesoreria = { ...egreso, tipo: 'ajuste', monto: -250 }
    expect(aplicarMovimientoTesoreria(cuentas, ajuste)[0].saldo).toBe(750)
  })
})

describe('buscarCoincidenciasAutomaticas', () => {
  const movimientos: MovimientoTesoreria[] = [
    { id: 'm1', cuentaId: 'c1', tipo: 'ingreso', monto: 5000, fecha: '2026-01-10', origen: 'factura' },
  ]
  const bancario = (parcial: Partial<MovimientoBancario>): MovimientoBancario => ({
    id: 'b1', cuentaId: 'c1', fecha: '2026-01-12', monto: 5000, conciliado: false, ...parcial,
  })

  it('empareja por monto exacto dentro del margen de días', () => {
    expect(buscarCoincidenciasAutomaticas([bancario({})], movimientos, 'c1')).toEqual([
      { bancarioId: 'b1', movimientoId: 'm1' },
    ])
  })

  it('no empareja fuera del margen', () => {
    const lejos = bancario({ fecha: '2026-01-20' })
    expect(buscarCoincidenciasAutomaticas([lejos], movimientos, 'c1')).toEqual([])
    expect(buscarCoincidenciasAutomaticas([lejos], movimientos, 'c1', 30)).toHaveLength(1)
  })

  it('el margen por defecto son 3 días', () => {
    expect(MARGEN_DIAS_CONCILIACION).toBe(3)
    expect(buscarCoincidenciasAutomaticas([bancario({ fecha: '2026-01-13' })], movimientos, 'c1')).toHaveLength(1)
    expect(buscarCoincidenciasAutomaticas([bancario({ fecha: '2026-01-14' })], movimientos, 'c1')).toHaveLength(0)
  })

  it('ante dos candidatos posibles no adivina', () => {
    const dos = [...movimientos, { ...movimientos[0], id: 'm2', fecha: '2026-01-11' }]
    expect(buscarCoincidenciasAutomaticas([bancario({})], dos, 'c1')).toEqual([])
  })

  it('no reutiliza un movimiento ya vinculado a otra fila', () => {
    const yaVinculado = bancario({ id: 'b0', conciliado: true, movimientoTesoreriaId: 'm1' })
    expect(buscarCoincidenciasAutomaticas([yaVinculado, bancario({})], movimientos, 'c1')).toEqual([])
  })

  it('ignora movimientos de otra cuenta y montos de signo opuesto', () => {
    expect(buscarCoincidenciasAutomaticas([bancario({ cuentaId: 'c2' })], movimientos, 'c2')).toEqual([])
    expect(buscarCoincidenciasAutomaticas([bancario({ monto: -5000 })], movimientos, 'c1')).toEqual([])
  })
})

describe('calcularResumenConciliacion', () => {
  it('la diferencia es el saldo del sistema contra el último saldo del extracto', () => {
    const cuenta: CuentaBancaria = { id: 'c1', nombre: 'Banco', saldo: 12000 }
    const bancarios: MovimientoBancario[] = [
      { id: 'b1', cuentaId: 'c1', fecha: '2026-01-05', monto: 1000, saldoDeclarado: 9000, conciliado: true, movimientoTesoreriaId: 'm1' },
      { id: 'b2', cuentaId: 'c1', fecha: '2026-01-09', monto: 1000, saldoDeclarado: 10000, conciliado: false },
    ]
    const movimientos: MovimientoTesoreria[] = [
      { id: 'm1', cuentaId: 'c1', tipo: 'ingreso', monto: 1000, fecha: '2026-01-05', origen: 'factura' },
      { id: 'm2', cuentaId: 'c1', tipo: 'ingreso', monto: 2000, fecha: '2026-01-08', origen: 'factura' },
    ]
    const r = calcularResumenConciliacion(cuenta, bancarios, movimientos)
    expect(r.saldoExtracto).toBe(10000)
    expect(r.diferencia).toBe(2000)
    expect(r.bancariosPendientes.map((b) => b.id)).toEqual(['b2'])
    expect(r.movimientosPendientes.map((m) => m.id)).toEqual(['m2'])
  })

  it('sin saldo declarado no inventa una diferencia', () => {
    const r = calcularResumenConciliacion({ id: 'c1', nombre: 'B', saldo: 100 }, [], [])
    expect(r.saldoExtracto).toBeNull()
    expect(r.diferencia).toBeNull()
  })
})

describe('generarMovimientosDeRemito', () => {
  const productosRemito: Producto[] = [
    { id: 'p1', nombre: 'Chapa', costoUnitario: 100, stockActual: 10 },
    { id: 'serv1', nombre: 'Instalación', costoUnitario: 0, stockActual: 0, esServicio: true },
  ]
  const lineas = [
    { productoId: 'p1', cantidad: 3, precioUnitario: 100 },
    { descripcion: 'Mano de obra', cantidad: 1, precioUnitario: 500 },
    { productoId: 'serv1', cantidad: 1, precioUnitario: 1000 },
  ]
  const base: RemitoPresupuesto = {
    id: 'r1', tipo: 'emitida', tipoDocumento: 'remito', contraparte: 'Cliente', monto: 800,
    fecha: '2026-01-10', estado: 'pendiente', lineas,
  }

  it('un remito emitido saca stock y solo por las líneas con producto (no servicio)', () => {
    const movs = generarMovimientosDeRemito(base, productosRemito, () => 'x')
    expect(movs).toHaveLength(1)
    expect(movs[0].tipo).toBe('salida')
    expect(movs[0].cantidad).toBe(3)
  })

  it('un remito recibido entra stock y actualiza el costo', () => {
    const movs = generarMovimientosDeRemito({ ...base, tipo: 'recibida' }, productosRemito, () => 'x')
    expect(movs[0].tipo).toBe('entrada')
    expect(movs[0].costoUnitario).toBe(100)
  })

  it('un presupuesto no mueve nada', () => {
    expect(generarMovimientosDeRemito({ ...base, tipoDocumento: 'presupuesto' }, productosRemito, () => 'x')).toEqual([])
  })
})

describe('generarMovimientosDeFactura', () => {
  const productosFactura: Producto[] = [
    { id: 'p1', nombre: 'Chapa', costoUnitario: 100, stockActual: 10 },
    { id: 'serv1', nombre: 'Instalación', costoUnitario: 0, stockActual: 0, esServicio: true },
  ]
  const facturaConLineas: Factura = {
    id: 'f1', tipo: 'emitida', tipoComprobante: 'factura', contraparte: 'Cliente', monto: 800, fecha: '2026-01-10',
    lineas: [
      { productoId: 'p1', cantidad: 2, precioUnitario: 100 },
      { productoId: 'serv1', cantidad: 1, precioUnitario: 500 },
    ],
  }

  it('un comprobante emitido con líneas saca stock solo del producto, no del servicio', () => {
    const movs = generarMovimientosDeFactura(facturaConLineas, productosFactura, () => 'x')
    expect(movs).toHaveLength(1)
    expect(movs[0].tipo).toBe('salida')
    expect(movs[0].productoId).toBe('p1')
    expect(movs[0].facturaId).toBe('f1')
  })

  it('un comprobante sin líneas no mueve nada', () => {
    expect(generarMovimientosDeFactura({ ...facturaConLineas, lineas: undefined }, productosFactura, () => 'x')).toEqual([])
  })
})

describe('listarProductosBajoMinimo', () => {
  it('ignora un servicio aunque tenga stockMinimo cargado por error', () => {
    const productos: Producto[] = [
      { id: 'p1', nombre: 'Chapa', costoUnitario: 100, stockActual: 0, stockMinimo: 5 },
      { id: 'serv1', nombre: 'Instalación', costoUnitario: 0, stockActual: 0, stockMinimo: 5, esServicio: true },
    ]
    const bajoMinimo = listarProductosBajoMinimo(productos)
    expect(bajoMinimo).toHaveLength(1)
    expect(bajoMinimo[0].id).toBe('p1')
  })
})

describe('lector de código de barras', () => {
  const catalogo: Producto[] = [
    { id: 'p1', codigo: '7790895000997', nombre: 'Gaseosa 1.5L', costoUnitario: 800, precioVenta: 1500, stockActual: 20 },
    { id: 'p2', nombre: 'Producto sin código', costoUnitario: 100, stockActual: 5 },
  ]

  it('encuentra el producto por su código, tolerando el espacio que agrega el lector', () => {
    expect(buscarProductoPorCodigo(catalogo, '7790895000997 ')?.id).toBe('p1')
  })

  it('no confunde un código vacío con un producto sin código cargado', () => {
    expect(buscarProductoPorCodigo(catalogo, '   ')).toBeUndefined()
  })

  it('un código desconocido no devuelve nada', () => {
    expect(buscarProductoPorCodigo(catalogo, '0000000000000')).toBeUndefined()
  })

  it('el primer escaneo crea la línea con cantidad 1', () => {
    const lineas = agregarProductoALineas([], catalogo[0], 1500)
    expect(lineas).toEqual([{ productoId: 'p1', cantidad: 1, precioUnitario: 1500 }])
  })

  it('escanear de nuevo el mismo producto suma cantidad en vez de repetir la línea', () => {
    const unaVez = agregarProductoALineas([], catalogo[0], 1500)
    const dosVeces = agregarProductoALineas(unaVez, catalogo[0], 1500)
    expect(dosVeces).toHaveLength(1)
    expect(dosVeces[0].cantidad).toBe(2)
  })

  it('al sumar cantidad respeta el precio que ya tenía la línea, por si lo ajustaron a mano', () => {
    const conPrecioEditado: LineaProducto[] = [{ productoId: 'p1', cantidad: 1, precioUnitario: 1200 }]
    expect(agregarProductoALineas(conPrecioEditado, catalogo[0], 1500)[0].precioUnitario).toBe(1200)
  })
})

describe('Ingresos y gastos guardados como comprobantes', () => {
  const ingreso: MovimientoDiario = {
    id: 'viejo', tipo: 'ingreso', concepto: 'Venta mostrador', monto: 15000, fecha: '2026-03-04', medioCobro: 'qr',
    esInterna: true,
  }

  it('un ingreso se guarda como una venta ya cobrada', () => {
    const f = facturaDesdeMovimientoDiario(ingreso, 'f1')
    expect(f.tipo).toBe('emitida')
    expect(f.esInterna).toBe(true)
    expect(f.cumplido).toBe(true)
    expect(f.origen).toBe('carga-diaria')
    expect(f.monto).toBe(15000)
  })

  it('un gasto se guarda como una compra', () => {
    expect(facturaDesdeMovimientoDiario({ ...ingreso, tipo: 'gasto' }, 'f1').tipo).toBe('recibida')
  })

  it('marcado como facturado, el comprobante no es interno', () => {
    expect(facturaDesdeMovimientoDiario({ ...ingreso, esInterna: false }, 'f1').esInterna).toBe(false)
  })

  it('un movimiento viejo, de cuando la pantalla no preguntaba, sigue siendo interno', () => {
    const { esInterna: _sinMarcar, ...viejo } = ingreso
    expect(facturaDesdeMovimientoDiario(viejo, 'f1').esInterna).toBe(true)
  })

  it('la ida y vuelta no pierde nada, ni siquiera un medio de cobro que medioPago no sabe expresar', () => {
    const vuelta = movimientoDiarioDesdeFactura(facturaDesdeMovimientoDiario(ingreso, 'f1'))
    expect(vuelta).toEqual({ ...ingreso, id: 'f1' })
  })

  it('sin factura no tributa: queda afuera de IVA e Ingresos Brutos', () => {
    const f = { ...facturaDesdeMovimientoDiario(ingreso, 'f1'), iva: 2000 }
    expect(calcularPosicionIvaPorMes([f])).toEqual([])
    expect(calcularPosicionIngresosBrutosPorMes([f])).toEqual([])
  })

  it('facturado sí tributa: entra en IVA y en Ingresos Brutos como cualquier venta', () => {
    const f = { ...facturaDesdeMovimientoDiario({ ...ingreso, esInterna: false }, 'f1'), iva: 2000 }
    expect(calcularPosicionIvaPorMes([f])).toHaveLength(1)
    expect(calcularPosicionIngresosBrutosPorMes([f])).toHaveLength(1)
  })

  it('la pantalla solo muestra lo cargado ahí, no cualquier comprobante interno', () => {
    const delMostrador = factura({ id: 'pos', tipo: 'emitida', monto: 500, fecha: '2026-03-04', esInterna: true })
    const delDiario = facturaDesdeMovimientoDiario(ingreso, 'f1')
    expect(listarMovimientosDiarios([delMostrador, delDiario]).map((m) => m.id)).toEqual(['f1'])
  })
})

describe('cuentaPorFactura', () => {
  const mov = (id: string, origenId: string, cuentaId: string): MovimientoTesoreria => ({
    id, cuentaId, tipo: 'ingreso', monto: 100, fecha: '2026-09-01', origen: 'factura', origenId,
  })

  it('indexa por factura la cuenta con la que se registró el movimiento', () => {
    expect(cuentaPorFactura([mov('m1', 'f1', 'c1'), mov('m2', 'f2', 'c2')])).toEqual({ f1: 'c1', f2: 'c2' })
  })

  it('ignora los movimientos que no vienen de una factura', () => {
    const sueldo: MovimientoTesoreria = {
      id: 'm3', cuentaId: 'c9', tipo: 'egreso', monto: 1, fecha: '2026-09-01',
      origen: 'sueldo', origenId: '2026-09:netos',
    }
    expect(cuentaPorFactura([sueldo])).toEqual({})
  })

  it('si una factura cambió de cuenta, vale el último movimiento', () => {
    expect(cuentaPorFactura([mov('m1', 'f1', 'vieja'), mov('m2', 'f1', 'nueva')])).toEqual({ f1: 'nueva' })
  })
})

describe('aplicarMovimientoStock', () => {
  const productos: Producto[] = [{ id: 'p1', nombre: 'Chapa', costoUnitario: 100, stockActual: 10 }]

  it('una entrada suma stock y pisa el último costo', () => {
    const r = aplicarMovimientoStock(productos, {
      id: 'm', productoId: 'p1', tipo: 'entrada', cantidad: 5, fecha: '2026-01-01', costoUnitario: 130,
    })
    expect(r[0].stockActual).toBe(15)
    expect(r[0].costoUnitario).toBe(130)
  })

  it('una salida no toca el costo', () => {
    const r = aplicarMovimientoStock(productos, { id: 'm', productoId: 'p1', tipo: 'salida', cantidad: 4, fecha: '2026-01-01' })
    expect(r[0].stockActual).toBe(6)
    expect(r[0].costoUnitario).toBe(100)
  })
})

// ---------------------------------------------------------------------------
// Márgenes por sector
// ---------------------------------------------------------------------------

describe('calcularMargenPorSector', () => {
  const sectores: Sector[] = [{ id: 's1', nombre: 'Metalúrgica' }, { id: 's2', nombre: 'Service' }]
  const productos: Producto[] = [{ id: 'p1', nombre: 'Chapa', costoUnitario: 120000, precioVenta: 300000, stockActual: 50 }]
  const remitos: RemitoPresupuesto[] = [
    {
      id: 'r1', tipo: 'emitida', tipoDocumento: 'remito', contraparte: 'Cliente', monto: 3000000,
      fecha: '2026-09-05', estado: 'pendiente', sectorId: 's1',
      lineas: [{ productoId: 'p1', cantidad: 10, precioUnitario: 300000 }],
    },
    {
      id: 'r2', tipo: 'recibida', tipoDocumento: 'remito', contraparte: 'Proveedor', monto: 400000,
      fecha: '2026-09-06', estado: 'pendiente', sectorId: 's1',
    },
  ]
  const empleados: Empleado[] = [
    {
      id: 'e1', nombre: 'Ana', sueldoBruto: 1000000, contribucionesPatronalesPct: 24, cargasSocialesAdicionalesPct: 3,
      activo: true, asignaciones: [{ sectorId: 's1', porcentaje: 60 }, { sectorId: 's2', porcentaje: 40 }],
    },
  ]

  it('valúa las líneas al costo de Stock, no al precio facturado', () => {
    const [metal] = calcularMargenPorSector(sectores, remitos, productos)
    expect(metal.ingreso).toBe(3000000)
    expect(metal.costoLineas).toBe(1200000) // 10 × 120.000 de costo, no × 300.000
    expect(metal.costoCompras).toBe(400000)
  })

  it('reparte el costo de un empleado entre sus sectores según el porcentaje', () => {
    const [metal, service] = calcularMargenPorSector(sectores, remitos, productos, empleados)
    const costoEmpresa = 1000000 * 1.27
    cerca(metal.costoNomina, costoEmpresa * 0.6)
    cerca(service.costoNomina, costoEmpresa * 0.4)
  })

  it('un sector que solo consume mano de obra queda con ganancia negativa', () => {
    const [, service] = calcularMargenPorSector(sectores, remitos, productos, empleados)
    expect(service.ingreso).toBe(0)
    expect(service.ganancia).toBeLessThan(0)
  })

  it('ignora presupuestos y empleados de baja', () => {
    const conPresupuesto: RemitoPresupuesto[] = [{ ...remitos[0], id: 'r3', tipoDocumento: 'presupuesto' }]
    const [metal] = calcularMargenPorSector(sectores, conPresupuesto, productos, [{ ...empleados[0], activo: false }])
    expect(metal.ingreso).toBe(0)
    expect(metal.costoNomina).toBe(0)
  })

  it('avisa cuando un remito emitido no tiene líneas para separar su costo', () => {
    const sinLineas: RemitoPresupuesto[] = [{ ...remitos[0], lineas: undefined }]
    expect(calcularMargenPorSector(sectores, sinLineas, productos)[0].remitosSinLineas).toBe(1)
  })

  it('suma un comprobante asignado directo al sector, sin remito detrás', () => {
    const facturas: Factura[] = [
      { id: 'f1', tipo: 'emitida', tipoComprobante: 'factura', contraparte: 'Cliente', monto: 500000, fecha: '2026-09-10', sectorId: 's1' },
    ]
    const [metal] = calcularMargenPorSector(sectores, remitos, productos, empleados, facturas)
    expect(metal.ingreso).toBe(3000000 + 500000)
    expect(metal.cantidadComprobantes).toBe(1)
  })

  it('una nota de crédito de venta resta del ingreso del sector', () => {
    const facturas: Factura[] = [
      { id: 'f1', tipo: 'emitida', tipoComprobante: 'factura', contraparte: 'Cliente', monto: 500000, fecha: '2026-09-10', sectorId: 's1' },
      { id: 'f2', tipo: 'emitida', tipoComprobante: 'nota_credito', contraparte: 'Cliente', monto: 200000, fecha: '2026-09-11', sectorId: 's1' },
    ]
    const [metal] = calcularMargenPorSector(sectores, remitos, productos, empleados, facturas)
    expect(metal.ingreso).toBe(3000000 + 300000)
  })

  it('una nota de crédito de compra resta del costo del sector', () => {
    const facturas: Factura[] = [
      { id: 'f1', tipo: 'recibida', tipoComprobante: 'factura', contraparte: 'Proveedor', monto: 500000, fecha: '2026-09-10', sectorId: 's1' },
      { id: 'f2', tipo: 'recibida', tipoComprobante: 'nota_credito', contraparte: 'Proveedor', monto: 200000, fecha: '2026-09-11', sectorId: 's1' },
    ]
    const [metal] = calcularMargenPorSector(sectores, remitos, productos, empleados, facturas)
    expect(metal.costoCompras).toBe(400000 + 300000)
  })

  it('en el acumulado la nómina se cuenta una vez por mes mirado', () => {
    const unMes = calcularMargenPorSector(sectores, remitos, productos, empleados)[0]
    const meses = ['2026-07', '2026-08', '2026-09']
    const tresMeses = calcularMargenPorSector(sectores, remitos, productos, empleados, [], meses)[0]
    cerca(tresMeses.costoNomina, unMes.costoNomina * 3)
    expect(tresMeses.ingreso).toBe(unMes.ingreso) // los remitos son los mismos
  })

  it('toma de cada mes lo que el empleado cobró de verdad, no el sueldo fijo multiplicado', () => {
    const jornalero: Empleado[] = [
      { ...empleados[0], sueldoBruto: 0, brutoPorMes: { '2026-08': 1000000, '2026-09': 400000 } },
    ]
    const dosMeses = calcularMargenPorSector(sectores, remitos, productos, jornalero, [], ['2026-08', '2026-09'])[0]
    // 60% del costo empresa de 1.400.000 entre los dos meses.
    cerca(dosMeses.costoNomina, 1400000 * 1.27 * 0.6)
  })

  it('un mes suelto usa lo de ese mes', () => {
    const jornalero: Empleado[] = [
      { ...empleados[0], sueldoBruto: 0, brutoPorMes: { '2026-08': 1000000, '2026-09': 400000 } },
    ]
    const soloAgosto = calcularMargenPorSector(sectores, remitos, productos, jornalero, [], ['2026-08'])[0]
    cerca(soloAgosto.costoNomina, 1000000 * 1.27 * 0.6)
  })

  it('no duplica el ingreso de un comprobante ya vinculado a un remito del sector', () => {
    const remitoVinculado: RemitoPresupuesto[] = [{ ...remitos[0], facturaId: 'f1' }, remitos[1]]
    const facturas: Factura[] = [
      { id: 'f1', tipo: 'emitida', tipoComprobante: 'factura', contraparte: 'Cliente', monto: 3000000, fecha: '2026-09-10', sectorId: 's1' },
    ]
    const [metal] = calcularMargenPorSector(sectores, remitoVinculado, productos, empleados, facturas)
    expect(metal.ingreso).toBe(3000000) // no 6.000.000: la factura ya está contada vía el remito
    expect(metal.cantidadComprobantes).toBe(0)
  })
})

// ---------------------------------------------------------------------------
// Indicadores y proyección
// ---------------------------------------------------------------------------

describe('calcularRunwayMeses', () => {
  it('divide la caja por los gastos fijos', () => {
    expect(calcularRunwayMeses(5000000, 2500000)).toBe(2)
  })

  it('sin gastos fijos el runway es infinito, y nunca da negativo', () => {
    expect(calcularRunwayMeses(1000, 0)).toBe(Infinity)
    expect(calcularRunwayMeses(-500, 100)).toBe(0)
  })
})

describe('calcularPuntoEquilibrio', () => {
  it('calcula el ingreso necesario para cubrir los fijos', () => {
    const pe = calcularPuntoEquilibrio(5000000, 2712000, 600000)
    expect(pe.alcanzable).toBe(true)
    expect(pe.ingresosNecesarios).toBeCloseTo(3081818.18, 1)
  })

  it('no es alcanzable si los variables se comen todo el ingreso', () => {
    expect(calcularPuntoEquilibrio(1000, 500, 1000).alcanzable).toBe(false)
  })
})

describe('proyectarFlujoCaja', () => {
  it('acumula el saldo mes a mes', () => {
    const filas = proyectarFlujoCaja(1000, 500, 300, 3)
    expect(filas.map((f) => f.saldo)).toEqual([1200, 1400, 1600])
  })

  it('suma el gasto extra solo en el mes que corresponde', () => {
    const filas = proyectarFlujoCaja(1000, 500, 300, 3, 0, [0, 1000, 0])
    expect(filas.map((f) => f.saldo)).toEqual([1200, 400, 600])
    expect(filas[1].gastos).toBe(1300)
  })

  it('hace crecer el ingreso con la tasa mensual', () => {
    const filas = proyectarFlujoCaja(0, 100, 0, 2, 10)
    cerca(filas[1].ingresos, 110)
  })
})

describe('gastosAguinaldoProyectados', () => {
  it('ubica el aguinaldo en junio y diciembre de los meses proyectados', () => {
    // Arrancando en abril, los 12 meses siguientes son mayo..abril: junio (índice 1) y diciembre (7).
    const extras = gastosAguinaldoProyectados(1000, 12, new Date(2026, 3, 15))
    expect(extras[1]).toBe(1000)
    expect(extras[7]).toBe(1000)
    expect(extras.filter((e) => e > 0)).toHaveLength(2)
  })

  it('sin nómina no agrega nada', () => {
    expect(gastosAguinaldoProyectados(0, 12)).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// Sueldos que no son fijos: lo pagado mes a mes
// ---------------------------------------------------------------------------

describe('brutoDelMes', () => {
  const jornalero: Empleado = {
    id: 'j1', nombre: 'Jornalero', sueldoBruto: 800000, contribucionesPatronalesPct: 24,
    cargasSocialesAdicionalesPct: 3, activo: true,
    brutoPorMes: { '2026-08': 950000, '2026-09': 620000 },
  }

  it('usa lo cargado para ese mes', () => {
    expect(brutoDelMes(jornalero, '2026-08')).toBe(950000)
    expect(brutoDelMes(jornalero, '2026-09')).toBe(620000)
  })

  it('un mes sin cargar cae al sueldo fijo', () => {
    expect(brutoDelMes(jornalero, '2026-10')).toBe(800000)
  })

  it('sin mes, el fijo: así lo que miraba la nómina de hoy no cambia', () => {
    expect(brutoDelMes(jornalero)).toBe(800000)
  })

  it('un cero cargado es un cero, no un mes sin datos: el que no trabajó no cobró', () => {
    expect(brutoDelMes({ ...jornalero, brutoPorMes: { '2026-10': 0 } }, '2026-10')).toBe(0)
  })

  it('el mensualizado, que no carga nada, cobra siempre lo mismo', () => {
    const { brutoPorMes: _sinCargar, ...mensualizado } = jornalero
    expect(brutoDelMes(mensualizado, '2026-08')).toBe(800000)
  })
})

describe('calcularNominaTotal por mes', () => {
  const equipo: Empleado[] = [
    {
      id: 'e1', nombre: 'Mensualizado', sueldoBruto: 1000000, contribucionesPatronalesPct: 24,
      cargasSocialesAdicionalesPct: 3, activo: true,
    },
    {
      id: 'e2', nombre: 'Jornalero', sueldoBruto: 0, contribucionesPatronalesPct: 24,
      cargasSocialesAdicionalesPct: 3, activo: true, brutoPorMes: { '2026-08': 500000 },
    },
  ]

  it('mezcla fijos y variables en el mes que se mire', () => {
    expect(calcularNominaTotal(equipo, '2026-08').totalBruto).toBe(1500000)
  })

  it('en un mes sin jornales, solo pesa el fijo', () => {
    expect(calcularNominaTotal(equipo, '2026-09').totalBruto).toBe(1000000)
  })

  it('las contribuciones acompañan al bruto del mes', () => {
    cerca(calcularNominaTotal(equipo, '2026-08').totalCostoEmpresa, 1500000 * 1.27)
  })
})

describe('aguinaldo con sueldos variables', () => {
  const jornalero: Empleado = {
    id: 'j1', nombre: 'Jornalero', sueldoBruto: 400000, contribucionesPatronalesPct: 24,
    cargasSocialesAdicionalesPct: 3, activo: true,
    brutoPorMes: { '2026-07': 600000, '2026-08': 900000, '2026-09': 500000 },
  }

  it('mesesDelSemestre devuelve el semestre completo', () => {
    expect(mesesDelSemestre('2026-09')).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'])
    expect(mesesDelSemestre('2026-02')[0]).toBe('2026-01')
  })

  it('toma la mejor remuneración del semestre, no la del último mes', () => {
    expect(mejorBrutoDelSemestre(jornalero, '2026-12')).toBe(900000)
  })

  it('no mira el semestre de al lado', () => {
    expect(mejorBrutoDelSemestre(jornalero, '2026-03')).toBe(400000)
  })

  it('sin nada cargado en el semestre, usa el sueldo fijo', () => {
    const sinCargar: Empleado = { ...jornalero, brutoPorMes: {} }
    expect(mejorBrutoDelSemestre(sinCargar, '2026-12')).toBe(400000)
  })

  it('el aguinaldo es la mitad de esa mejor remuneración', () => {
    expect(calcularAguinaldo([jornalero], '2026-12').totalBruto).toBe(450000)
  })

  it('sin mes se comporta como antes, sobre el sueldo fijo', () => {
    expect(calcularAguinaldo([jornalero]).totalBruto).toBe(200000)
  })
})

// ---------------------------------------------------------------------------
// Cuentas corrientes: las notas de crédito bajan el saldo de la cuenta
// ---------------------------------------------------------------------------

describe('agruparCuentaCorriente con notas de crédito', () => {
  const fac = (p: Partial<Factura> & Pick<Factura, 'id' | 'monto' | 'fecha'>) =>
    factura({ tipo: 'emitida', contraparte: 'Metalúrgica Sur', ...p })
  const nota = (p: Partial<Factura> & Pick<Factura, 'id' | 'monto' | 'fecha'>) =>
    fac({ tipoComprobante: 'nota_credito', ...p })
  const agrupar = (facturas: Factura[], pagos: Pago[] = []) =>
    agruparCuentaCorriente(facturas, pagos, [], [], 'emitida')

  it('una factura con su nota de crédito por el mismo importe deja la cuenta en cero', () => {
    const r = agrupar([
      fac({ id: 'f1', monto: 100_000, fecha: '2026-11-01' }),
      nota({ id: 'n1', monto: 100_000, fecha: '2026-11-05', comprobanteAsociadoId: 'f1' }),
    ])
    expect(r).toEqual([])
  })

  it('una nota parcial deja vivo solo lo que no anuló', () => {
    const [c] = agrupar([
      fac({ id: 'f1', monto: 100_000, fecha: '2026-11-01' }),
      nota({ id: 'n1', monto: 30_000, fecha: '2026-11-05', comprobanteAsociadoId: 'f1' }),
    ])
    expect(c.saldo).toBe(70_000)
    expect(c.facturas[0].montoAcreditado).toBe(30_000)
    expect(c.totalAcreditado).toBe(30_000)
  })

  it('una nota sin factura asociada se imputa a la más vieja', () => {
    const [c] = agrupar([
      fac({ id: 'vieja', monto: 50_000, fecha: '2026-10-01' }),
      fac({ id: 'nueva', monto: 50_000, fecha: '2026-11-01' }),
      nota({ id: 'n1', monto: 50_000, fecha: '2026-11-10' }),
    ])
    expect(c.saldo).toBe(50_000)
    expect(c.facturas.map((f) => f.id)).toEqual(['nueva'])
  })

  it('lo que sobra de una nota más grande que la factura queda como crédito a favor', () => {
    const [c] = agrupar([
      fac({ id: 'f1', monto: 40_000, fecha: '2026-11-01' }),
      nota({ id: 'n1', monto: 100_000, fecha: '2026-11-05', comprobanteAsociadoId: 'f1' }),
    ])
    expect(c.creditoSinAplicar).toBe(60_000)
    expect(c.saldo).toBe(-60_000)
    expect(c.facturas).toEqual([])
    expect(c.canceladasPorNota.map((f) => f.id)).toEqual(['f1'])
  })

  it('la nota se aplica sobre lo que queda después de los pagos, no sobre el monto original', () => {
    const [c] = agrupar(
      [
        fac({ id: 'f1', monto: 100_000, fecha: '2026-11-01' }),
        nota({ id: 'n1', monto: 50_000, fecha: '2026-11-20', comprobanteAsociadoId: 'f1' }),
      ],
      [{ id: 'p1', facturaId: 'f1', monto: 80_000, fecha: '2026-11-10' }],
    )
    // Pagó 80.000 de 100.000: la nota de 50.000 tapa los 20.000 que faltaban y los otros
    // 30.000 quedan a favor del cliente.
    expect(c.creditoSinAplicar).toBe(30_000)
    expect(c.saldo).toBe(-30_000)
  })

  it('no mezcla la cuenta de proveedores con la de clientes', () => {
    const r = agrupar([
      fac({ id: 'f1', monto: 100_000, fecha: '2026-11-01' }),
      nota({ id: 'n1', monto: 100_000, fecha: '2026-11-05', tipo: 'recibida' }),
    ])
    expect(r[0].saldo).toBe(100_000)
  })

  it('la nota de débito suma al saldo y se cobra como una factura más', () => {
    const [c] = agrupar([
      fac({ id: 'f1', monto: 100_000, fecha: '2026-11-01' }),
      fac({ id: 'nd', monto: 5_000, fecha: '2026-11-05', tipoComprobante: 'nota_debito' }),
    ])
    expect(c.saldo).toBe(105_000)
    expect(c.facturas.map((f) => f.id)).toEqual(['f1', 'nd'])
  })

  it('a la nota de débito se le imputa un pago parcial como a cualquier comprobante', () => {
    const [c] = agrupar(
      [fac({ id: 'nd', monto: 5_000, fecha: '2026-11-05', tipoComprobante: 'nota_debito' })],
      [{ id: 'p1', facturaId: 'nd', monto: 2_000, fecha: '2026-11-10' }],
    )
    expect(c.saldo).toBe(3_000)
  })

  it('una nota de crédito puede anular una nota de débito', () => {
    const r = agrupar([
      fac({ id: 'nd', monto: 5_000, fecha: '2026-11-05', tipoComprobante: 'nota_debito' }),
      nota({ id: 'n1', monto: 5_000, fecha: '2026-11-20', comprobanteAsociadoId: 'nd' }),
    ])
    expect(r).toEqual([])
  })

  it('el FIFO toma el comprobante más viejo, sea factura o nota de débito', () => {
    const [c] = agrupar([
      fac({ id: 'nd', monto: 5_000, fecha: '2026-10-01', tipoComprobante: 'nota_debito' }),
      fac({ id: 'f1', monto: 100_000, fecha: '2026-11-01' }),
      nota({ id: 'n1', monto: 5_000, fecha: '2026-11-20' }),
    ])
    expect(c.facturas.map((f) => f.id)).toEqual(['f1'])
    expect(c.saldo).toBe(100_000)
  })
})

import type { CasaDolar } from './cotizaciones'
import type { Anticipo, Bien, Cheque, ClasificacionesProveedores, CuentaBancaria, DatosEmisorFiscal, Deuda, Empleado, Factura, IngresosBrutosManualMes, IvaManualMes, MovimientoBancario, MovimientoDiario, MovimientoStock, MovimientoTesoreria, Pago, Producto, RemitoPresupuesto, Sector } from './cfo'
import type { DatosMonotributo } from './monotributo'
import type { FotoMensual } from './historialMensual'

export interface NegocioData {
  ingresos: number
  meses: number
  montos: Record<string, number>
  cuentas: CuentaBancaria[]
  deudas: Deuda[]
  /** Patrimonio / bienes realizables ante un quiebre de caja — ver calcularRunwayExtendido. */
  bienes: Bien[]
  /** Ediciones manuales de "Real" por mes ("YYYY-MM") y categoría — lo que no está acá pero sí
   * hay facturas clasificadas, se completa solo (ver calcularRealEfectivoPorMes). */
  realManualPorMes: Record<string, Record<string, number>>
  /** Ediciones manuales de las ventas reales por mes ("YYYY-MM") — lo que no está acá se completa
   * solo con las facturas emitidas de ese mes (ver calcularDesvioVentas). */
  ventasManualPorMes: Record<string, number>
  facturas: Factura[]
  clasificaciones: ClasificacionesProveedores
  /** Clientes agregados a mano en la solapa Clientes, sin factura todavía — ver listarClientes. */
  clientesManual: string[]
  cheques: Cheque[]
  /** Pagos parciales imputados desde Cuentas corrientes — ver agruparCuentaCorriente. */
  pagos: Pago[]
  /** Remitos/presupuestos de trabajos todavía sin facturar — ver listarRemitosPendientes. */
  remitos: RemitoPresupuesto[]
  /** Divisiones/centros de costo del negocio, asignables a cada remito — ver calcularMargenPorSector. */
  sectores: Sector[]
  /** Nómina de empleados — ver calcularNominaTotal. */
  empleados: Empleado[]
  /** Datos del emisor y avance del circuito de habilitación ante ARCA. El token de emisión NO se
   * guarda acá: es una credencial y esto va a localStorage. */
  datosEmisorFiscal: DatosEmisorFiscal
  /** Anticipos cobrados/pagados contra un remito o presupuesto — ver calcularSaldoRemito. */
  anticipos: Anticipo[]
  /** Catálogo de productos de Stock — ver calcularValorInventario. */
  productos: Producto[]
  /** Historial de movimientos de stock (entrada/salida/ajuste) — ver aplicarMovimientoStock. */
  movimientosStock: MovimientoStock[]
  /** Movimientos de caja/cuenta bancaria (Tesorería) — ver aplicarMovimientoTesoreria. */
  movimientosTesoreria: MovimientoTesoreria[]
  /** Filas importadas de extractos bancarios, para conciliar contra Tesorería — ver
   * calcularResumenConciliacion. */
  movimientosBancarios: MovimientoBancario[]
  /** Ediciones manuales de la Posición de IVA por mes — ver calcularPosicionIvaPorMes. */
  ivaManualPorMes: Record<string, IvaManualMes>
  /** Ediciones manuales de la Posición de Ingresos Brutos por mes — ver calcularPosicionIngresosBrutosPorMes. */
  ingresosBrutosManualPorMes: Record<string, IngresosBrutosManualMes>
  /** Carga diaria simple de ingresos y gastos (Básico) — ver calcularResumenMovimientosDiarios. */
  movimientosDiarios: MovimientoDiario[]
  /** Parámetros del monotributo que no salen de los comprobantes (alquiler, energía, superficie)
   * y la actividad — ver encuadrar en monotributo.ts. */
  monotributo?: DatosMonotributo
  tasaCrecimiento: number
  nombreNegocio: string
  /** La foto de los indicadores, mes a mes — ver historialMensual.ts. Es lo que permite comparar
   * contra el mes pasado indicadores que, por sí solos, son una foto de hoy. */
  historialMensual?: FotoMensual[]
  /** Qué dólar usa el sistema para convertir a pesos lo que esté en dólares, y el tipo de cambio
   * fijado a mano si lo hay — ver cotizaciones.ts. Sin valor: MEP y el del día. */
  cotizacionConfig?: { casa: CasaDolar; manual?: { compra: number; venta: number } | null }
  /** La meta de días de cobro de cada sector, por id — ver plazoDeCobro.ts. Un sector sin meta
   * simplemente no se evalúa. */
  objetivosDePlazo?: Record<string, number>
  /** Instante (Date.now()) de la última edición — para no dejar que una carga de la nube, más
   * vieja porque el guardado en Firestore está debounceado, pise una edición local más reciente
   * que todavía no llegó a viajar (ver el efecto de carga en EmpresasPage). Es la última EDICIÓN,
   * no el momento en que se abrió la app: si se recalculara al abrir, cualquier dispositivo se
   * declararía más nuevo que la nube y descartaría lo que se cargó en otra computadora. */
  actualizadoEn?: number
}

/**
 * Si este snapshot tiene algo cargado de verdad. Se usa como red de seguridad al sincronizar: un
 * dispositivo vacío nunca puede imponerse sobre datos que sí están en la nube, por más que los
 * relojes digan que es más nuevo. Los números sueltos (ingresos estimados, tasa) no cuentan: el
 * formulario los trae con valores por defecto aunque no se haya cargado nada.
 */
export function negocioDataTieneCarga(d: Partial<NegocioData> | null | undefined): boolean {
  if (!d) return false
  const listas = [
    d.facturas, d.cuentas, d.deudas, d.bienes, d.cheques, d.pagos, d.remitos, d.sectores,
    d.empleados, d.anticipos, d.productos, d.movimientosStock, d.movimientosTesoreria,
    d.movimientosBancarios, d.movimientosDiarios, d.clientesManual,
  ]
  return listas.some((l) => (l?.length ?? 0) > 0)
}

/** El nombre del negocio en forma de nombre de archivo: sin acentos, sin espacios ni símbolos.
 * Lo usan la descarga del backup y la copia en Drive, para que los dos archivos se llamen igual. */
export function slugNegocio(nombreNegocio: string): string {
  return nombreNegocio
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

const STORAGE_KEY = 'compara-prestamos.negocio-empresa'

export function cargarNegocioData(): Partial<NegocioData> | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    return typeof parsed === 'object' && parsed !== null ? parsed : null
  } catch {
    return null
  }
}

export function guardarNegocioData(data: NegocioData) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data))
  } catch {
    // localStorage no disponible (modo privado, etc.) — se ignora silenciosamente
  }
}

/** Borra la copia local — se usa al cerrar sesión, para que el próximo usuario en este
 * mismo navegador no vea (ni un instante) los datos del anterior mientras carga Firestore. */
export function borrarNegocioDataLocal() {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    // se ignora
  }
}

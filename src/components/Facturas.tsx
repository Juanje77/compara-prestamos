import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, FileDown, FileSpreadsheet, FileUp, Pencil, ScanBarcode, Search, Trash2 } from 'lucide-react'
import { CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type {
  CuentaBancaria,
  DatosEmisorFiscal,
  DatosReceptor,
  Factura,
  LineaProducto,
  Pago,
  Producto,
  RemitoPresupuesto,
  ResultadoEmision,
  Sector,
  TendenciaMensual,
  TipoComprobante,
  TipoFactura,
} from '../lib/cfo'
import {
  MEDIOS_PAGO_LABEL,
  agregarProductoALineas,
  buscarProductoPorCodigo,
  calcularAgingCuentas,
  calcularDSOyDPO,
  calcularMargenBrutoTotal,
  calcularMontoDesdeLineas,
  calcularRanking,
  calcularTendenciaAnual,
  aniosConComprobantes,
  facturasDelAnio,
  ivaConSigno,
  montoConSigno,
  montoNetoConSigno,
  sumarDias,
  type MedioPago,
} from '../lib/cfo'
import { importarComprobantesArca, quitarDuplicados } from '../lib/arcaImport'
import { candidatasParaNota } from '../lib/vincularNotas'
import { calcularPlazoDeCobro, type ObjetivosDePlazo } from '../lib/plazoDeCobro'
import { PlazoDeCobro } from './PlazoDeCobro'
import { asignarSectorHabitual, sectorHabitualDe } from '../lib/sectorHabitual'
import { formatoImporte, formatoMoneda, formatoPorcentaje } from '../lib/finance'
import type { Moneda } from '../lib/cotizaciones'
import { InputMoneda } from './InputMoneda'
import { InfoTooltip } from './InfoTooltip'
import { identificarComprobante } from '../lib/facturacionElectronica'
import { EmitirComprobante } from './EmitirComprobante'
import { NuevaNota } from './NuevaNota'
import { IconButton } from './IconButton'
import { Card } from './Card'
import { Button } from './Button'

interface Props {
  facturas: Factura[]
  /** Texto con el que arranca el buscador del listado. Lo usa el lápiz de Cobranzas y pagos: al
   * traer a alguien hasta acá para corregir una factura puntual, dejarle el listado ya filtrado
   * por esa contraparte le ahorra buscarla entre todas. */
  busquedaInicial?: string
  pagos?: Pago[]
  /** Solo se pasa con el plan Full — habilita elegir con qué cuenta se cobró/pagó cada factura. */
  cuentas?: CuentaBancaria[]
  /** Con qué cuenta quedó registrado el cobro/pago de cada factura, por id — ver cuentaPorFactura. */
  cuentaPorFactura?: Record<string, string>
  /** Sectores (divisiones/centros de costo) creados en Márgenes por sector, para asignar cada
   * comprobante a uno al cargarlo — ver calcularMargenPorSector. */
  sectores?: Sector[]
  /** Remitos ya facturados: dicen cuándo se entregó cada trabajo — ver plazoDeCobro.ts. */
  remitos?: RemitoPresupuesto[]
  /** Las metas de días de cobro por sector, y cómo cambiarlas. */
  objetivosDePlazo?: ObjetivosDePlazo
  onCambiarObjetivoDePlazo?: (sectorId: string, dias: number | undefined) => void
  /** Catálogo de Stock, para armar líneas de producto/servicio al facturar directo sin pasar por
   * un remito — ver generarMovimientosDeFactura. Solo llega poblado en el plan Full. */
  productos?: Producto[]
  onAgregar: (factura: Omit<Factura, 'id'>) => void
  onImportarVarias: (facturas: Omit<Factura, 'id'>[]) => void
  /** Corregir a mano a qué factura corrige una nota de crédito. La vinculación automática es una
   * inferencia sobre un dato que ARCA no exporta: tiene que poder arreglarse. */
  onVincularNota?: (notaId: string, facturaId: string | undefined) => void
  /** Vincular de una vez todas las notas de crédito que quedaron sueltas. */
  onVincularNotasPendientes?: () => number
  onCambiar: (
    id: string,
    cambios: Partial<
      Pick<
        Factura,
        | 'fechaEstimadaCobroPago'
        | 'cumplido'
        | 'medioPago'
        | 'sectorId'
        | 'contraparte'
        | 'monto'
        | 'iva'
        | 'fecha'
        | 'numero'
      >
    > & { cuentaId?: string },
  ) => void
  onEliminar: (id: string) => void
  /** Solo con el plan Full y el circuito de ARCA habilitado — permite emitir el comprobante. */
  emisorFiscal?: DatosEmisorFiscal
  onEmitida?: (id: string, receptor: DatosReceptor, emision: ResultadoEmision) => void
  onVaciar: () => void
  onExportarContador: () => Promise<void>
  onDescargarInforme: () => void
}

const TIPO_COMPROBANTE_LABEL: Record<TipoComprobante, string> = {
  factura: 'Factura',
  nota_credito: 'Nota de Crédito',
  nota_debito: 'Nota de Débito',
}

const campoEdicion = {
  borderColor: 'var(--border)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
}

function mesLegible(mes: string): string {
  const [anio, m] = mes.split('-')
  const fecha = new Date(Number(anio), Number(m) - 1, 1)
  return fecha.toLocaleDateString('es-AR', { month: 'short', year: 'numeric' })
}

const COLORES_RANKING = [
  'var(--series-blue)',
  'var(--series-2)',
  'var(--series-3)',
  'var(--series-4)',
  'var(--series-5)',
]

function RankingTooltip({ active, payload }: { active?: boolean; payload?: { name: string; value: number }[] }) {
  if (!active || !payload || payload.length === 0) return null
  return (
    <div
      className="rounded-lg border px-3 py-2 text-sm shadow-lg"
      style={{ background: 'var(--surface-1)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
    >
      <p className="font-semibold">{payload[0].name}</p>
      <p className="tabular" style={{ color: 'var(--text-secondary)' }}>
        {formatoMoneda(payload[0].value)}
      </p>
    </div>
  )
}

function EvolucionTooltip({ active, payload }: { active?: boolean; payload?: { payload: TendenciaMensual }[] }) {
  if (!active || !payload || payload.length === 0) return null
  const r = payload[0].payload
  return (
    <div
      className="rounded-lg border px-3 py-2 text-sm shadow-lg"
      style={{ background: 'var(--surface-1)', borderColor: 'var(--border)', color: 'var(--text-primary)' }}
    >
      <p className="mb-1 font-semibold capitalize">{mesLegible(r.mes)}</p>
      {/* El color lo lleva el puntito, no el texto: un renglón entero pintado del color de la
          serie se lee peor y, en el azul claro o el naranja, encima pierde contraste. */}
      <p className="tabular flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
        <span className="h-2 w-2 rounded-full" style={{ background: 'var(--series-blue)' }} />
        Ventas: {formatoMoneda(r.ventasNetas)}
      </p>
      <p className="tabular flex items-center gap-1.5" style={{ color: 'var(--text-secondary)' }}>
        <span className="h-2 w-2 rounded-full" style={{ background: 'var(--series-2)' }} />
        Compras: {formatoMoneda(r.comprasNetas)}
      </p>
    </div>
  )
}

function BotonExportarContador({ onExportar }: { onExportar: Props['onExportarContador'] }) {
  const [exportando, setExportando] = useState(false)

  async function handleClick() {
    setExportando(true)
    try {
      await onExportar()
    } finally {
      setExportando(false)
    }
  }

  return (
    <button
      onClick={handleClick}
      disabled={exportando}
      className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-medium disabled:opacity-60"
      style={{ borderColor: 'var(--series-blue)', color: 'var(--series-blue)' }}
    >
      <FileSpreadsheet size={14} aria-hidden="true" /> {exportando ? 'Exportando…' : 'Exportar para el contador'}
    </button>
  )
}

export function Facturas({ facturas, busquedaInicial, pagos = [], cuentas, cuentaPorFactura = {}, sectores = [], remitos = [], objetivosDePlazo = {}, onCambiarObjetivoDePlazo, productos = [], onAgregar, onImportarVarias, onVincularNota, onVincularNotasPendientes, onCambiar, onEliminar, emisorFiscal, onEmitida, onVaciar, onExportarContador, onDescargarInforme }: Props) {
  const [facturaAEmitir, setFacturaAEmitir] = useState<Factura | null>(null)
  const [facturaANotear, setFacturaANotear] = useState<Factura | null>(null)
  const [tipo, setTipo] = useState<TipoFactura>('emitida')
  const [tipoComprobante, setTipoComprobante] = useState<TipoComprobante>('factura')
  const [esInterna, setEsInterna] = useState(false)
  const [contraparte, setContraparte] = useState('')
  const [monto, setMonto] = useState(0)
  const [moneda, setMoneda] = useState<Moneda>('ARS')
  const [iva, setIva] = useState(0)
  const [fecha, setFecha] = useState(() => new Date().toISOString().slice(0, 10))
  const [cuotas, setCuotas] = useState('1')
  const [sectorId, setSectorId] = useState('')
  /** Si la persona eligió el sector a mano en esta carga. Mientras no lo haga, el sector sigue a
   * la contraparte; apenas lo toca, manda ella y no se le vuelve a cambiar abajo de la mano. */
  const [sectorElegidoAMano, setSectorElegidoAMano] = useState(false)
  const [lineas, setLineas] = useState<LineaProducto[]>([])
  const [codigoEscaneado, setCodigoEscaneado] = useState('')
  const [avisoEscaneo, setAvisoEscaneo] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [tipoLinea, setTipoLinea] = useState<'producto' | 'otro'>('producto')
  const [productoElegido, setProductoElegido] = useState('')
  const [descripcionLinea, setDescripcionLinea] = useState('')
  const [cantidadLinea, setCantidadLinea] = useState(0)
  const [precioLinea, setPrecioLinea] = useState(0)
  const [filtro, setFiltro] = useState<'todas' | TipoFactura>('todas')
  const [busqueda, setBusqueda] = useState(busquedaInicial ?? '')
  const [importando, setImportando] = useState(false)
  const [mensajeImport, setMensajeImport] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [plazoDias, setPlazoDias] = useState(30)
  /** Qué comprobante se está corrigiendo, y con qué valores provisorios. */
  const [editando, setEditando] = useState<{
    id: string
    contraparte: string
    monto: number
    iva: number
    fecha: string
    numero: string
  } | null>(null)

  function abrirEdicion(f: Factura) {
    setEditando({
      id: f.id,
      contraparte: f.contraparte,
      monto: f.monto,
      iva: f.iva ?? 0,
      fecha: f.fecha,
      numero: f.numero ?? '',
    })
  }

  function guardarEdicion() {
    if (!editando) return
    if (!editando.contraparte.trim() || editando.monto <= 0 || !editando.fecha) return
    onCambiar(editando.id, {
      contraparte: editando.contraparte.trim(),
      monto: editando.monto,
      // Un IVA en cero se guarda como "sin IVA discriminado", que es lo que significa: así una
      // factura de monotributo no queda con un 0 que después se suma como crédito fiscal.
      iva: editando.iva > 0 ? editando.iva : undefined,
      fecha: editando.fecha,
      numero: editando.numero.trim() || undefined,
    })
    setEditando(null)
  }

  // El resumen mira un año calendario exacto, no todo lo cargado. "El período" sin fecha de corte
  // crecía con cada comprobante: el margen del año pasado se mezclaba con el de este y dos años
  // nunca se podían comparar. El listado de abajo, en cambio, sigue mostrando todo — buscar una
  // factura vieja es otra cosa que medir un año.
  const aniosDisponibles = useMemo(() => aniosConComprobantes(facturas), [facturas])
  const [anio, setAnio] = useState(() => new Date().getFullYear())
  // Si el año elegido deja de existir (se borraron esos comprobantes, o se importó un archivo de
  // otros años), se cae al más reciente en vez de mostrar un año vacío sin explicación.
  const anioElegido = aniosDisponibles.includes(anio) ? anio : (aniosDisponibles[0] ?? anio)
  const facturasAnio = useMemo(() => facturasDelAnio(facturas, anioElegido), [facturas, anioElegido])

  const resumenMensual = useMemo(() => calcularTendenciaAnual(facturas, anioElegido), [facturas, anioElegido])
  const rankingClientes = useMemo(() => calcularRanking(facturasAnio, 'emitida'), [facturasAnio])
  const rankingProveedores = useMemo(() => calcularRanking(facturasAnio, 'recibida'), [facturasAnio])
  const margenTotal = useMemo(() => calcularMargenBrutoTotal(facturasAnio), [facturasAnio])
  // Cobro y pago salen de TODO lo cargado a propósito: miden lo que está pendiente hoy, y lo que
  // quedó sin cobrar de un año anterior sigue sin cobrarse hoy. Acotarlos al año lo escondería.
  const indicadoresCobroPago = useMemo(() => calcularDSOyDPO(facturas, pagos), [facturas, pagos])
  const aging = useMemo(() => calcularAgingCuentas(facturas, pagos), [facturas, pagos])
  const ivaTotales = useMemo(() => {
    let netoVentas = 0
    let ivaVentas = 0
    let netoCompras = 0
    let ivaCompras = 0
    for (const f of facturasAnio) {
      if (f.tipo === 'emitida') {
        netoVentas += montoNetoConSigno(f)
        ivaVentas += ivaConSigno(f)
      } else {
        netoCompras += montoNetoConSigno(f)
        ivaCompras += ivaConSigno(f)
      }
    }
    return { netoVentas, ivaVentas, netoCompras, ivaCompras }
  }, [facturasAnio])

  // Si llegan con una búsqueda nueva desde otra pantalla, se aplica aunque el componente ya
  // estuviera montado: sin esto, volver a tocar el lápiz por otra factura no haría nada.
  useEffect(() => {
    if (busquedaInicial !== undefined) setBusqueda(busquedaInicial)
  }, [busquedaInicial])

  const busquedaNormalizada = busqueda.trim().toLowerCase()
  const listado = facturas
    .filter((f) => filtro === 'todas' || f.tipo === filtro)
    .filter(
      (f) =>
        !busquedaNormalizada ||
        f.contraparte.toLowerCase().includes(busquedaNormalizada) ||
        (f.numero ?? '').toLowerCase().includes(busquedaNormalizada),
    )
    .sort((a, b) => b.fecha.localeCompare(a.fecha))

  const puedeElegirProducto = productos.length > 0
  const montoDesdeLineas = lineas.length > 0 ? calcularMontoDesdeLineas(lineas) : null

  function handleElegirProducto(id: string) {
    setProductoElegido(id)
    const producto = productos.find((p) => p.id === id)
    if (producto) setPrecioLinea((tipo === 'emitida' ? producto.precioVenta : producto.costoUnitario) ?? 0)
  }

  /** El lector de código de barras se comporta como un teclado: escribe el código y manda Enter.
   * Acá se resuelve ese Enter — se busca el producto, se suma la línea y el campo queda vacío y
   * enfocado para el siguiente escaneo, sin tocar el mouse. */
  function handleEscanear() {
    const codigo = codigoEscaneado.trim()
    if (!codigo) return
    setCodigoEscaneado('')
    const producto = buscarProductoPorCodigo(productos, codigo)
    if (!producto) {
      setAvisoEscaneo({ tipo: 'error', texto: `No hay ningún producto con el código ${codigo} en tu lista de precios.` })
      return
    }
    const precio = (tipo === 'emitida' ? producto.precioVenta : producto.costoUnitario) ?? 0
    setLineas((prev) => agregarProductoALineas(prev, producto, precio))
    setAvisoEscaneo({ tipo: 'ok', texto: `${producto.nombre} — ${formatoMoneda(precio)}` })
  }

  function limpiarFormularioLinea() {
    setProductoElegido('')
    setDescripcionLinea('')
    setCantidadLinea(0)
    setPrecioLinea(0)
  }

  function handleAgregarLinea() {
    if (cantidadLinea <= 0) return
    if (tipoLinea === 'producto' && puedeElegirProducto) {
      if (!productoElegido) return
      setLineas((prev) => [...prev, { productoId: productoElegido, cantidad: cantidadLinea, precioUnitario: precioLinea }])
    } else {
      if (!descripcionLinea.trim()) return
      setLineas((prev) => [...prev, { descripcion: descripcionLinea.trim(), cantidad: cantidadLinea, precioUnitario: precioLinea }])
    }
    limpiarFormularioLinea()
  }

  function handleEliminarLinea(index: number) {
    setLineas((prev) => prev.filter((_, i) => i !== index))
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    const cuotasNum = Math.max(1, Math.round(Number(cuotas) || 1))
    const montoFinal = montoDesdeLineas ?? monto
    if (!contraparte.trim() || !montoFinal || montoFinal <= 0 || !fecha) return
    onAgregar({
      tipo,
      tipoComprobante,
      contraparte: contraparte.trim(),
      monto: montoFinal,
      // Solo se guarda si es dólares: un comprobante en pesos queda igual a los que ya existen.
      ...(moneda === 'USD' ? { moneda } : {}),
      fecha,
      fechaEstimadaCobroPago: sumarDias(fecha, plazoDias),
      cumplido: false,
      cuotas: cuotasNum > 1 ? cuotasNum : undefined,
      iva: iva > 0 ? iva : undefined,
      sectorId: sectorId || undefined,
      lineas: lineas.length > 0 ? lineas : undefined,
      esInterna: esInterna || undefined,
    })
    setContraparte('')
    setMonto(0)
    setMoneda('ARS')
    setIva(0)
    setCuotas('1')
    setSectorId('')
    setSectorElegidoAMano(false)
    setLineas([])
    setEsInterna(false)
    setAvisoEscaneo(null)
  }

  /** Notas de crédito sin factura asociada. Son las que se pueden intentar vincular de una. */
  /** Días entre la entrega y el cobro, abierto por sector y por cliente — ver plazoDeCobro.ts. */
  const plazoDeCobro = useMemo(
    () => calcularPlazoDeCobro(facturas, pagos, sectores, remitos, undefined, objetivosDePlazo),
    [facturas, pagos, sectores, remitos, objetivosDePlazo],
  )

  const notasSueltas = facturas.filter((f) => f.tipoComprobante === 'nota_credito' && !f.comprobanteAsociadoId).length

  function handleVaciar() {
    if (facturas.length === 0) return
    if (!window.confirm('¿Borrar todos los comprobantes cargados? No se puede deshacer.')) return
    onVaciar()
  }

  async function handleImportarArca(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    const inputEl = e.target
    if (!file) return
    setMensajeImport(null)
    setImportando(true)
    try {
      const { facturas: importadas, omitidas } = await importarComprobantesArca(file, plazoDias)
      // Lo que ya está cargado no se vuelve a agregar: subir dos veces el mismo archivo de ARCA
      // es fácil de hacer y, sin este filtro, deja todo al doble sin que nada falle.
      const { nuevos, duplicados } = quitarDuplicados(importadas, facturas)
      // Al mismo proveedor casi siempre le corresponde el mismo sector. Clasificar doscientos
      // comprobantes a mano no lo hace nadie, y sin sector Márgenes por sector no dice nada.
      const { comprobantes, clasificados } = asignarSectorHabitual(nuevos, facturas)

      if (importadas.length === 0) {
        setMensajeImport({ tipo: 'error', texto: 'No se encontraron comprobantes válidos para importar en el archivo.' })
      } else if (nuevos.length === 0) {
        setMensajeImport({
          tipo: 'ok',
          texto: `Los ${duplicados} comprobante(s) del archivo ya estaban cargados: no se agregó ninguno.`,
        })
      } else {
        onImportarVarias(comprobantes)
        const partes = [`Se importaron ${nuevos.length} comprobante(s)`]
        if (clasificados > 0) partes.push(`${clasificados} quedaron asignados al sector de siempre de esa contraparte`)
        if (duplicados > 0) partes.push(`${duplicados} ya estaban cargados y se saltearon`)
        if (omitidas > 0) partes.push(`${omitidas} fila(s) se omitieron por datos inválidos o tipo no reconocido`)
        setMensajeImport({ tipo: 'ok', texto: `${partes.join('. ')}.` })
      }
    } catch (err) {
      setMensajeImport({ tipo: 'error', texto: err instanceof Error ? err.message : 'No se pudo leer el archivo.' })
    } finally {
      setImportando(false)
      inputEl.value = ''
    }
  }

  return (
    <div className="space-y-6">
      <Card as="section">
        <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
            Comprobantes
          </h2>
          {facturas.length > 0 && (
            <div className="flex shrink-0 flex-wrap gap-2">
              {/* Las notas que ya estaban cargadas no se vinculan solas: al importar se vinculan
                  las que haya, pero si uno no vuelve a importar quedarían sueltas para siempre. */}
              {onVincularNotasPendientes && notasSueltas > 0 && (
                <button
                  onClick={() => {
                    const n = onVincularNotasPendientes()
                    setMensajeImport({
                      tipo: 'ok',
                      texto:
                        n === 0
                          ? 'No se pudo deducir la factura de ninguna de las notas sueltas. Elegila a mano en cada una.'
                          : `Se vincularon ${n} nota(s) de crédito. Revisá que estén bien: la factura se deduce, ARCA no la informa.`,
                    })
                  }}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-medium"
                  style={{ borderColor: 'var(--status-warning)', color: 'var(--status-warning)' }}
                >
                  Vincular {notasSueltas} nota(s) de crédito
                </button>
              )}
              <BotonExportarContador onExportar={onExportarContador} />
              <button
                onClick={onDescargarInforme}
                className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-4 py-1.5 text-xs font-medium"
                style={{ borderColor: 'var(--series-blue)', color: 'var(--series-blue)' }}
              >
                <FileDown size={14} aria-hidden="true" /> Descargar informe en PDF
              </button>
            </div>
          )}
        </div>
        <p className="mb-4 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Ventas y compras netas, margen bruto y calidad de tu facturación a partir de facturas, notas de
          crédito y notas de débito. Lo que quede pendiente de cobrar o pagar (no tildado como cobrada/pagada)
          aparece automáticamente organizado por semana en "Cobranzas y pagos".
        </p>

        <div
          className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border p-3"
          style={{ borderColor: 'var(--border)' }}
        >
          <label
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium"
            style={{ borderColor: 'var(--series-blue)', color: 'var(--series-blue)' }}
          >
            <FileUp size={14} aria-hidden="true" /> {importando ? 'Importando…' : 'Importar desde ARCA'}
            <input type="file" accept=".xlsx,.xls" onChange={handleImportarArca} className="hidden" disabled={importando} />
          </label>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Aceptá el Excel de "Mis Comprobantes Emitidos" o "Recibidos" tal cual se descarga de ARCA. Lo
            que ya esté cargado no se duplica: se saltea y te avisa cuántos eran.
          </span>
          <label className="ml-auto flex shrink-0 items-center gap-2 text-xs" style={{ color: 'var(--text-muted)' }}>
            Cobro/pago estimado a
            <input
              type="number"
              min={0}
              value={plazoDias}
              onChange={(e) => setPlazoDias(Number(e.target.value))}
              className="tabular w-14 rounded-lg border px-2 py-1 text-sm"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
            />
            días
          </label>
        </div>

        {mensajeImport && (
          <p
            className="mb-4 rounded-lg border p-3 text-sm"
            style={{
              borderColor: mensajeImport.tipo === 'ok' ? 'var(--status-good-text)' : 'var(--status-critical)',
              color: mensajeImport.tipo === 'ok' ? 'var(--status-good-text)' : 'var(--status-critical)',
            }}
          >
            {mensajeImport.texto}
          </p>
        )}

        <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
          <select
            value={tipo}
            onChange={(e) => setTipo(e.target.value as TipoFactura)}
            className="shrink-0 rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          >
            <option value="emitida">Emitida (venta)</option>
            <option value="recibida">Recibida (compra)</option>
          </select>
          <select
            value={tipoComprobante}
            onChange={(e) => setTipoComprobante(e.target.value as TipoComprobante)}
            className="shrink-0 rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          >
            <option value="factura">Factura</option>
            <option value="nota_credito">Nota de Crédito</option>
            <option value="nota_debito">Nota de Débito</option>
          </select>
          <select
            value={esInterna ? 'interna' : 'arca'}
            onChange={(e) => setEsInterna(e.target.value === 'interna')}
            title="Para ARCA: un comprobante fiscal, que después se puede emitir con CAE. Interna: solo queda registrada acá, no tributa ni se puede emitir."
            className="shrink-0 rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          >
            <option value="arca">Para ARCA</option>
            <option value="interna">Interna (no tributa)</option>
          </select>
          <input
            type="text"
            placeholder="Cliente / proveedor"
            value={contraparte}
            onChange={(e) => {
              setContraparte(e.target.value)
              // Repetir el sector con el que ya se cargó a esta contraparte. No inventa una
              // clasificación: repite la que la persona ya hizo, que es justo el trabajo que
              // nadie quiere volver a hacer comprobante por comprobante.
              if (!sectorElegidoAMano) setSectorId(sectorHabitualDe(e.target.value, tipo, facturas) ?? '')
            }}
            className="min-w-[140px] flex-1 rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          />
          {sectores.length > 0 && (
            <select
              value={sectorId}
              onChange={(e) => {
                setSectorId(e.target.value)
                setSectorElegidoAMano(true)
              }}
              title={
                sectorId && !sectorElegidoAMano
                  ? 'Sector repetido del último comprobante de esta contraparte. Cambialo si no corresponde.'
                  : 'Sector al que asignar este comprobante (si no viene de un remito ya asignado)'
              }
              className="shrink-0 rounded-lg border px-3 py-1.5 text-sm"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
            >
              <option value="">Sin sector</option>
              {sectores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.nombre}
                </option>
              ))}
            </select>
          )}
          {montoDesdeLineas !== null ? (
            <div
              className="tabular flex w-28 shrink-0 items-center rounded-lg border px-3 py-1.5 text-sm font-semibold"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-2)', color: 'var(--text-primary)' }}
              title="Se calcula solo a partir de las líneas de producto"
            >
              {formatoMoneda(montoDesdeLineas)}
            </div>
          ) : (
            <InputMoneda
              placeholder="Monto"
              value={monto}
              onChange={setMonto}
              aria-label={moneda === 'USD' ? 'Monto en dólares' : 'Monto en pesos'}
              className="tabular w-28 shrink-0 rounded-lg border px-3 py-1.5 text-sm"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
            />
          )}
          {/* La moneda vale para el monto Y para el IVA: son partes del mismo comprobante. */}
          <select
            value={moneda}
            onChange={(e) => setMoneda(e.target.value as Moneda)}
            aria-label="Moneda del comprobante"
            className="shrink-0 rounded-lg border px-2 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          >
            <option value="ARS">$</option>
            <option value="USD">US$</option>
          </select>
          <InputMoneda
            placeholder="IVA"
            title="Monto de IVA incluido en el total (opcional)"
            value={iva}
            onChange={setIva}
            className="tabular w-24 shrink-0 rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          />
          <select
            title="Calcular el IVA a partir de una alícuota, sobre el monto total"
            defaultValue=""
            onChange={(e) => {
              const pct = Number(e.target.value)
              if (pct > 0 && monto > 0) setIva(Math.round(monto - monto / (1 + pct / 100)))
              e.target.value = ''
            }}
            className="shrink-0 rounded-lg border px-2 py-1.5 text-xs"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-muted)' }}
          >
            <option value="" disabled>
              % IVA
            </option>
            <option value="21">21%</option>
            <option value="10.5">10,5%</option>
            <option value="27">27%</option>
          </select>
          <input
            type="date"
            value={fecha}
            onChange={(e) => setFecha(e.target.value)}
            className="shrink-0 rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          />
          <input
            type="number"
            min={1}
            title="En cuántas cuotas mensuales se paga (1 = de contado)"
            placeholder="Cuotas"
            value={cuotas}
            onChange={(e) => setCuotas(e.target.value)}
            className="tabular w-20 shrink-0 rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          />
          <Button type="submit" variante="primario">
            Agregar
          </Button>
        </form>

        {puedeElegirProducto && (
          <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--gridline)' }}>
            <p className="mb-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              Líneas del comprobante <span style={{ color: 'var(--text-secondary)' }}>(opcional)</span> — elegí de
              tu lista de precios en vez de tipear el monto a mano. Solo los productos (no los servicios){' '}
              {tipo === 'emitida' ? 'descuentan' : 'suman'} stock al guardarse.
            </p>

            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="relative min-w-[220px] flex-1">
                <ScanBarcode
                  size={15}
                  className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2"
                  style={{ color: 'var(--text-muted)' }}
                  aria-hidden="true"
                />
                <input
                  type="text"
                  placeholder="Escaneá el código de barras"
                  value={codigoEscaneado}
                  onChange={(e) => setCodigoEscaneado(e.target.value)}
                  onKeyDown={(e) => {
                    // El Enter lo manda el lector al terminar de "tipear" el código. Se frena acá
                    // para que no se escape al formulario del comprobante.
                    if (e.key !== 'Enter') return
                    e.preventDefault()
                    handleEscanear()
                  }}
                  className="w-full rounded-lg border py-1.5 pr-3 pl-8 text-sm"
                  style={{ borderColor: 'var(--series-blue)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
                />
              </div>
              {avisoEscaneo ? (
                <span
                  className="text-xs"
                  style={{ color: avisoEscaneo.tipo === 'ok' ? 'var(--status-good-text)' : 'var(--status-critical)' }}
                >
                  {avisoEscaneo.texto}
                </span>
              ) : (
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                  Con el cursor acá, pasá el lector: cada producto se suma solo (y repetirlo suma cantidad).
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <select
                value={tipoLinea}
                onChange={(e) => {
                  setTipoLinea(e.target.value as 'producto' | 'otro')
                  limpiarFormularioLinea()
                }}
                className="shrink-0 rounded-lg border px-2 py-1.5 text-sm"
                style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
              >
                <option value="producto">De la lista de precios</option>
                <option value="otro">Otro concepto</option>
              </select>
              {tipoLinea === 'producto' ? (
                <select
                  value={productoElegido}
                  onChange={(e) => handleElegirProducto(e.target.value)}
                  className="min-w-[160px] flex-1 rounded-lg border px-2 py-1.5 text-sm"
                  style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
                >
                  <option value="">Elegir producto o servicio…</option>
                  {productos.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                      {!p.esServicio && ` (stock: ${p.stockActual})`}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="text"
                  placeholder="Descripción (ej: Flete, Instalación)"
                  value={descripcionLinea}
                  onChange={(e) => setDescripcionLinea(e.target.value)}
                  className="min-w-[160px] flex-1 rounded-lg border px-2 py-1.5 text-sm"
                  style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
                />
              )}
              <InputMoneda
                placeholder="Cantidad"
                value={cantidadLinea}
                onChange={setCantidadLinea}
                className="tabular w-24 shrink-0 rounded-lg border px-2 py-1.5 text-sm"
                style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
              />
              <InputMoneda
                placeholder="Precio unitario"
                value={precioLinea}
                onChange={setPrecioLinea}
                className="tabular w-32 shrink-0 rounded-lg border px-2 py-1.5 text-sm"
                style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
              />
              <button
                type="button"
                onClick={handleAgregarLinea}
                className="shrink-0 rounded-lg border px-3 py-1.5 text-sm font-semibold transition-opacity hover:opacity-90"
                style={{ borderColor: 'var(--series-blue)', color: 'var(--series-blue)' }}
              >
                Agregar línea
              </button>
            </div>

            {lineas.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm">
                {lineas.map((l, i) => {
                  const producto = l.productoId ? productos.find((p) => p.id === l.productoId) : undefined
                  return (
                    <li
                      key={i}
                      className="flex items-center gap-2 rounded-lg border px-2 py-1"
                      style={{ borderColor: 'var(--gridline)' }}
                    >
                      <span className="flex-1" style={{ color: 'var(--text-primary)' }}>
                        {producto?.nombre ?? l.descripcion ?? l.productoId}
                        {producto?.esServicio && (
                          <span
                            className="ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                            style={{ background: 'var(--gridline)', color: 'var(--text-muted)' }}
                          >
                            servicio
                          </span>
                        )}
                        {!l.productoId && (
                          <span
                            className="ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                            style={{ background: 'var(--gridline)', color: 'var(--text-muted)' }}
                          >
                            no mueve stock
                          </span>
                        )}
                      </span>
                      <span className="tabular shrink-0" style={{ color: 'var(--text-secondary)' }}>
                        {l.cantidad} × {formatoMoneda(l.precioUnitario)}
                      </span>
                      <span className="tabular shrink-0 font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {formatoMoneda(l.cantidad * l.precioUnitario)}
                      </span>
                      <IconButton icon={Trash2} onClick={() => handleEliminarLinea(i)} label="Quitar línea" className="shrink-0" />
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
        )}
      </Card>

      {facturas.length === 0 ? (
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
          Todavía no cargaste ni importaste comprobantes.
        </p>
      ) : (
        <>
          <section className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Resumen de {anioElegido}
              </h3>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Del 1 de enero al 31 de diciembre. El listado de comprobantes de más abajo sigue
                mostrando todos los años.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Año del resumen">
              {aniosDisponibles.map((a) => (
                <button
                  key={a}
                  type="button"
                  onClick={() => setAnio(a)}
                  aria-pressed={a === anioElegido}
                  className="tabular rounded-full border px-3 py-1 text-sm font-medium transition-colors"
                  style={
                    a === anioElegido
                      ? { background: 'var(--series-blue)', borderColor: 'var(--series-blue)', color: '#fff' }
                      : { borderColor: 'var(--border)', color: 'var(--text-secondary)', background: 'var(--surface-1)' }
                  }
                >
                  {a}
                </button>
              ))}
            </div>
          </section>

          <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Card padding="sm">
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Ventas netas de {anioElegido}
              </p>
              <p className="tabular text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                {formatoMoneda(margenTotal.ventasNetas)}
              </p>
              <p className="tabular mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                Neto: {formatoMoneda(ivaTotales.netoVentas)} · IVA (débito fiscal): {formatoMoneda(ivaTotales.ivaVentas)}
              </p>
            </Card>
            <Card padding="sm">
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Compras netas de {anioElegido}
              </p>
              <p className="tabular text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                {formatoMoneda(margenTotal.comprasNetas)}
              </p>
              <p className="tabular mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                Neto: {formatoMoneda(ivaTotales.netoCompras)} · IVA (crédito fiscal): {formatoMoneda(ivaTotales.ivaCompras)}
              </p>
            </Card>
            <Card padding="sm">
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Margen bruto de {anioElegido}
              </p>
              <p
                className="tabular text-lg font-semibold"
                style={{ color: margenTotal.margenBruto >= 0 ? 'var(--status-good-text)' : 'var(--status-critical)' }}
              >
                {formatoMoneda(margenTotal.margenBruto)} ({formatoPorcentaje(margenTotal.margenBrutoPct)})
              </p>
            </Card>
          </section>

          {margenTotal.margenBruto < 0 && (
            <p className="inline-flex items-start gap-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              En {anioElegido} compraste más de lo que facturaste. Esto no implica necesariamente un quiebre de
              caja: si cargaste esas compras con la cantidad de cuotas en las que las estás pagando, el
              Dashboard ya reparte el impacto real mes a mes en vez de contarlo todo de una vez — mirá el
              runway y la proyección de caja para tu situación real.
            </p>
          )}

          {indicadoresCobroPago.hayDatos && (
            <Card as="section">
              <h3 className="mb-1 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Indicadores de cobro y pago
              </h3>
              <p className="mb-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                Días promedio en base a lo que tenés pendiente hoy y tu facturación mensual habitual — lo que
                mira primero cualquier CFO para saber si estás financiando a tus clientes o financiándote con
                tus proveedores.
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <p className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                    DSO — días de cobro
                    <InfoTooltip texto="En promedio, cuántos días tarda tu negocio en cobrar lo que factura." />
                  </p>
                  <p className="tabular text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {indicadoresCobroPago.dso.toFixed(0)} días
                  </p>
                  <p className="tabular text-xs" style={{ color: 'var(--text-muted)' }}>
                    Pendiente de cobrar: {formatoMoneda(indicadoresCobroPago.cuentasPorCobrar)}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                    DPO — días de pago
                    <InfoTooltip texto="En promedio, cuántos días tardás en pagarle a tus proveedores." />
                  </p>
                  <p className="tabular text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                    {indicadoresCobroPago.dpo.toFixed(0)} días
                  </p>
                  <p className="tabular text-xs" style={{ color: 'var(--text-muted)' }}>
                    Pendiente de pagar: {formatoMoneda(indicadoresCobroPago.cuentasPorPagar)}
                  </p>
                </div>
                <div>
                  <p className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                    Ciclo de conversión de efectivo
                    <InfoTooltip texto="DSO menos DPO: cuántos días netos financiás vos a tus clientes (positivo) o te financiás con tus proveedores (negativo)." />
                  </p>
                  <p
                    className="tabular text-lg font-semibold"
                    style={{
                      color: indicadoresCobroPago.cicloConversionEfectivo <= 0 ? 'var(--status-good-text)' : 'var(--status-warning)',
                    }}
                  >
                    {indicadoresCobroPago.cicloConversionEfectivo >= 0 ? '+' : ''}
                    {indicadoresCobroPago.cicloConversionEfectivo.toFixed(0)} días
                  </p>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    {indicadoresCobroPago.cicloConversionEfectivo <= 0
                      ? 'Te financiás con tus proveedores'
                      : 'Estás financiando a tus clientes'}
                  </p>
                </div>
              </div>

              <div className="mt-5">
                {/* El DSO de arriba es el promedio de la empresa; esto es el mismo número abierto
                    por sector y por cliente, que es lo que señala dónde hay algo que hacer. */}
                <PlazoDeCobro
                  datos={plazoDeCobro}
                  haySectores={sectores.length > 0}
                  onCambiarObjetivo={onCambiarObjetivoDePlazo}
                />
              </div>

              <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
                <div>
                  <h4 className="mb-2 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Antigüedad de lo que falta cobrar
                  </h4>
                  <ul className="space-y-1.5">
                    {aging.cobrar.map((t) => (
                      <li key={t.etiqueta} className="flex items-center justify-between gap-2 text-xs">
                        <span style={{ color: t.etiqueta === 'Al día' ? 'var(--text-muted)' : 'var(--text-primary)' }}>
                          {t.etiqueta}
                          {t.cantidad > 0 && <span style={{ color: 'var(--text-muted)' }}> ({t.cantidad})</span>}
                        </span>
                        <span
                          className="tabular font-medium"
                          style={{ color: t.monto > 0 && t.etiqueta !== 'Al día' ? 'var(--status-warning)' : 'var(--text-secondary)' }}
                        >
                          {formatoMoneda(t.monto)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4 className="mb-2 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
                    Antigüedad de lo que falta pagar
                  </h4>
                  <ul className="space-y-1.5">
                    {aging.pagar.map((t) => (
                      <li key={t.etiqueta} className="flex items-center justify-between gap-2 text-xs">
                        <span style={{ color: t.etiqueta === 'Al día' ? 'var(--text-muted)' : 'var(--text-primary)' }}>
                          {t.etiqueta}
                          {t.cantidad > 0 && <span style={{ color: 'var(--text-muted)' }}> ({t.cantidad})</span>}
                        </span>
                        <span
                          className="tabular font-medium"
                          style={{ color: t.monto > 0 && t.etiqueta !== 'Al día' ? 'var(--status-warning)' : 'var(--text-secondary)' }}
                        >
                          {formatoMoneda(t.monto)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Card>
          )}

          <Card as="section">
            <h3 className="mb-1 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              Ventas y compras netas, mes a mes
            </h3>
            <p className="mb-3 text-xs" style={{ color: 'var(--text-muted)' }}>
              Los doce meses de {anioElegido}, incluso los que no tuvieron movimiento. Solo para ver la
              evolución — el margen bruto real (arriba) se calcula sobre el total del año, no mes a mes,
              porque una compra y la venta que genera no siempre caen en el mismo mes.
            </p>

            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={resumenMensual} margin={{ top: 8, right: 12, bottom: 8, left: 8 }}>
                <CartesianGrid stroke="var(--gridline)" strokeWidth={1} vertical={false} />
                <XAxis
                  dataKey="mes"
                  tickFormatter={mesLegible}
                  stroke="var(--axis)"
                  tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  axisLine={{ stroke: 'var(--gridline)' }}
                  tickLine={false}
                />
                {/* Un solo eje. Antes había un segundo a la derecha con el margen en porcentaje,
                    y dos escalas en un mismo gráfico inventan una correlación que no está en los
                    datos: la altura a la que queda la línea del margen depende de cómo se
                    alinearon las dos escalas, que es arbitrario. Además contradecía el texto de
                    acá arriba, que explica que un margen mes a mes no significa nada porque la
                    compra y la venta que genera no caen en el mismo mes. El margen del año está
                    en la tarjeta de arriba, bien calculado. */}
                <YAxis
                  tickFormatter={(v) => formatoMoneda(v)}
                  stroke="var(--axis)"
                  tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                  axisLine={{ stroke: 'var(--gridline)' }}
                  tickLine={false}
                  width={90}
                />
                <Tooltip content={<EvolucionTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {/* Rectas y no curvas: la curva dibuja valores entre dos meses que no existen —
                    con la mayoría de los meses en cero quedaban lomas que sugieren una subida
                    gradual donde en realidad hubo una sola factura. Y puntos de 8px, porque más
                    chicos agarrarlos con el mouse se vuelve puntería. */}
                <Line type="linear" dataKey="ventasNetas" name="Ventas netas" stroke="var(--series-blue)" strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} />
                <Line type="linear" dataKey="comprasNetas" name="Compras netas" stroke="var(--series-2)" strokeWidth={2} dot={{ r: 4 }} activeDot={{ r: 6 }} />
              </LineChart>
            </ResponsiveContainer>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[400px] text-sm">
                <thead>
                  <tr className="text-left text-xs" style={{ color: 'var(--text-muted)' }}>
                    <th className="pb-2 font-medium">Mes</th>
                    <th className="pb-2 text-right font-medium">Ventas netas</th>
                    <th className="pb-2 text-right font-medium">Compras netas</th>
                  </tr>
                </thead>
                <tbody>
                  {resumenMensual.map((r) => (
                    <tr key={r.mes} className="border-t" style={{ borderColor: 'var(--gridline)' }}>
                      <td className="py-2 capitalize" style={{ color: 'var(--text-primary)' }}>
                        {mesLegible(r.mes)}
                      </td>
                      <td className="tabular py-2 text-right" style={{ color: 'var(--text-secondary)' }}>
                        {formatoMoneda(r.ventasNetas)}
                      </td>
                      <td className="tabular py-2 text-right" style={{ color: 'var(--text-secondary)' }}>
                        {formatoMoneda(r.comprasNetas)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <h3 className="mb-3 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Top clientes
              </h3>
              {rankingClientes.length === 0 ? (
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                  Sin ventas cargadas.
                </p>
              ) : (
                <>
                  <ResponsiveContainer width="100%" height={160}>
                    <PieChart>
                      <Pie data={rankingClientes} dataKey="monto" nameKey="contraparte" innerRadius={35} outerRadius={65} paddingAngle={2}>
                        {rankingClientes.map((r, i) => (
                          <Cell key={r.contraparte} fill={COLORES_RANKING[i % COLORES_RANKING.length]} stroke="var(--surface-1)" strokeWidth={2} />
                        ))}
                      </Pie>
                      <Tooltip content={<RankingTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <ul className="mt-2 space-y-2">
                    {rankingClientes.map((r, i) => (
                      <li key={r.contraparte} className="flex items-center gap-2 text-sm">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLORES_RANKING[i % COLORES_RANKING.length] }} />
                        <span className="flex-1 truncate" style={{ color: 'var(--text-primary)' }}>
                          {r.contraparte}
                        </span>
                        <span className="tabular shrink-0 font-medium" style={{ color: 'var(--text-primary)' }}>
                          {formatoMoneda(r.monto)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>
            <Card>
              <h3 className="mb-3 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Top proveedores
              </h3>
              {rankingProveedores.length === 0 ? (
                <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                  Sin compras cargadas.
                </p>
              ) : (
                <>
                  <ResponsiveContainer width="100%" height={160}>
                    <PieChart>
                      <Pie data={rankingProveedores} dataKey="monto" nameKey="contraparte" innerRadius={35} outerRadius={65} paddingAngle={2}>
                        {rankingProveedores.map((r, i) => (
                          <Cell key={r.contraparte} fill={COLORES_RANKING[i % COLORES_RANKING.length]} stroke="var(--surface-1)" strokeWidth={2} />
                        ))}
                      </Pie>
                      <Tooltip content={<RankingTooltip />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <ul className="mt-2 space-y-2">
                    {rankingProveedores.map((r, i) => (
                      <li key={r.contraparte} className="flex items-center gap-2 text-sm">
                        <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: COLORES_RANKING[i % COLORES_RANKING.length] }} />
                        <span className="flex-1 truncate" style={{ color: 'var(--text-primary)' }}>
                          {r.contraparte}
                        </span>
                        <span className="tabular shrink-0 font-medium" style={{ color: 'var(--text-primary)' }}>
                          {formatoMoneda(r.monto)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>
          </section>

          <Card as="section">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Comprobantes cargados
              </h3>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search size={13} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="Buscar por cliente/proveedor o número…"
                    value={busqueda}
                    onChange={(e) => setBusqueda(e.target.value)}
                    className="w-56 rounded-full border py-1 pr-3 pl-7 text-xs"
                    style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
                  />
                </div>
                {(['todas', 'emitida', 'recibida'] as const).map((f) => (
                  <button
                    key={f}
                    onClick={() => setFiltro(f)}
                    className="rounded-full border px-3 py-1 text-xs font-medium"
                    style={
                      filtro === f
                        ? { background: 'var(--series-blue)', borderColor: 'var(--series-blue)', color: 'white' }
                        : { borderColor: 'var(--border)', color: 'var(--text-secondary)' }
                    }
                  >
                    {f === 'todas' ? 'Todas' : f === 'emitida' ? 'Emitidas' : 'Recibidas'}
                  </button>
                ))}
                <button
                  onClick={handleVaciar}
                  className="inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-medium"
                  style={{ borderColor: 'var(--status-critical)', color: 'var(--status-critical)' }}
                >
                  <Trash2 size={12} aria-hidden="true" /> Borrar todo
                </button>
              </div>
            </div>

            {listado.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                No hay comprobantes que coincidan con la búsqueda.
              </p>
            ) : (
              <ul className="max-h-80 space-y-1.5 overflow-y-auto">
                {listado.map((f) =>
                  editando?.id === f.id ? (
                    <li key={f.id} className="rounded-lg border px-3 py-2" style={{ borderColor: 'var(--series-blue)' }}>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={editando.contraparte}
                          onChange={(e) => setEditando({ ...editando, contraparte: e.target.value })}
                          aria-label="Cliente / proveedor"
                          autoFocus
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') guardarEdicion()
                            if (e.key === 'Escape') setEditando(null)
                          }}
                          className="min-w-[150px] flex-1 rounded-lg border px-2 py-1 text-sm"
                          style={campoEdicion}
                        />
                        <input
                          type="text"
                          value={editando.numero}
                          onChange={(e) => setEditando({ ...editando, numero: e.target.value })}
                          aria-label="Número"
                          placeholder="Número"
                          className="w-28 shrink-0 rounded-lg border px-2 py-1 text-sm"
                          style={campoEdicion}
                        />
                        <InputMoneda
                          value={editando.monto}
                          onChange={(v) => setEditando({ ...editando, monto: v })}
                          aria-label="Monto"
                          className="tabular w-28 shrink-0 rounded-lg border px-2 py-1 text-sm"
                          style={campoEdicion}
                        />
                        <InputMoneda
                          value={editando.iva}
                          onChange={(v) => setEditando({ ...editando, iva: v })}
                          aria-label="IVA"
                          placeholder="IVA"
                          className="tabular w-24 shrink-0 rounded-lg border px-2 py-1 text-sm"
                          style={campoEdicion}
                        />
                        <input
                          type="date"
                          value={editando.fecha}
                          onChange={(e) => setEditando({ ...editando, fecha: e.target.value })}
                          aria-label="Fecha"
                          className="shrink-0 rounded-lg border px-2 py-1 text-sm"
                          style={campoEdicion}
                        />
                        <button
                          type="button"
                          onClick={guardarEdicion}
                          className="shrink-0 rounded-lg px-3 py-1 text-xs font-semibold text-white"
                          style={{ background: 'var(--series-blue)' }}
                        >
                          Guardar
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditando(null)}
                          className="shrink-0 text-xs font-medium"
                          style={{ color: 'var(--text-muted)' }}
                        >
                          Cancelar
                        </button>
                      </div>
                    </li>
                  ) : (
                  <li
                    key={f.id}
                    className="flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-sm"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <span
                      className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium"
                      style={{ background: 'var(--gridline)', color: 'var(--text-secondary)' }}
                    >
                      {f.tipo === 'emitida' ? 'Venta' : 'Compra'}
                    </span>
                    <span className="shrink-0 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {TIPO_COMPROBANTE_LABEL[f.tipoComprobante]}
                    </span>
                    {f.esInterna && (
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        style={{ background: 'var(--surface-2)', color: 'var(--text-muted)' }}
                        title="Comprobante interno: no tributa y no se puede emitir ante ARCA"
                      >
                        Interna
                      </span>
                    )}
                    <span className="min-w-[100px] flex-1 truncate" style={{ color: 'var(--text-primary)' }}>
                      {f.contraparte}
                      {f.numero && (
                        <span className="ml-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                          ({f.numero})
                        </span>
                      )}
                      {f.lineas && f.lineas.length > 0 && (
                        <span className="ml-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                          · {f.lineas.length} ítem{f.lineas.length === 1 ? '' : 's'}
                        </span>
                      )}
                    </span>
                    {sectores.length > 0 && (
                      <select
                        value={f.sectorId ?? ''}
                        onChange={(e) => onCambiar(f.id, { sectorId: e.target.value || undefined })}
                        title="Sector al que asignar este comprobante — funciona también para los importados desde ARCA"
                        className="shrink-0 rounded border px-1.5 py-0.5 text-xs"
                        style={{
                          borderColor: 'var(--border)',
                          background: 'var(--surface-1)',
                          color: f.sectorId ? 'var(--series-blue)' : 'var(--text-muted)',
                        }}
                      >
                        <option value="">Sin sector</option>
                        {sectores.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nombre}
                          </option>
                        ))}
                      </select>
                    )}
                    <span className="tabular shrink-0 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {new Date(`${f.fecha}T00:00:00`).toLocaleDateString('es-AR')}
                    </span>
                    <label className="flex shrink-0 items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {f.tipo === 'emitida' ? 'Cobro' : 'Pago'} est.
                      <input
                        type="date"
                        value={f.fechaEstimadaCobroPago ?? f.fecha}
                        onChange={(e) => onCambiar(f.id, { fechaEstimadaCobroPago: e.target.value })}
                        className="rounded border px-1.5 py-0.5 text-xs"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
                      />
                    </label>
                    <label
                      className="flex shrink-0 items-center gap-1 text-xs"
                      style={{ color: f.cumplido ? 'var(--status-good-text)' : 'var(--text-muted)' }}
                    >
                      <input
                        type="checkbox"
                        checked={f.cumplido ?? false}
                        onChange={(e) => onCambiar(f.id, { cumplido: e.target.checked })}
                        className="h-3.5 w-3.5 accent-current"
                      />
                      {f.tipo === 'emitida' ? 'Cobrada' : 'Pagada'}
                    </label>
                    {f.cumplido && (
                      <select
                        value={f.medioPago ?? ''}
                        onChange={(e) => onCambiar(f.id, { medioPago: (e.target.value || undefined) as MedioPago | undefined })}
                        title="Con qué se cobró/pagó"
                        className="shrink-0 rounded border px-1.5 py-0.5 text-xs"
                        style={{
                          borderColor: f.medioPago ? 'var(--border)' : 'var(--status-warning)',
                          background: 'var(--surface-1)',
                          color: 'var(--text-primary)',
                        }}
                      >
                        <option value="">Medio…</option>
                        {(Object.keys(MEDIOS_PAGO_LABEL) as MedioPago[]).map((medio) => (
                          <option key={medio} value={medio}>
                            {MEDIOS_PAGO_LABEL[medio]}
                          </option>
                        ))}
                      </select>
                    )}
                    {f.cumplido && f.medioPago && f.medioPago !== 'cheque' && cuentas && cuentas.length > 0 && (
                      <select
                        // Controlado contra Tesorería: la cuenta elegida se lee del movimiento que
                        // se generó, que es donde queda registrada. Cuando era no controlado, el
                        // selector volvía a "Cuenta…" apenas se re-renderizaba y parecía que no
                        // había guardado nada, aunque la plata sí se hubiera movido.
                        value={cuentaPorFactura[f.id] ?? ''}
                        onChange={(e) => {
                          if (e.target.value) onCambiar(f.id, { cuentaId: e.target.value })
                        }}
                        title="En qué caja o cuenta entró/salió la plata"
                        className="shrink-0 rounded border px-1.5 py-0.5 text-xs"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
                      >
                        <option value="">Cuenta…</option>
                        {cuentas.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nombre}
                          </option>
                        ))}
                      </select>
                    )}
                    <span
                      className="tabular shrink-0 font-medium"
                      style={{
                        color: f.tipoComprobante === 'nota_credito' ? 'var(--status-critical)' : 'var(--text-primary)',
                        opacity: f.cumplido ? 0.5 : 1,
                      }}
                      title={f.iva ? `Neto ${formatoImporte(montoNetoConSigno(f), f.moneda)} + IVA ${formatoImporte(ivaConSigno(f), f.moneda)}` : undefined}
                    >
                      {formatoImporte(montoConSigno(f), f.moneda)}
                    </span>
                    {f.iva !== undefined && f.iva > 0 && (
                      <span className="shrink-0 text-xs" style={{ color: 'var(--text-muted)' }}>
                        (IVA {formatoImporte(f.iva, f.moneda)})
                      </span>
                    )}
                    {f.tipoComprobante === 'nota_credito' && onVincularNota && (
                      <VinculoNota nota={f} facturas={facturas} onVincular={onVincularNota} />
                    )}
                    {(f.cuotas ?? 1) > 1 && (
                      <span
                        className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                        style={{ background: 'var(--surface-2)', color: 'var(--text-muted)' }}
                        title={`Se reparte en ${f.cuotas} cuotas mensuales para el impacto en caja`}
                      >
                        ×{f.cuotas} cuotas
                      </span>
                    )}
                    {f.tipoComprobante === 'factura' && identificarComprobante(f) !== null && (
                      <button
                        onClick={() => setFacturaANotear(f)}
                        title="Emitir una nota de crédito o débito sobre este comprobante"
                        className="shrink-0 rounded-md border px-2 py-0.5 text-xs"
                        style={{ borderColor: 'var(--border)', color: 'var(--text-secondary)' }}
                      >
                        Nota
                      </button>
                    )}
                    {f.tipo === 'emitida' &&
                      (f.emision?.estado === 'autorizado' ? (
                        <span
                          className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold"
                          style={{ background: 'var(--surface-2)', color: 'var(--status-good-text)' }}
                          title={`CAE ${f.emision.cae} · vence ${f.emision.caeVencimiento ?? 's/d'}`}
                        >
                          CAE {f.emision.cae}
                        </span>
                      ) : (
                        !f.esInterna &&
                        emisorFiscal &&
                        onEmitida && (
                          <button
                            onClick={() => setFacturaAEmitir(f)}
                            className="shrink-0 rounded-md border px-2 py-0.5 text-xs"
                            style={{ borderColor: 'var(--border)', color: 'var(--series-blue)' }}
                          >
                            Emitir
                          </button>
                        )
                      ))}
                    {/* Una factura ya autorizada por ARCA no se corrige: tiene CAE y es un
                        documento fiscal. Lo que corresponde ahí es una nota de crédito, que es
                        justo el botón de al lado. */}
                    {f.emision?.estado !== 'autorizado' && (
                      <IconButton icon={Pencil} onClick={() => abrirEdicion(f)} label="Editar comprobante" className="shrink-0" />
                    )}
                    <IconButton icon={Trash2} onClick={() => onEliminar(f.id)} label="Eliminar comprobante" className="shrink-0" />
                  </li>
                  ),
                )}
              </ul>
            )}
          </Card>
        </>
      )}

      {facturaANotear && (
        <NuevaNota
          original={facturaANotear}
          facturas={facturas}
          onCrear={onAgregar}
          onCerrar={() => setFacturaANotear(null)}
        />
      )}

      {facturaAEmitir && emisorFiscal && onEmitida && (
        <EmitirComprobante
          factura={facturaAEmitir}
          facturas={facturas}
          emisor={emisorFiscal}
          onEmitida={onEmitida}
          onCerrar={() => setFacturaAEmitir(null)}
        />
      )}
    </div>
  )
}

/**
 * A qué factura corrige una nota de crédito.
 *
 * ARCA no exporta ese dato, así que al importar se infiere (ver vincularNotas.ts). Como es una
 * inferencia, acá se muestra cuál eligió y se puede cambiar: el que sabe qué factura corrige cada
 * nota es el que la hizo, no el sistema.
 */
function VinculoNota({
  nota,
  facturas,
  onVincular,
}: {
  nota: Factura
  facturas: Factura[]
  onVincular: (notaId: string, facturaId: string | undefined) => void
}) {
  const candidatas = candidatasParaNota(nota, facturas).sort((a, b) => b.fecha.localeCompare(a.fecha))
  const vinculada = facturas.find((f) => f.id === nota.comprobanteAsociadoId)

  // Sin candidatas y sin vínculo no hay nada que elegir ni que mostrar: un selector vacío solo
  // ocupa lugar en un renglón que ya está lleno.
  if (candidatas.length === 0 && !vinculada) return null

  function etiqueta(f: Factura): string {
    const fecha = new Date(`${f.fecha}T00:00:00`).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: '2-digit' })
    return `${f.numero ? `${f.numero} · ` : ''}${fecha} · ${formatoImporte(f.monto, f.moneda)}`
  }

  return (
    <select
      value={nota.comprobanteAsociadoId ?? ''}
      onChange={(e) => onVincular(nota.id, e.target.value || undefined)}
      aria-label={`A qué factura corrige la nota de crédito de ${nota.contraparte}`}
      title={vinculada ? `Corrige la factura ${etiqueta(vinculada)}` : 'Esta nota no está vinculada a ninguna factura'}
      className="max-w-[210px] shrink-0 truncate rounded-lg border px-2 py-0.5 text-[11px]"
      style={{
        borderColor: vinculada ? 'var(--border)' : 'var(--status-warning)',
        background: 'var(--surface-1)',
        color: vinculada ? 'var(--text-secondary)' : 'var(--status-warning)',
      }}
    >
      <option value="">Sin factura asociada</option>
      {candidatas.map((f) => (
        <option key={f.id} value={f.id}>
          Corrige {etiqueta(f)}
        </option>
      ))}
    </select>
  )
}

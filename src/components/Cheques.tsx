import { useState } from 'react'
import { Download, FileUp, Pencil, Receipt, Search, Trash2 } from 'lucide-react'
import type { Cheque, CuentaBancaria, EstadoCheque, Factura, Pago, TipoCheque } from '../lib/cfo'
import { calcularSaldoFactura, calcularTotalesCheques, estadosChequeDisponibles, etiquetaEstadoCheque, montoNetoCheque } from '../lib/cfo'
import { formatoImporte, formatoMoneda } from '../lib/finance'
import { aplicarEndoso, facturasEndosables, montoDelChequeEn } from '../lib/endoso'
import { contarPorEstado, filtrarCheques, type FiltroEstadoCheque, type FiltroTipoCheque } from '../lib/filtrarCheques'
import type { Moneda } from '../lib/cotizaciones'
import { InputMoneda } from './InputMoneda'
import { IconButton } from './IconButton'
import { LineaDeTiempoCheques } from './LineaDeTiempoCheques'
import { Card } from './Card'
import { Button } from './Button'
import { importarChequesDesdeExcel } from '../lib/excelImport'
import { descargarPlantillaCheques } from '../lib/plantillasImportacion'

interface Props {
  cheques: Cheque[]
  facturas: Factura[]
  /** Cuentas bancarias/caja (plan Full) para elegir dónde entra/sale la plata cuando el cheque se
   * cobra o se vende. */
  cuentas?: CuentaBancaria[]
  onAgregar: (cheque: Omit<Cheque, 'id'>) => void
  onCambiarEstado: (id: string, estado: EstadoCheque) => void
  onCambiarCuenta: (id: string, cuentaId: string | undefined) => void
  onCambiarComision: (id: string, comisionDescuento: number) => void
  /** Corregir los datos del cheque: número, banco, a nombre de quién, importe y fechas. */
  onEditar: (id: string, cambios: Partial<Pick<Cheque, 'numero' | 'banco' | 'contraparte' | 'monto' | 'fechaEmision' | 'fechaCobro' | 'endosadoA'>>) => void
  onEliminar: (id: string) => void
  /** Qué facturas de proveedor cancela el cheque al entregarlo — ver endoso.ts. */
  onCambiarFacturasEndosadas: (id: string, facturasIds: string[]) => void
  /** El tipo de cambio pactado con el proveedor, para endosar contra facturas de otra moneda. */
  onCambiarTipoCambioEndoso: (id: string, tipoCambio: number | undefined) => void
  /** Los pagos ya imputados, para saber cuánto debe todavía cada factura. */
  pagos: Pago[]
  /** La caja de hoy, para arrastrar el saldo en la línea de tiempo. */
  saldoCaja: number
}

const campoEdicion = {
  borderColor: 'var(--border)',
  background: 'var(--surface-1)',
  color: 'var(--text-primary)',
}

function hoyISO(): string {
  return new Date().toISOString().slice(0, 10)
}

export function Cheques({ cheques, facturas, pagos, cuentas, onAgregar, onCambiarEstado, onCambiarCuenta, onCambiarComision, onEditar, onEliminar, onCambiarFacturasEndosadas, onCambiarTipoCambioEndoso, saldoCaja }: Props) {
  /** Qué cheque tiene abierto el panel para elegir facturas del endoso. */
  const [eligiendoEndoso, setEligiendoEndoso] = useState<string | null>(null)
  /** Filtros de la lista. Son de la LISTA, no del formulario de arriba: el `tipo` de ahí decide
   * qué se está por cargar, y mezclarlos haría que elegir qué mirar cambie qué se carga. */
  const [verTipo, setVerTipo] = useState<FiltroTipoCheque>('todos')
  // Arranca en "En cartera" a propósito: una empresa con chequera junta cientos de cheques por
  // año y los que ya pasaron no se miran más. El contador al lado de cada filtro deja a la vista
  // que los otros siguen ahí, para que nadie crea que se borraron.
  const [verEstado, setVerEstado] = useState<FiltroEstadoCheque>('cartera')
  const [busqueda, setBusqueda] = useState('')
  const [tipo, setTipo] = useState<TipoCheque>('recibido')
  const [importando, setImportando] = useState(false)
  /** Qué cheque se está corrigiendo, con sus valores provisorios. */
  const [editando, setEditando] = useState<{
    id: string
    numero: string
    banco: string
    contraparte: string
    monto: number
    fechaEmision: string
    fechaCobro: string
  } | null>(null)

  function abrirEdicion(c: Cheque) {
    setEditando({
      id: c.id,
      numero: c.numero ?? '',
      banco: c.banco,
      contraparte: c.contraparte,
      monto: c.monto,
      fechaEmision: c.fechaEmision,
      fechaCobro: c.fechaCobro,
    })
  }

  function guardarEdicion() {
    if (!editando) return
    if (!editando.contraparte.trim() || editando.monto <= 0 || !editando.fechaCobro) return
    onEditar(editando.id, {
      numero: editando.numero.trim() || undefined,
      banco: editando.banco.trim(),
      contraparte: editando.contraparte.trim(),
      monto: editando.monto,
      fechaEmision: editando.fechaEmision,
      fechaCobro: editando.fechaCobro,
    })
    setEditando(null)
  }
  const [mensajeImport, setMensajeImport] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [numero, setNumero] = useState('')
  const [banco, setBanco] = useState('')
  const [contraparte, setContraparte] = useState('')
  const [monto, setMonto] = useState(0)
  const [moneda, setMoneda] = useState<Moneda>('ARS')
  const [fechaEmision, setFechaEmision] = useState(hoyISO)
  const [fechaCobro, setFechaCobro] = useState(hoyISO)
  const [facturasSeleccionadas, setFacturasSeleccionadas] = useState<Set<string>>(new Set())
  const [busquedaFactura, setBusquedaFactura] = useState('')

  const totales = calcularTotalesCheques(cheques)
  const listado = filtrarCheques(cheques, { tipo: verTipo, estado: verEstado, busqueda })
  const porEstado = contarPorEstado(cheques)
  // Lo mismo que se está buscando, pero sin el filtro de situación. Sirve para un solo caso, que
  // es justamente el peligro de arrancar filtrado: alguien busca un cheque viejo, no aparece, y
  // concluye que se borró. Si existe en otra situación, hay que decírselo.
  const enOtrasSituaciones =
    verEstado === 'todos' ? 0 : filtrarCheques(cheques, { tipo: verTipo, estado: 'todos', busqueda }).length

  // No se exige que la factura esté sin cobrar/pagar: muchos cargan el comprobante ya marcado
  // como cumplido y recién después arman el cheque que lo cubre, para dejar el registro de con
  // qué cheque puntual se saldó.
  const facturasCubiertas = new Set(cheques.flatMap((c) => c.facturasIds ?? []))
  const facturasElegibles = facturas.filter(
    (f) =>
      f.tipo === (tipo === 'recibido' ? 'emitida' : 'recibida') &&
      f.tipoComprobante !== 'nota_credito' &&
      !facturasCubiertas.has(f.id),
  )
  const textoBusqueda = busquedaFactura.trim().toLowerCase()
  const facturasFiltradas = textoBusqueda
    ? facturasElegibles.filter(
        (f) => f.contraparte.toLowerCase().includes(textoBusqueda) || f.numero?.toLowerCase().includes(textoBusqueda),
      )
    : facturasElegibles

  function cambiarTipo(nuevoTipo: TipoCheque) {
    setTipo(nuevoTipo)
    setFacturasSeleccionadas(new Set())
    setBusquedaFactura('')
  }

  function alternarFactura(id: string) {
    setFacturasSeleccionadas((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      const total = facturasElegibles.filter((f) => next.has(f.id)).reduce((s, f) => s + f.monto, 0)
      if (next.size > 0) setMonto(total)
      return next
    })
  }

  /**
   * Alta masiva desde la chequera en Excel.
   *
   * Entran todos como "en cartera": un cheque que ya se cobró o se pagó no hace falta importarlo,
   * porque su plata ya está en el saldo de la cuenta. Importarlo como cobrado la sumaría de nuevo.
   */
  async function handleImportar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    const inputEl = e.target
    if (!file) return
    setImportando(true)
    setMensajeImport(null)
    try {
      const filas = await importarChequesDesdeExcel(file)
      if (filas.length === 0) {
        setMensajeImport({ tipo: 'error', texto: 'No se encontraron cheques válidos en el archivo.' })
      } else {
        for (const f of filas) onAgregar({ ...f, tipo, estado: 'cartera' })
        setMensajeImport({
          tipo: 'ok',
          texto: `Se importaron ${filas.length} cheques ${tipo === 'emitido' ? 'emitidos' : 'recibidos'}.`,
        })
      }
    } catch (err) {
      setMensajeImport({ tipo: 'error', texto: err instanceof Error ? err.message : 'No se pudo leer el archivo.' })
    } finally {
      setImportando(false)
      inputEl.value = ''
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!banco.trim() || !contraparte.trim() || !monto || monto <= 0 || !fechaEmision || !fechaCobro) return
    onAgregar({
      tipo,
      numero: numero.trim() || undefined,
      banco: banco.trim(),
      contraparte: contraparte.trim(),
      monto,
      // Solo se guarda si es dólares: un cheque en pesos queda igual a los que ya existen.
      ...(moneda === 'USD' ? { moneda } : {}),
      fechaEmision,
      fechaCobro,
      estado: 'cartera',
      facturasIds: facturasSeleccionadas.size > 0 ? [...facturasSeleccionadas] : undefined,
    })
    setNumero('')
    setBanco('')
    setContraparte('')
    setMonto(0)
    setMoneda('ARS')
    setFacturasSeleccionadas(new Set())
  }

  return (
    <div className="space-y-6">
      {/* Primero cuándo caen, después la lista. La lista es para cargar y corregir; la línea de
          tiempo es para decidir, y es la pregunta con la que uno entra a esta pantalla. */}
      <LineaDeTiempoCheques cheques={cheques} saldoInicial={saldoCaja} />

      <Card as="section">
        <h2 className="mb-1 text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          Cheques
        </h2>
        <p className="mb-4 text-sm" style={{ color: 'var(--text-secondary)' }}>
          Cheques de terceros que recibiste y cheques propios que emitiste. Un recibido lo podés cobrar al
          vencimiento, o venderlo (descontarlo) antes en un banco a cambio de una comisión. Junto con tus
          cuentas bancarias, es la base para armar un balance contable a fin de año.
        </p>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <label
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium"
            style={{ borderColor: 'var(--series-blue)', color: 'var(--series-blue)' }}
          >
            <FileUp size={14} aria-hidden="true" />
            {importando ? 'Importando…' : `Importar ${tipo === 'emitido' ? 'emitidos' : 'recibidos'} desde Excel`}
            <input type="file" accept=".xlsx,.xls" onChange={handleImportar} className="hidden" disabled={importando} />
          </label>
          <button
            type="button"
            onClick={() => descargarPlantillaCheques(tipo)}
            className="inline-flex items-center gap-1 text-[11px] font-medium"
            style={{ color: 'var(--text-muted)' }}
          >
            <Download size={11} aria-hidden="true" /> Descargar plantilla
          </button>
          <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Importa los del tipo elegido abajo. Entran todos en cartera.
          </span>
        </div>

        {mensajeImport && (
          <p
            className="mb-3 text-xs"
            style={{ color: mensajeImport.tipo === 'ok' ? 'var(--status-good-text)' : 'var(--status-critical)' }}
          >
            {mensajeImport.texto}
          </p>
        )}

        <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
          <select
            value={tipo}
            onChange={(e) => cambiarTipo(e.target.value as TipoCheque)}
            className="shrink-0 rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          >
            <option value="recibido">Recibido (de un cliente)</option>
            <option value="emitido">Emitido (a un proveedor)</option>
          </select>
          <input
            type="text"
            placeholder="Banco"
            value={banco}
            onChange={(e) => setBanco(e.target.value)}
            className="min-w-[120px] shrink-0 rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          />
          <input
            type="text"
            placeholder="Número (opcional)"
            value={numero}
            onChange={(e) => setNumero(e.target.value)}
            className="w-32 shrink-0 rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          />
          <input
            type="text"
            placeholder="Cliente / proveedor"
            value={contraparte}
            onChange={(e) => setContraparte(e.target.value)}
            className="min-w-[140px] flex-1 rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          />
          <InputMoneda
            placeholder="Monto"
            value={monto}
            onChange={setMonto}
            aria-label={moneda === 'USD' ? 'Monto en dólares' : 'Monto en pesos'}
            className="tabular w-28 shrink-0 rounded-lg border px-3 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          />
          <select
            value={moneda}
            onChange={(e) => setMoneda(e.target.value as Moneda)}
            aria-label="Moneda del cheque"
            className="shrink-0 rounded-lg border px-2 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          >
            <option value="ARS">$</option>
            <option value="USD">US$</option>
          </select>
          <label className="flex shrink-0 items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            Emisión
            <input
              type="date"
              value={fechaEmision}
              onChange={(e) => setFechaEmision(e.target.value)}
              className="rounded-lg border px-2 py-1.5 text-sm"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
            />
          </label>
          <label className="flex shrink-0 items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
            Cobro
            <input
              type="date"
              value={fechaCobro}
              onChange={(e) => setFechaCobro(e.target.value)}
              className="rounded-lg border px-2 py-1.5 text-sm"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
            />
          </label>
          <Button type="submit" variante="primario">
            Agregar
          </Button>
        </form>

        {facturasElegibles.length > 0 && (
          <div className="mt-4 border-t pt-4" style={{ borderColor: 'var(--gridline)' }}>
            <p className="mb-2 text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
              {tipo === 'recibido' ? 'Facturas de venta que cobra este cheque' : 'Facturas de compra que paga este cheque'}{' '}
              <span style={{ color: 'var(--text-secondary)' }}>(opcional)</span>
            </p>
            <input
              type="text"
              placeholder="Buscar por cliente/proveedor o número…"
              value={busquedaFactura}
              onChange={(e) => setBusquedaFactura(e.target.value)}
              className="mb-2 w-full rounded-lg border px-3 py-1.5 text-sm"
              style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
            />
            {facturasFiltradas.length === 0 ? (
              <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
                No hay facturas que coincidan con la búsqueda.
              </p>
            ) : (
            <ul className="max-h-40 space-y-1 overflow-y-auto">
              {facturasFiltradas.map((f) => (
                <li key={f.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-sm" style={{ color: 'var(--text-secondary)' }}>
                    <input
                      type="checkbox"
                      checked={facturasSeleccionadas.has(f.id)}
                      onChange={() => alternarFactura(f.id)}
                      className="h-3.5 w-3.5 shrink-0"
                    />
                    <span className="min-w-[100px] flex-1 truncate">{f.contraparte}</span>
                    <span className="tabular shrink-0 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {new Date(`${f.fecha}T00:00:00`).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })}
                    </span>
                    <span className="tabular shrink-0 font-medium">{formatoMoneda(f.monto)}</span>
                  </label>
                </li>
              ))}
            </ul>
            )}
            {facturasSeleccionadas.size > 0 && (
              <p className="mt-2 text-xs" style={{ color: 'var(--series-blue)' }}>
                {facturasSeleccionadas.size} factura(s) seleccionada(s) — el monto de arriba se completó con su total.
                Al agregar el cheque quedan marcadas como {tipo === 'recibido' ? 'cobradas' : 'pagadas'}.
              </p>
            )}
          </div>
        )}
      </Card>

      {cheques.length === 0 ? (
        <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
          Todavía no cargaste ningún cheque.
        </p>
      ) : (
        <>
          <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card padding="sm">
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Recibidos en cartera
              </p>
              <p className="tabular text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                {formatoMoneda(totales.recibidosEnCartera)}
              </p>
            </Card>
            <Card padding="sm">
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Emitidos en cartera
              </p>
              <p className="tabular text-lg font-semibold" style={{ color: 'var(--text-primary)' }}>
                {formatoMoneda(totales.emitidosEnCartera)}
              </p>
            </Card>
            <Card padding="sm">
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Saldo neto en cheques
              </p>
              <p
                className="tabular text-lg font-semibold"
                style={{ color: totales.saldoNetoCheques >= 0 ? 'var(--status-good-text)' : 'var(--status-critical)' }}
              >
                {formatoMoneda(totales.saldoNetoCheques)}
              </p>
            </Card>
            <Card padding="sm">
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Comisiones pagadas a bancos
              </p>
              <p
                className="tabular text-lg font-semibold"
                style={{ color: totales.totalComisionesDescuento > 0 ? 'var(--status-critical)' : 'var(--text-primary)' }}
              >
                {formatoMoneda(totales.totalComisionesDescuento)}
              </p>
            </Card>
          </section>

          <Card as="section">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <h3 className="mr-auto text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
                Cheques cargados
              </h3>
              <div className="flex shrink-0 rounded-lg border p-0.5" style={{ borderColor: 'var(--border)' }} role="group" aria-label="Qué cheques ver">
                {([
                  ['todos', 'Todos'],
                  ['recibido', 'Recibidos'],
                  ['emitido', 'Emitidos'],
                ] as const).map(([valor, etiqueta]) => (
                  <button
                    key={valor}
                    type="button"
                    onClick={() => setVerTipo(valor)}
                    aria-pressed={verTipo === valor}
                    className="rounded-md px-2.5 py-1 text-xs font-medium"
                    style={
                      verTipo === valor
                        ? { background: 'var(--series-blue)', color: '#fff' }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    {etiqueta}
                  </button>
                ))}
              </div>
              <div className="flex shrink-0 rounded-lg border p-0.5" style={{ borderColor: 'var(--border)' }} role="group" aria-label="En qué situación">
                {([
                  ['cartera', 'En cartera'],
                  ['cerrados', 'Ya cobrados'],
                  ['rechazados', 'Rechazados'],
                  ['todos', 'Todos'],
                ] as const).map(([valor, etiqueta]) => (
                  <button
                    key={valor}
                    type="button"
                    onClick={() => setVerEstado(valor)}
                    aria-pressed={verEstado === valor}
                    className="rounded-md px-2.5 py-1 text-xs font-medium"
                    style={
                      verEstado === valor
                        ? { background: 'var(--series-blue)', color: '#fff' }
                        : { color: 'var(--text-secondary)' }
                    }
                  >
                    {etiqueta}
                    <span className="tabular ml-1 opacity-70">{porEstado[valor]}</span>
                  </button>
                ))}
              </div>
              <div className="relative shrink-0">
                <Search size={13} className="absolute left-2 top-1/2 -translate-y-1/2" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
                <input
                  type="search"
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  placeholder="Buscar por nombre, banco, número…"
                  aria-label="Buscar cheques"
                  className="w-56 rounded-lg border py-1 pl-7 pr-2 text-xs"
                  style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
                />
              </div>
            </div>
            {listado.length === 0 && (
              <p className="py-3 text-sm" style={{ color: 'var(--text-muted)' }}>
                {cheques.length === 0
                  ? 'Todavía no cargaste ningún cheque.'
                  : enOtrasSituaciones > 0
                    ? `Acá no hay ninguno, pero ${enOtrasSituaciones === 1 ? 'hay 1 que coincide' : `hay ${enOtrasSituaciones} que coinciden`} en otra situación. Probá con "Todos".`
                    : `Ningún cheque coincide con lo que buscaste${verTipo !== 'todos' ? ` entre los ${verTipo === 'emitido' ? 'emitidos' : 'recibidos'}` : ''}.`}
              </p>
            )}
            <ul className="max-h-96 space-y-1.5 overflow-y-auto">
              {listado.map((c) =>
                editando?.id === c.id ? (
                  <li key={c.id} className="rounded-lg border px-3 py-2" style={{ borderColor: 'var(--series-blue)' }}>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={editando.banco}
                        onChange={(e) => setEditando({ ...editando, banco: e.target.value })}
                        aria-label="Banco"
                        placeholder="Banco"
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') guardarEdicion()
                          if (e.key === 'Escape') setEditando(null)
                        }}
                        className="w-32 shrink-0 rounded-lg border px-2 py-1 text-sm"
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
                      <input
                        type="text"
                        value={editando.contraparte}
                        onChange={(e) => setEditando({ ...editando, contraparte: e.target.value })}
                        aria-label="Cliente / proveedor"
                        className="min-w-[140px] flex-1 rounded-lg border px-2 py-1 text-sm"
                        style={campoEdicion}
                      />
                      <InputMoneda
                        value={editando.monto}
                        onChange={(v) => setEditando({ ...editando, monto: v })}
                        aria-label="Monto"
                        className="tabular w-28 shrink-0 rounded-lg border px-2 py-1 text-sm"
                        style={campoEdicion}
                      />
                      <label className="shrink-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Emisión
                        <input
                          type="date"
                          value={editando.fechaEmision}
                          onChange={(e) => setEditando({ ...editando, fechaEmision: e.target.value })}
                          className="ml-1 rounded-lg border px-2 py-1 text-sm"
                          style={campoEdicion}
                        />
                      </label>
                      <label className="shrink-0 text-[11px]" style={{ color: 'var(--text-muted)' }}>
                        Cobro
                        <input
                          type="date"
                          value={editando.fechaCobro}
                          onChange={(e) => setEditando({ ...editando, fechaCobro: e.target.value })}
                          className="ml-1 rounded-lg border px-2 py-1 text-sm"
                          style={campoEdicion}
                        />
                      </label>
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
                    {c.facturasIds && c.facturasIds.length > 0 && (
                      <p className="mt-1.5 text-[11px]" style={{ color: 'var(--status-warning)' }}>
                        Este cheque abona {c.facturasIds.length} comprobante{c.facturasIds.length === 1 ? '' : 's'}.
                        Si cambiás el importe, revisá que siga cubriéndolos: lo que se imputó a esas facturas no
                        se recalcula solo.
                      </p>
                    )}
                  </li>
                ) : (
                <li
                  key={c.id}
                  className="flex flex-wrap items-center gap-3 rounded-lg border px-3 py-2 text-sm"
                  style={{ borderColor: 'var(--border)', opacity: c.estado === 'rechazado' ? 0.6 : 1 }}
                >
                  <span
                    className="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium"
                    style={{ background: 'var(--gridline)', color: 'var(--text-secondary)' }}
                  >
                    {c.tipo === 'recibido' ? 'Recibido' : 'Emitido'}
                  </span>
                  <span className="shrink-0 text-xs" style={{ color: 'var(--text-muted)' }}>
                    {c.banco}
                    {c.numero && ` (${c.numero})`}
                  </span>
                  <span className="min-w-[100px] flex-1 truncate" style={{ color: 'var(--text-primary)' }}>
                    {c.contraparte}
                    {c.facturasIds && c.facturasIds.length > 0 && (
                      <span
                        className="ml-1.5 inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-medium"
                        style={{ background: 'var(--gridline)', color: 'var(--text-muted)' }}
                        title="Facturas que abona este cheque"
                      >
                        <Receipt size={10} aria-hidden="true" /> {c.facturasIds.length}
                      </span>
                    )}
                  </span>
                  <span className="tabular shrink-0 text-xs" style={{ color: 'var(--text-muted)' }}>
                    Cobro {new Date(`${c.fechaCobro}T00:00:00`).toLocaleDateString('es-AR')}
                  </span>
                  <select
                    value={c.estado}
                    onChange={(e) => onCambiarEstado(c.id, e.target.value as EstadoCheque)}
                    className="shrink-0 rounded-lg border px-2 py-1 text-xs"
                    style={{
                      borderColor: c.estado === 'rechazado' ? 'var(--status-critical)' : 'var(--border)',
                      background: 'var(--surface-1)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    {estadosChequeDisponibles(c.tipo).map((estado) => (
                      <option key={estado} value={estado}>
                        {etiquetaEstadoCheque(estado, c.tipo)}
                      </option>
                    ))}
                  </select>
                  {/* Endoso: a quién se le entregó. Va acá, pegado al estado, y no escondido en la
                      edición: el nombre se sabe en el momento de entregarlo y es justo el dato que
                      después nadie recuerda. */}
                  {c.estado === 'entregado' && (
                    <input
                      type="text"
                      defaultValue={c.endosadoA ?? ''}
                      onBlur={(e) => {
                        const valor = e.target.value.trim()
                        if (valor !== (c.endosadoA ?? '')) onEditar(c.id, { endosadoA: valor || undefined })
                      }}
                      placeholder="¿A quién se lo diste?"
                      aria-label={`A quién se endosó el cheque de ${c.contraparte}`}
                      className="w-44 shrink-0 rounded-lg border px-2 py-1 text-xs"
                      style={{
                        borderColor: c.endosadoA ? 'var(--border)' : 'var(--status-warning)',
                        background: 'var(--surface-1)',
                        color: 'var(--text-primary)',
                      }}
                    />
                  )}
                  {c.estado === 'entregado' && (
                    <button
                      type="button"
                      onClick={() => setEligiendoEndoso(eligiendoEndoso === c.id ? null : c.id)}
                      aria-expanded={eligiendoEndoso === c.id}
                      className="shrink-0 rounded-lg border px-2 py-1 text-xs font-semibold"
                      style={{
                        borderColor: 'var(--series-blue)',
                        color: 'var(--series-blue)',
                      }}
                    >
                      {c.facturasEndosadasIds?.length
                        ? `Cancela ${c.facturasEndosadasIds.length} ${c.facturasEndosadasIds.length === 1 ? 'factura' : 'facturas'}`
                        : 'Cancelar facturas…'}
                    </button>
                  )}
                  {(c.estado === 'cobrado' || c.estado === 'vendido') && cuentas && cuentas.length > 0 && (
                    <select
                      value={c.cuentaId ?? ''}
                      onChange={(e) => onCambiarCuenta(c.id, e.target.value || undefined)}
                      title="En qué caja o cuenta entró/salió la plata"
                      className="shrink-0 rounded-lg border px-2 py-1 text-xs"
                      style={{
                        borderColor: c.cuentaId ? 'var(--border)' : 'var(--status-warning)',
                        background: 'var(--surface-1)',
                        color: 'var(--text-primary)',
                      }}
                    >
                      <option value="">Cuenta…</option>
                      {cuentas.map((cta) => (
                        <option key={cta.id} value={cta.id}>
                          {cta.nombre}
                        </option>
                      ))}
                    </select>
                  )}
                  {c.estado === 'vendido' && (
                    <label className="flex shrink-0 items-center gap-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                      Comisión banco
                      <InputMoneda
                        value={c.comisionDescuento ?? 0}
                        onChange={(v) => onCambiarComision(c.id, v)}
                        className="tabular w-24 rounded border px-1.5 py-0.5 text-xs"
                        style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
                      />
                    </label>
                  )}
                  {c.estado === 'vendido' ? (
                    <span
                      className="tabular shrink-0 font-medium"
                      style={{ color: c.tipo === 'emitido' ? 'var(--status-critical)' : 'var(--text-primary)' }}
                      title={`Bruto ${formatoImporte(c.monto, c.moneda)} − comisión ${formatoImporte(c.comisionDescuento ?? 0, c.moneda)}`}
                    >
                      {formatoImporte(montoNetoCheque(c), c.moneda)} neto
                    </span>
                  ) : (
                    <span
                      className="tabular shrink-0 font-medium"
                      style={{ color: c.tipo === 'emitido' ? 'var(--status-critical)' : 'var(--text-primary)' }}
                    >
                      {formatoImporte(c.monto, c.moneda)}
                    </span>
                  )}
                  <IconButton icon={Pencil} onClick={() => abrirEdicion(c)} label="Editar cheque" className="shrink-0" />
                  <IconButton icon={Trash2} onClick={() => onEliminar(c.id)} label="Eliminar cheque" className="shrink-0" />
                  {eligiendoEndoso === c.id && (
                    <PanelEndoso
                      cheque={c}
                      facturas={facturas}
                      pagos={pagos}
                      onCambiar={(ids) => onCambiarFacturasEndosadas(c.id, ids)}
                      onCambiarTipoCambio={(tc) => onCambiarTipoCambioEndoso(c.id, tc)}
                    />
                  )}
                </li>
                ),
              )}
            </ul>
          </Card>
        </>
      )}
    </div>
  )
}

/**
 * Elegir qué facturas de proveedor cancela un cheque entregado.
 *
 * Muestra el saldo pendiente real de cada una y, abajo, cuánto del cheque se está usando. Ese
 * total es la parte que importa: entregar un cheque por más de lo que se debe es común, y hasta
 * que uno no ve el sobrante escrito no se da cuenta de que le queda saldo a favor con el
 * proveedor.
 */
function PanelEndoso({
  cheque,
  facturas,
  pagos,
  onCambiar,
  onCambiarTipoCambio,
}: {
  cheque: Cheque
  facturas: Factura[]
  pagos: Pago[]
  onCambiar: (ids: string[]) => void
  onCambiarTipoCambio: (tipoCambio: number | undefined) => void
}) {
  const elegibles = facturasEndosables(facturas, cheque, pagos)
  const seleccion = new Set(cheque.facturasEndosadasIds ?? [])
  const previa = aplicarEndoso({ cheque, facturasIds: [...seleccion], facturas, pagos, generarId: () => 'previa' })

  function alternar(id: string) {
    const nueva = new Set(seleccion)
    if (nueva.has(id)) nueva.delete(id)
    else nueva.add(id)
    onCambiar([...nueva])
  }

  return (
    <div
      className="mt-2 w-full rounded-lg border p-3"
      style={{ borderColor: 'var(--border)', background: 'var(--surface-2)' }}
    >
      <p className="mb-2 text-xs font-semibold" style={{ color: 'var(--text-primary)' }}>
        ¿Qué facturas de proveedor cancela este cheque?
      </p>
      {/* El tipo de cambio pactado. Mientras no esté, solo se ofrecen facturas de la misma moneda
          que el cheque: es lo correcto, porque el sistema no tiene cómo saber a cuánto se lo tomó
          el proveedor. Cargarlo abre las de la otra moneda. */}
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <label className="inline-flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
          Tipo de cambio pactado
          <InputMoneda
            value={cheque.tipoCambioEndoso ?? 0}
            onChange={(v) => onCambiarTipoCambio(v > 0 ? v : undefined)}
            aria-label="Tipo de cambio pactado con el proveedor"
            className="tabular w-24 rounded-lg border px-2 py-1 text-xs"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          />
        </label>
        <span style={{ color: 'var(--text-muted)' }}>
          Solo si cancelás facturas en otra moneda. Es el que acordaste, no el del día.
        </span>
      </div>
      {previa.faltaTipoCambio && (
        <p className="mb-2 text-xs font-medium" style={{ color: 'var(--status-warning)' }}>
          Elegiste facturas en otra moneda. Cargá el tipo de cambio pactado o no se imputa nada.
        </p>
      )}
      {elegibles.length === 0 ? (
        <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
          No hay facturas de proveedor pendientes en {cheque.moneda === 'USD' ? 'dólares' : 'pesos'}. Cargalas en
          Comprobantes y volvé acá.
        </p>
      ) : (
        <>
          <ul className="space-y-1">
            {elegibles.map((f) => (
              <li key={f.id}>
                <label className="flex cursor-pointer items-center gap-2 text-xs">
                  <input type="checkbox" checked={seleccion.has(f.id)} onChange={() => alternar(f.id)} />
                  <span className="flex-1 truncate" style={{ color: 'var(--text-primary)' }}>
                    {new Date(`${f.fecha}T00:00:00`).toLocaleDateString('es-AR')} · {f.contraparte}
                  </span>
                  <span className="tabular shrink-0" style={{ color: 'var(--text-secondary)' }}>
                    {formatoImporte(calcularSaldoFactura(f, pagos), f.moneda)}
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs" style={{ color: 'var(--text-muted)' }}>
            Cheque de {formatoImporte(cheque.monto, cheque.moneda)}
            {previa.moneda !== (cheque.moneda ?? 'ARS') && (cheque.tipoCambioEndoso ?? 0) > 0 && (
              <> (= {formatoImporte(montoDelChequeEn(cheque, previa.moneda), previa.moneda)} al cambio pactado)</>
            )}{' '}
            — se aplican{' '}
            <strong style={{ color: 'var(--text-primary)' }}>{formatoImporte(previa.aplicado, previa.moneda)}</strong>
            {previa.sobrante > 0 && (
              <>
                {' '}y sobran{' '}
                <strong style={{ color: 'var(--status-warning)' }}>
                  {formatoImporte(previa.sobrante, previa.moneda)}
                </strong>
                , que quedan a tu favor con el proveedor
              </>
            )}
            .
          </p>
        </>
      )}
    </div>
  )
}

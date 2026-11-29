// Cuántos días pasan entre que se termina un trabajo y entra la plata.
//
// El DSO que ya había es un promedio de toda la empresa, y un promedio no señala a nadie: "45
// días" no dice qué hacer. Abierto por sector y por cliente sí — "Obra civil cobra a 67 días y
// Metalúrgica a 28" dice dónde mirar, y es el mismo número para el que ejecuta y para el que
// cobra.
//
// Tres definiciones, que son decisiones y no detalles:
//
// 1. El trabajo TERMINA cuando se entrega. Si hay un remito vinculado a la factura, manda la
//    fecha del remito; si no, la de la factura. Es cuando realmente corresponde cobrar el saldo,
//    y así el plazo incluye la demora en facturar, que suele ser parte del problema.
//
// 2. Está COBRADO cuando entró el último peso: el plazo se cierra con el pago que deja el saldo
//    en cero. Es el criterio más exigente y el que refleja hasta cuándo se estuvo financiando al
//    cliente.
//
// 3. Una factura cobrada SIN pagos registrados no se puede medir. Pasa cuando alguien tilda
//    "cobrada" sin pasar por Cuentas corrientes: el sistema sabe que se cobró pero no cuándo. Se
//    cuentan aparte y se avisa, en vez de inventarles una fecha o de dejarlas afuera en silencio
//    como si no existieran.

import { calcularSaldoFactura, type Factura, type Pago, type RemitoPresupuesto, type Sector } from './cfo'

export interface TrabajoMedido {
  facturaId: string
  contraparte: string
  sectorId?: string
  numero?: string
  monto: number
  /** Cuándo se terminó el trabajo: la entrega. */
  fechaFin: string
  /** Cuándo entró el último peso. Falta mientras siga pendiente. */
  fechaCobro?: string
  /** Días desde la entrega: hasta el cobro si ya se cobró, hasta hoy si sigue pendiente. */
  dias: number
  cobrado: boolean
}

/** Los objetivos de plazo, por id de sector. Un sector sin objetivo simplemente no tiene meta. */
export type ObjetivosDePlazo = Record<string, number>

export type CumplimientoObjetivo = 'cumple' | 'cerca' | 'no-cumple'

export interface PlazoAgrupado {
  clave: string
  etiqueta: string
  /** La meta de días fijada para este sector, si tiene. */
  objetivo?: number
  /** Cómo viene contra su meta. Falta si no hay meta o si todavía no se cobró nada. */
  cumplimiento?: CumplimientoObjetivo
  /** Promedio de días de los trabajos ya cobrados. null si todavía no se cobró ninguno. */
  diasPromedio: number | null
  cantidadCobrados: number
  montoCobrado: number
  /** Trabajos entregados y todavía sin cobrar. */
  cantidadEnCurso: number
  montoEnCurso: number
  /** Hace cuántos días se entregó el más viejo sin cobrar. Es el que duele. */
  diasDelMasViejo: number | null
}

export interface PlazoDeCobro {
  porSector: PlazoAgrupado[]
  porCliente: PlazoAgrupado[]
  general: PlazoAgrupado | null
  /** Facturas cobradas sin ningún pago registrado: no se puede saber cuándo entró la plata. */
  sinFechaDeCobro: number
}

const diaEnMs = 1000 * 60 * 60 * 24

export function diasEntre(desdeISO: string, hastaISO: string): number {
  return Math.round(
    (new Date(`${hastaISO}T00:00:00`).getTime() - new Date(`${desdeISO}T00:00:00`).getTime()) / diaEnMs,
  )
}

/**
 * Los trabajos medibles: facturas de venta, con su fecha de entrega y la de cobro si ya entró.
 *
 * Las notas de crédito y débito no son trabajos entregados, así que no entran. Tampoco las
 * facturas cobradas sin pagos registrados, que se devuelven contadas aparte.
 */
export function medirTrabajos(
  facturas: Factura[],
  pagos: Pago[],
  remitos: RemitoPresupuesto[] = [],
  hoyISO = new Date().toISOString().slice(0, 10),
): { trabajos: TrabajoMedido[]; sinFechaDeCobro: number } {
  // La entrega de cada factura, cuando vino de un remito. Un presupuesto no es una entrega.
  const entregaPorFactura = new Map<string, string>()
  for (const r of remitos) {
    if (r.tipoDocumento !== 'remito' || !r.facturaId) continue
    const previa = entregaPorFactura.get(r.facturaId)
    // Con varios remitos en una factura manda el último: el trabajo terminó con la última entrega.
    if (!previa || r.fecha > previa) entregaPorFactura.set(r.facturaId, r.fecha)
  }

  const trabajos: TrabajoMedido[] = []
  let sinFechaDeCobro = 0

  for (const f of facturas) {
    if (f.tipo !== 'emitida' || f.tipoComprobante !== 'factura') continue
    const fechaFin = entregaPorFactura.get(f.id) ?? f.fecha
    const suyos = pagos.filter((p) => p.facturaId === f.id)
    const saldo = calcularSaldoFactura(f, pagos)
    const cobrado = saldo <= 0 || f.cumplido === true

    if (cobrado) {
      if (suyos.length === 0) {
        // Tildada como cobrada pero sin pago registrado: se cobró, no se sabe cuándo.
        sinFechaDeCobro++
        continue
      }
      const fechaCobro = suyos.reduce((max, p) => (p.fecha > max ? p.fecha : max), suyos[0].fecha)
      trabajos.push({
        facturaId: f.id,
        contraparte: f.contraparte,
        sectorId: f.sectorId,
        numero: f.numero,
        monto: f.monto,
        fechaFin,
        fechaCobro,
        // Una fecha de cobro anterior a la entrega daría negativo: se trata como cero días, que
        // es lo que significa cobrar por adelantado.
        dias: Math.max(0, diasEntre(fechaFin, fechaCobro)),
        cobrado: true,
      })
      continue
    }

    trabajos.push({
      facturaId: f.id,
      contraparte: f.contraparte,
      sectorId: f.sectorId,
      numero: f.numero,
      monto: saldo,
      fechaFin,
      dias: Math.max(0, diasEntre(fechaFin, hoyISO)),
      cobrado: false,
    })
  }

  return { trabajos, sinFechaDeCobro }
}

/**
 * Cómo viene un promedio contra su meta. "Cerca" es hasta un 20% por encima: pasarse dos días de
 * una meta de treinta no es lo mismo que pasarse quince, y pintar las dos cosas de rojo hace que
 * el rojo deje de significar algo.
 */
export function evaluarObjetivo(diasPromedio: number, objetivo: number): CumplimientoObjetivo {
  if (diasPromedio <= objetivo) return 'cumple'
  return diasPromedio <= objetivo * 1.2 ? 'cerca' : 'no-cumple'
}

function agrupar(trabajos: TrabajoMedido[], clave: string, etiqueta: string, objetivo?: number): PlazoAgrupado {
  const cobrados = trabajos.filter((t) => t.cobrado)
  const enCurso = trabajos.filter((t) => !t.cobrado)
  const diasPromedio = cobrados.length > 0 ? Math.round(cobrados.reduce((s, t) => s + t.dias, 0) / cobrados.length) : null
  return {
    clave,
    etiqueta,
    objetivo,
    // Sin cobros todavía no hay con qué comparar: no se dice que cumple ni que no.
    cumplimiento: objetivo !== undefined && diasPromedio !== null ? evaluarObjetivo(diasPromedio, objetivo) : undefined,
    diasPromedio,
    cantidadCobrados: cobrados.length,
    montoCobrado: cobrados.reduce((s, t) => s + t.monto, 0),
    cantidadEnCurso: enCurso.length,
    montoEnCurso: enCurso.reduce((s, t) => s + t.monto, 0),
    diasDelMasViejo: enCurso.length > 0 ? Math.max(...enCurso.map((t) => t.dias)) : null,
  }
}

/** De peor a mejor: primero el que más tarda en cobrar. Los que no tienen promedio van al final. */
function ordenarPorPlazo(grupos: PlazoAgrupado[]): PlazoAgrupado[] {
  return [...grupos].sort((a, b) => {
    if (a.diasPromedio === null && b.diasPromedio === null) return b.montoEnCurso - a.montoEnCurso
    if (a.diasPromedio === null) return 1
    if (b.diasPromedio === null) return -1
    return b.diasPromedio - a.diasPromedio
  })
}

export function calcularPlazoDeCobro(
  facturas: Factura[],
  pagos: Pago[],
  sectores: Sector[] = [],
  remitos: RemitoPresupuesto[] = [],
  hoyISO = new Date().toISOString().slice(0, 10),
  objetivos: ObjetivosDePlazo = {},
): PlazoDeCobro {
  const { trabajos, sinFechaDeCobro } = medirTrabajos(facturas, pagos, remitos, hoyISO)

  const nombreSector = new Map(sectores.map((s) => [s.id, s.nombre]));
  const porSectorId = new Map<string, TrabajoMedido[]>()
  const porContraparte = new Map<string, TrabajoMedido[]>()
  for (const t of trabajos) {
    // Los trabajos sin sector se agrupan juntos y se muestran: esconderlos haría que los
    // promedios por sector no sumen el total y nadie entendería por qué.
    const sector = t.sectorId ?? ''
    porSectorId.set(sector, [...(porSectorId.get(sector) ?? []), t])
    porContraparte.set(t.contraparte, [...(porContraparte.get(t.contraparte) ?? []), t])
  }

  return {
    porSector: ordenarPorPlazo(
      [...porSectorId.entries()].map(([id, ts]) =>
        agrupar(ts, id, id ? (nombreSector.get(id) ?? 'Sector borrado') : 'Sin sector', objetivos[id]),
      ),
    ),
    porCliente: ordenarPorPlazo([...porContraparte.entries()].map(([nombre, ts]) => agrupar(ts, nombre, nombre))),
    general: trabajos.length > 0 ? agrupar(trabajos, '', 'Todo el negocio') : null,
    sinFechaDeCobro,
  }
}

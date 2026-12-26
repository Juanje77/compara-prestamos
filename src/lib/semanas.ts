import type { Movimiento } from './movimientosSemana'

export interface RangoSemana {
  inicio: Date
  fin: Date
  label: string
  labelCorto: string
}

const FORMATO_CORTO: Intl.DateTimeFormatOptions = { day: '2-digit', month: '2-digit' }

function inicioDeSemana(fecha: Date): Date {
  const d = new Date(fecha)
  d.setHours(0, 0, 0, 0)
  const dia = d.getDay()
  const diff = dia === 0 ? -6 : 1 - dia
  d.setDate(d.getDate() + diff)
  return d
}

/** Las próximas N semanas (lunes a domingo), empezando por la semana actual. */
export function obtenerProximasSemanas(cantidad = 4, hoy: Date = new Date()): RangoSemana[] {
  const primeraSemana = inicioDeSemana(hoy)
  const semanas: RangoSemana[] = []

  for (let i = 0; i < cantidad; i++) {
    const inicio = new Date(primeraSemana)
    inicio.setDate(inicio.getDate() + i * 7)
    const fin = new Date(inicio)
    fin.setDate(fin.getDate() + 6)

    semanas.push({
      inicio,
      fin,
      label: `Semana ${i + 1} (${inicio.toLocaleDateString('es-AR', FORMATO_CORTO)} al ${fin.toLocaleDateString('es-AR', FORMATO_CORTO)})`,
      labelCorto: `Sem. ${i + 1}`,
    })
  }

  return semanas
}

function aFecha(fechaISO: string): Date {
  const f = new Date(`${fechaISO}T00:00:00`)
  f.setHours(0, 0, 0, 0)
  return f
}

/** Fecha -> 'YYYY-MM-DD' en hora local. No se usa toISOString() porque es UTC: a la noche
 * argentina devolvería el día siguiente y la fecha caería en el día equivocado. */
export function fechaLocalISO(fecha: Date): string {
  const mes = String(fecha.getMonth() + 1).padStart(2, '0')
  const dia = String(fecha.getDate()).padStart(2, '0')
  return `${fecha.getFullYear()}-${mes}-${dia}`
}

const MS_POR_DIA = 86_400_000

/** Índice de la semana (0-based) a la que pertenece la fecha, o null si cae fuera del rango de semanas. */
export function indiceDeSemana(fechaISO: string, semanas: RangoSemana[]): number | null {
  const fecha = aFecha(fechaISO)
  const idx = semanas.findIndex((s) => fecha >= s.inicio && fecha <= s.fin)
  return idx === -1 ? null : idx
}

export interface TotalesSemana {
  cobros: number
  pagos: number
  /** Lo que deja la semana por sí sola: cobros menos pagos. */
  saldo: number
  /** El saldo de esta semana más el de todas las anteriores, incluido lo que venía de arrastre.
   * Es el número que dice cómo termina la caja al final de esta semana, que es distinto de cómo
   * le fue a la semana: una semana buena puede seguir dejando un acumulado en rojo. */
  saldoAcumulado: number
  /**
   * El saldo más bajo que toca la caja en ALGÚN día de esta semana, arrastrando todo lo anterior.
   *
   * Es el número que decide si un cheque rebota, y es distinto del saldoAcumulado: una semana
   * puede cerrar el domingo en positivo y aun así hundirse el jueves, que es el día en que el
   * cheque se presenta. Se agrega al saldo de cierre, no lo reemplaza: el cierre lo siguen
   * leyendo el runway, el endeudamiento y el comparativo mes a mes.
   */
  piso: number
  /** El día (ISO) en que la caja toca ese piso. Si empata, el primero: interesa cuándo cae, no
   * cuándo vuelve a caer. */
  pisoFecha: string
}

/** Cómo cierra un día puntual de la semana. Es el detalle del que sale el piso. */
export interface SaldoDiario {
  /** 'YYYY-MM-DD'. */
  fecha: string
  /** Lo que se mueve ese día: cobros menos pagos. */
  movimiento: number
  /** Cómo queda la caja al cierre de ese día, con todo lo anterior encima. */
  saldo: number
}

export interface AgrupacionSemanal {
  semanas: RangoSemana[]
  totalesPorSemana: TotalesSemana[]
  /** Qué movimientos cayeron en cada semana, en el mismo orden que `semanas`. Los totales dicen
   * cómo viene la semana; esto dice por qué, que es lo que hace falta cuando una preocupa. */
  movimientosPorSemana: Movimiento[][]
  /** Los siete días de cada semana con su saldo de cierre, en el mismo orden que `semanas`. De
   * acá sale el piso, y es lo que hace falta para abrir una semana día por día. */
  saldosDiariosPorSemana: SaldoDiario[][]
  vencidos: Movimiento[]
  aFuturo: Movimiento[]
  /** El saldo con el que arrancó el acumulado, para poder mostrarlo en pantalla. */
  saldoInicial: number
}

/**
 * Agrupa movimientos en las próximas N semanas según su fecha; lo que cae antes/después queda
 * aparte.
 *
 * Cada semana trae dos números distintos y los dos importan: el saldo propio (cómo le fue a esa
 * semana) y el acumulado, que arrastra lo que viene de antes. Mirar solo el saldo propio engaña:
 * cuatro semanas apenas negativas se ven inofensivas una por una, y juntas son el mes en que no
 * se llega a fin de mes.
 */
export interface OpcionesAgrupacion {
  /**
   * Incluir los movimientos ya cumplidos. Por defecto NO, y es a propósito: la proyección es de lo
   * que FALTA cobrar y pagar. Un movimiento cumplido ya se movió y su plata está dentro del saldo
   * de las cuentas, así que contarlo otra vez en su semana la sumaba dos veces. Eso es lo que
   * hacía que "Te queda" y la caja proyectada dieran distinto sobre los mismos datos.
   *
   * Se activa para mirar semanas que ya pasaron, donde lo cumplido es justamente lo que pasó:
   * filtrarlo ahí dejaría esa pantalla en cero.
   */
  incluirCumplidos?: boolean
}

export function agruparPorSemana(
  movimientos: Movimiento[],
  cantidadSemanas = 4,
  hoy: Date = new Date(),
  /** Con qué saldo arranca el acumulado — típicamente lo vencido que todavía no se movió. */
  saldoInicial = 0,
  opciones: OpcionesAgrupacion = {},
): AgrupacionSemanal {
  const aConsiderar = opciones.incluirCumplidos
    ? movimientos
    : movimientos.filter((m) => !m.cumplido)
  const semanas = obtenerProximasSemanas(cantidadSemanas, hoy)
  const totalesPorSemana: TotalesSemana[] = semanas.map(() => ({
    cobros: 0,
    pagos: 0,
    saldo: 0,
    saldoAcumulado: 0,
    piso: 0,
    pisoFecha: '',
  }))
  const movimientosPorSemana: Movimiento[][] = semanas.map(() => [])
  const vencidos: Movimiento[] = []
  const aFuturo: Movimiento[] = []

  for (const m of aConsiderar) {
    const idx = indiceDeSemana(m.fecha, semanas)
    if (idx === null) {
      if (aFecha(m.fecha) < semanas[0].inicio) vencidos.push(m)
      else aFuturo.push(m)
      continue
    }
    movimientosPorSemana[idx].push(m)
    if (m.tipo === 'cobro') totalesPorSemana[idx].cobros += m.monto
    else totalesPorSemana[idx].pagos += m.monto
    totalesPorSemana[idx].saldo = totalesPorSemana[idx].cobros - totalesPorSemana[idx].pagos
  }

  // El acumulado se calcula al final, de una pasada: si se fuera sumando dentro del bucle de
  // arriba, dependería del orden en que vienen los movimientos.
  //
  // Se recorre día por día en vez de sumar la semana entera de un saque, porque el mínimo dentro
  // de la semana solo se ve así. Los siete días suman exactamente el saldo de la semana, así que
  // el saldo de cierre sigue dando lo mismo que daba antes de que existiera el piso.
  const saldosDiariosPorSemana: SaldoDiario[][] = []
  let acumulado = saldoInicial
  for (let i = 0; i < semanas.length; i++) {
    const inicio = semanas[i].inicio
    const netoPorDia = [0, 0, 0, 0, 0, 0, 0]
    for (const m of movimientosPorSemana[i]) {
      const corrimiento = Math.round((aFecha(m.fecha).getTime() - inicio.getTime()) / MS_POR_DIA)
      // Por construcción cae entre 0 y 6, porque la semana se eligió con indiceDeSemana. El
      // recorte es un seguro: ante una fecha rara la plata entra el último día en lugar de
      // desaparecer, y así el cierre diario nunca contradice a la caja proyectada.
      const dia = Math.min(6, Math.max(0, corrimiento))
      netoPorDia[dia] += m.tipo === 'cobro' ? m.monto : -m.monto
    }

    const dias: SaldoDiario[] = []
    let saldo = acumulado
    let piso = Infinity
    let pisoFecha = ''
    for (let d = 0; d < 7; d++) {
      const fecha = new Date(inicio)
      fecha.setDate(fecha.getDate() + d)
      saldo += netoPorDia[d]
      const fechaISO = fechaLocalISO(fecha)
      dias.push({ fecha: fechaISO, movimiento: netoPorDia[d], saldo })
      if (saldo < piso) {
        piso = saldo
        pisoFecha = fechaISO
      }
    }

    totalesPorSemana[i].piso = piso
    totalesPorSemana[i].pisoFecha = pisoFecha
    saldosDiariosPorSemana.push(dias)
    acumulado = saldo
    totalesPorSemana[i].saldoAcumulado = acumulado
  }

  for (const lista of movimientosPorSemana) lista.sort((a, b) => a.fecha.localeCompare(b.fecha))
  return {
    semanas,
    totalesPorSemana,
    movimientosPorSemana,
    saldosDiariosPorSemana,
    vencidos,
    aFuturo,
    saldoInicial,
  }
}

export type EstadoSemana = 'ok' | 'atencion' | 'critico'

/**
 * El colchón contra el que se mide el piso: una semana de gastos fijos.
 *
 * No es el colchón de tres meses de la pantalla de Inversiones, que responde otra pregunta
 * (cuánta plata sobra para invertir). Acá la pregunta es si la semana que viene se llega, y el
 * umbral razonable es lo que esa misma semana se va a comer en sueldos, alquiler e impuestos.
 */
export function colchonSemanal(gastosFijosMensuales: number): number {
  return (Math.max(0, gastosFijosMensuales) * 12) / 52
}

/**
 * El semáforo de la semana mira el piso, no el cierre.
 *
 * Mirar el cierre es justamente lo que esconde el problema: la semana termina bien y el jueves
 * igual no alcanzó. En rojo cuando algún día la caja queda en negativo —ahí el cheque rebota—, en
 * amarillo cuando no llega a negativo pero se mete dentro del colchón, y en verde cuando ni eso.
 *
 * Con gastos fijos sin cargar el colchón es 0 y el amarillo no aparece: queda el rojo, que es el
 * aviso que de verdad importa.
 */
export function estadoDeSemana(piso: number, colchon: number): EstadoSemana {
  if (piso < 0) return 'critico'
  if (piso < colchon) return 'atencion'
  return 'ok'
}

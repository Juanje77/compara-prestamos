// Qué copias de seguridad se conservan y cuáles se borran.
//
// Antes era una sola regla: una copia por día y quedate con las últimas 14. Con eso, perder una
// jornada de trabajo significaba volver a la copia de la mañana, porque no había nada en el medio.
//
// Guardar más seguido sin cambiar la regla sería peor, no mejor: copias cada dos horas comiéndose
// las 14 posiciones dejan un día de historia y borran las dos semanas de red de seguridad. Y como
// las copias que el usuario pide a mano viven en la MISMA lista, también se las llevaban puestas
// — justo las que alguien guardó a propósito antes de tocar algo delicado.
//
// Por eso la política tiene tres partes que conviven:
//   · las últimas RECIENTES automáticas, para poder volver a hace un rato;
//   · la última de cada uno de los últimos DIAS días, para la red de semanas;
//   · las manuales, con su propio cupo, que nunca las desaloja una automática.

export interface EntradaBackup {
  /** YYYY-MM-DD o YYYY-MM-DDTHH-MM. Los dos empiezan por la fecha: ordenar por id es ordenar en
   * el tiempo. */
  id: string
  creadoEn: number
  manual?: boolean
}

/** Cada cuántas horas se guarda una copia automática mientras se trabaja. */
export const CADA_HORAS = 2
/** Cuántas automáticas recientes se conservan enteras: a 2 horas, un día entero hacia atrás. */
export const RECIENTES = 12
/** De cuántos días se conserva al menos una copia. */
export const DIAS = 14
/** Cupo propio de las copias pedidas a mano. */
export const MAX_MANUALES = 10

/** El día de un id, que es siempre lo que está antes de la T. */
export function diaDe(id: string): string {
  return id.split('T')[0]
}

/**
 * El id de la franja horaria en la que estamos. Mientras no cambie la franja no se guarda una
 * copia nueva, así que trabajar tres horas seguidas deja dos copias y no doscientas.
 *
 * Va en UTC igual que los ids que ya existían: mezclarlo con hora local rompería el orden
 * cronológico entre las copias viejas y las nuevas, que es lo único que hace que ordenar por id
 * funcione.
 */
export function idDeFranja(ahora = new Date(), cadaHoras = CADA_HORAS): string {
  const dia = ahora.toISOString().slice(0, 10)
  const franja = Math.floor(ahora.getUTCHours() / cadaHoras) * cadaHoras
  return `${dia}T${String(franja).padStart(2, '0')}-00`
}

export interface Reparto {
  conservar: EntradaBackup[]
  borrar: EntradaBackup[]
}

/**
 * Reparte las copias en las que quedan y las que se borran.
 *
 * Nunca borra una copia manual por culpa de las automáticas: tienen cupos separados. Y una copia
 * que entra por más de una regla —la última de hoy es además una de las recientes— se cuenta una
 * sola vez.
 */
export function repartirBackups(
  entradas: EntradaBackup[],
  { recientes = RECIENTES, dias = DIAS, maxManuales = MAX_MANUALES } = {},
): Reparto {
  // De la más nueva a la más vieja. El id manda: empieza por la fecha y la hora.
  const porFecha = [...entradas].sort((a, b) => b.id.localeCompare(a.id))
  const automaticas = porFecha.filter((b) => !b.manual)
  const manuales = porFecha.filter((b) => b.manual)

  const quedan = new Set<string>()
  for (const b of automaticas.slice(0, recientes)) quedan.add(b.id)

  // Una por día: la última de cada día, para los días más recientes.
  const ultimaDelDia = new Map<string, EntradaBackup>()
  for (const b of automaticas) {
    const dia = diaDe(b.id)
    if (!ultimaDelDia.has(dia)) ultimaDelDia.set(dia, b)
  }
  for (const b of [...ultimaDelDia.values()].slice(0, dias)) quedan.add(b.id)

  for (const b of manuales.slice(0, maxManuales)) quedan.add(b.id)

  return {
    conservar: porFecha.filter((b) => quedan.has(b.id)),
    borrar: porFecha.filter((b) => !quedan.has(b.id)),
  }
}

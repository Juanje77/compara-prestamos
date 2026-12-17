// Buscar y filtrar cheques.
//
// Una empresa con chequera propia junta cientos de cheques por año, y la lista entera deja de
// servir: para encontrar uno hay que recorrerla a ojo. Acá vive el filtro, aparte de la pantalla,
// porque la parte que puede fallar en silencio —que una búsqueda esconda un cheque que sí
// correspondía— se prueba mejor sin navegador.

import type { Cheque, EstadoCheque, TipoCheque } from './cfo'

export type FiltroTipoCheque = 'todos' | TipoCheque

/**
 * En qué situación está el cheque, agrupada como la mira quien trabaja con ellos.
 *
 * `cartera` son los que todavía te ocupan: están en tu poder y falta que pasen. `cerrados` son los
 * que ya no: cobrados, vendidos o endosados a un tercero — la plata ya se movió y el cheque dejó
 * de ser tuyo. Los tres van juntos porque la pregunta que se hace alguien es "¿esto ya está?", no
 * "¿cómo terminó?".
 *
 * Los rechazados quedan APARTE y no entran en "cerrados" a propósito: un cheque rechazado no está
 * resuelto, es un problema abierto. Esconderlo entre los que ya pasaron es la forma más fácil de
 * olvidarse de reclamarlo.
 */
export type FiltroEstadoCheque = 'todos' | 'cartera' | 'cerrados' | 'rechazados'

const ESTADOS_CERRADOS: EstadoCheque[] = ['cobrado', 'vendido', 'entregado']

export function coincideEstado(estado: EstadoCheque, filtro: FiltroEstadoCheque): boolean {
  switch (filtro) {
    case 'todos':
      return true
    case 'cartera':
      return estado === 'cartera'
    case 'cerrados':
      return ESTADOS_CERRADOS.includes(estado)
    case 'rechazados':
      return estado === 'rechazado'
  }
}

/** Cuántos cheques hay en cada situación, para poder mostrarlo al lado de cada filtro: que el
 * número esté a la vista es lo que evita que alguien crea que un cheque se borró cuando en
 * realidad está en otra solapa. */
export function contarPorEstado(cheques: Cheque[]): Record<FiltroEstadoCheque, number> {
  return {
    todos: cheques.length,
    cartera: cheques.filter((c) => coincideEstado(c.estado, 'cartera')).length,
    cerrados: cheques.filter((c) => coincideEstado(c.estado, 'cerrados')).length,
    rechazados: cheques.filter((c) => coincideEstado(c.estado, 'rechazados')).length,
  }
}

/** Sin acentos, sin mayúsculas y sin puntos: así "Nacion" encuentra "Nación" y "1.234" encuentra
 * el cheque número 1234, que es como la gente los escribe de memoria. */
export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[.\s]+/g, ' ')
    .trim()
}

/**
 * Los cheques que hay que mostrar, ordenados por fecha de cobro.
 *
 * La búsqueda mira todo lo que uno recuerda de un cheque: a nombre de quién está, el banco, el
 * número, a quién se lo endosó y el importe. El importe entra como texto para que "400" encuentre
 * tanto $400.000 como $4.000 — escribir más dígitos achica la lista, que es como se busca de
 * verdad.
 */
export function filtrarCheques(
  cheques: Cheque[],
  {
    tipo = 'todos',
    estado = 'todos',
    busqueda = '',
  }: { tipo?: FiltroTipoCheque; estado?: FiltroEstadoCheque; busqueda?: string } = {},
): Cheque[] {
  const q = normalizar(busqueda)
  return cheques
    .filter((c) => tipo === 'todos' || c.tipo === tipo)
    .filter((c) => coincideEstado(c.estado, estado))
    .filter((c) => {
      if (!q) return true
      const campos = [c.contraparte, c.banco, c.numero ?? '', c.endosadoA ?? '', String(Math.round(c.monto))]
      return campos.some((campo) => normalizar(campo).includes(q))
    })
    .sort((a, b) => a.fechaCobro.localeCompare(b.fechaCobro))
}

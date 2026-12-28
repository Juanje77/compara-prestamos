// El chat rápido: entiende una frase escrita a mano y la convierte en algo concreto.
//
// SIN modelo de lenguaje, a propósito. Es un intérprete de palabras: reconoce verbos, importes,
// fechas, medios de pago y nombres que ya existen en la cuenta. Eso tiene tres consecuencias que
// son todo el motivo de hacerlo así: no cuesta nada por mensaje, no manda los saldos de la empresa
// a ningún servidor (corre entero en el navegador), y hace siempre lo mismo ante la misma frase,
// que es lo que permite testearlo.
//
// El precio es que entiende lo que está escrito acá y nada más. Por eso la regla de oro: cuando no
// entiende, LO DICE. Nunca adivina un importe ni elige una contraparte "parecida" por su cuenta
// —en una app de finanzas, una interpretación optimista es un saldo mal cargado—. Si duda entre
// dos clientes, pregunta cuál.

import type { MedioCobro, MedioPago, TipoFactura, TipoMovimientoDiario } from './cfo'
import { SIN_IDENTIFICAR } from './identidadContraparte'

// ---------------------------------------------------------------------------
// Importes
// ---------------------------------------------------------------------------

/** Multiplicadores de la forma en que se habla de plata acá. "50 lucas" son 50.000. */
const MULTIPLICADORES: Array<[RegExp, number]> = [
  [/\b(?:lucas?|lk|k)\b/, 1_000],
  [/\bmil\b/, 1_000],
  [/\b(?:millones?|palos?|m)\b/, 1_000_000],
]

/**
 * Saca el importe de una frase. Devuelve null si no hay ninguno o si hay más de uno —dos números
 * sueltos son ambiguos ("pagué 2 facturas de 30.000" no es lo mismo que "pagué 30.000 el 2"), y
 * ante la ambigüedad esto pregunta en vez de elegir.
 *
 * Entiende el formato argentino: el punto separa miles y la coma decimales. "1.250,50" son mil
 * doscientos cincuenta con cincuenta, no 1,25.
 */
export function leerImporte(texto: string): number | null {
  const limpio = texto.toLowerCase()
  // Un número con puntos de miles y/o coma decimal, opcionalmente con $ adelante.
  const encontrados = [...limpio.matchAll(/\$?\s*(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d+(?:,\d+)?|\d+)/g)]
  if (encontrados.length === 0) return null

  const numeros = encontrados.map((m) => {
    const crudo = m[1]
    const normalizado = crudo.includes('.') && crudo.includes(',')
      ? crudo.replace(/\./g, '').replace(',', '.')
      : crudo.includes('.')
        // Solo puntos: son miles si agrupan de a tres (1.250), decimales si no (1.5)
        ? /^\d{1,3}(\.\d{3})+$/.test(crudo) ? crudo.replace(/\./g, '') : crudo
        : crudo.replace(',', '.')
    return { valor: Number(normalizado), fin: (m.index ?? 0) + m[0].length }
  })

  // Un número seguido de "lucas"/"mil"/"palos" se multiplica. Se mira solo lo que viene justo
  // después, para no agarrar un "mil" que pertenece a otro número de la frase.
  const conMultiplicador = numeros.map(({ valor, fin }) => {
    const cola = limpio.slice(fin, fin + 12)
    for (const [patron, factor] of MULTIPLICADORES) {
      if (patron.test(cola)) return valor * factor
    }
    return valor
  })

  // Las fechas no son importes: "el 3/12" o "el 15" no se cuentan como plata.
  const soloPlata = conMultiplicador.filter((n) => n > 0)
  if (soloPlata.length !== 1) return null
  return soloPlata[0]
}

// ---------------------------------------------------------------------------
// Fechas
// ---------------------------------------------------------------------------

const DIA_MS = 24 * 60 * 60 * 1000

function iso(fecha: Date): string {
  return fecha.toISOString().slice(0, 10)
}

/** "hoy", "ayer", "anteayer", "3/12", "el 3 de diciembre". Por defecto, hoy. */
export function leerFecha(texto: string, hoyISO: string): string {
  const t = texto.toLowerCase()
  const hoy = new Date(`${hoyISO}T00:00:00`)

  if (/\banteayer\b|\bantes de ayer\b/.test(t)) return iso(new Date(hoy.getTime() - 2 * DIA_MS))
  if (/\bayer\b/.test(t)) return iso(new Date(hoy.getTime() - DIA_MS))
  if (/\bmañana\b/.test(t)) return iso(new Date(hoy.getTime() + DIA_MS))

  // 3/12 o 3/12/2026 — día/mes al modo argentino, nunca mes/día.
  const barras = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/)
  if (barras) {
    const dia = Number(barras[1])
    const mes = Number(barras[2])
    const anioCrudo = barras[3]
    const anio = anioCrudo ? (anioCrudo.length === 2 ? 2000 + Number(anioCrudo) : Number(anioCrudo)) : hoy.getFullYear()
    if (dia >= 1 && dia <= 31 && mes >= 1 && mes <= 12) {
      return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
    }
  }
  return hoyISO
}

// ---------------------------------------------------------------------------
// Medios de pago
// ---------------------------------------------------------------------------

export function leerMedioPago(texto: string): MedioPago | undefined {
  const t = texto.toLowerCase()
  if (/\bcheque?s?\b|\becheq\b/.test(t)) return 'cheque'
  if (/\btransferencia\b|\btransfer\b|\btransferi|\bbanco\b|\bmp\b|\bmercado ?pago\b/.test(t)) return 'transferencia'
  if (/\befectivo\b|\bcaja\b|\bcontado\b|\bmano\b/.test(t)) return 'caja'
  return undefined
}

export function leerMedioCobro(texto: string): MedioCobro | undefined {
  const t = texto.toLowerCase()
  if (/\bqr\b/.test(t)) return 'qr'
  if (/\bd[ée]bito\b/.test(t)) return 'debito'
  if (/\bcr[ée]dito\b|\btarjeta\b/.test(t)) return 'credito'
  if (/\btransferencia\b|\btransfer\b|\btransferi|\bmp\b|\bmercado ?pago\b/.test(t)) return 'transferencia'
  if (/\befectivo\b|\bcaja\b|\bcontado\b/.test(t)) return 'efectivo'
  return undefined
}

// ---------------------------------------------------------------------------
// Contrapartes: se busca entre las que YA existen, nunca se inventa una
// ---------------------------------------------------------------------------

/** Sin tildes, sin puntuación y en minúsculas, para comparar "Metalúrgica" con "metalurgica". */
export function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export interface CoincidenciaContraparte {
  /** Las que coincidieron. Si hay más de una, el chat pregunta cuál en vez de elegir. */
  candidatas: string[]
}

/**
 * Busca en la frase alguna de las contrapartes conocidas. Compara por palabras: alcanza con que
 * una palabra distintiva del nombre aparezca en la frase ("metalúrgica" encuentra a "METALURGICA
 * DEL SUR SOCIEDAD ANONIMA"), porque nadie escribe la razón social entera en un chat.
 */
export function buscarContraparte(texto: string, conocidas: string[]): CoincidenciaContraparte {
  const t = normalizar(texto)
  const palabrasDeLaFrase = new Set(t.split(' '))
  // Palabras que no distinguen a nadie: están en media guía de razones sociales.
  const VACIAS = new Set(['sa', 'srl', 'sas', 'sociedad', 'anonima', 'de', 'del', 'la', 'el', 'y', 'cia', 'responsabilidad', 'limitada'])

  const candidatas = conocidas.filter((nombre) => {
    const palabras = normalizar(nombre).split(' ').filter((p) => p.length > 2 && !VACIAS.has(p))
    if (palabras.length === 0) return false
    return palabras.some((p) => palabrasDeLaFrase.has(p))
  })
  // Si una coincidencia contiene a otra, gana la más específica; pero si son nombres distintos,
  // se devuelven las dos y decide la persona.
  return { candidatas: [...new Set(candidatas)] }
}

// ---------------------------------------------------------------------------
// Lo que el chat entiende
// ---------------------------------------------------------------------------

export type Comando =
  | { tipo: 'movimiento'; movimiento: TipoMovimientoDiario; monto: number; fecha: string; concepto: string; medioCobro?: MedioCobro }
  | { tipo: 'pago-cuenta'; lado: TipoFactura; contraparte: string; monto: number; fecha: string; medioPago?: MedioPago }
  | { tipo: 'consulta-saldo'; lado: TipoFactura; contraparte?: string }
  | { tipo: 'consulta-caja' }
  | { tipo: 'consulta-cheques' }
  | { tipo: 'consulta-semana'; lado: TipoFactura | 'todo' }
  | { tipo: 'ayuda' }
  | { tipo: 'elegir-contraparte'; opciones: string[]; parcial: Omit<Extract<Comando, { tipo: 'pago-cuenta' }>, 'contraparte'> }
  | { tipo: 'no-entendido'; motivo: string }

export interface Contexto {
  clientes: string[]
  proveedores: string[]
  hoyISO: string
}

const COBRO = /\bcobr[ée]|\bcobramos\b|\bme pag[óo]\b|\bentr[óo]\b|\bingres[óo]\b|\brecib[íi]\b/
const PAGO = /\bpagu[ée]\b|\bpagamos\b|\ble pagu[ée]\b|\bsali[óo]\b|\babon[ée]\b/
const VENTA = /\bvend[íi]\b|\bventa\b|\bvendimos\b/
const GASTO = /\bgast[ée]\b|\bgasto\b|\bcompr[ée]\b|\bcompra\b/

/**
 * Interpreta la frase. Devuelve siempre algo: en el peor caso un 'no-entendido' que explica qué
 * fue lo que no pudo sacar, para que la persona corrija esa parte y no vuelva a escribir todo.
 */
export function interpretar(texto: string, ctx: Contexto): Comando {
  const t = normalizar(texto)
  if (t.length === 0) return { tipo: 'no-entendido', motivo: 'Escribí algo y te digo qué entiendo.' }
  if (/^(ayuda|help|que podes hacer|que sabes hacer|\?)$/.test(t)) return { tipo: 'ayuda' }

  const esCobro = COBRO.test(t) || VENTA.test(t)
  const esPago = PAGO.test(t) || GASTO.test(t)

  // Las consultas se miran ANTES que las cargas: "cuánto me deben" lleva "deben" pero no carga
  // nada. Y se vuelven a mirar después, como red: una frase sin verbo de carga que habla de
  // cheques o de caja es una pregunta aunque no lleve signo de interrogación —nadie los escribe—.
  const preguntaExplicita =
    /\bcuanto\b|\bcuant[oa]s\b|\bque tengo\b|\bque hay\b|\bcual es\b|\bcomo (vengo|estoy|voy)\b/.test(t) ||
    /^(que|cuales|cuanto)\b/.test(t) ||
    /\?$/.test(texto.trim())
  if (preguntaExplicita || (!esCobro && !esPago)) {
    const consulta = interpretarConsulta(texto, t, ctx)
    if (consulta) return consulta
  }

  // --- Cargas ---
  const monto = leerImporte(texto)
  const fecha = leerFecha(texto, ctx.hoyISO)

  if (!esCobro && !esPago) {
    return {
      tipo: 'no-entendido',
      motivo: 'No reconocí qué querés hacer. Probá empezando con "cobré", "pagué", "vendí" o "gasté", o preguntá "cuánto me debe …".',
    }
  }
  if (monto === null) {
    return {
      tipo: 'no-entendido',
      motivo: 'No encontré un importe claro. Poné uno solo, por ejemplo "cobré 50.000" o "cobré 50 lucas".',
    }
  }

  // ¿Va contra una cuenta corriente (hay una contraparte conocida) o es un movimiento de caja?
  const lado: TipoFactura = esCobro ? 'emitida' : 'recibida'
  const conocidas = lado === 'emitida' ? ctx.clientes : ctx.proveedores
  const { candidatas } = buscarContraparte(texto, conocidas)
  const medioPago = leerMedioPago(texto)

  if (candidatas.length > 1) {
    return { tipo: 'elegir-contraparte', opciones: candidatas, parcial: { tipo: 'pago-cuenta', lado, monto, fecha, medioPago } }
  }
  if (candidatas.length === 1) {
    return { tipo: 'pago-cuenta', lado, contraparte: candidatas[0], monto, fecha, medioPago }
  }

  // Sin contraparte conocida: es un ingreso o gasto de caja.
  return {
    tipo: 'movimiento',
    movimiento: esCobro ? 'ingreso' : 'gasto',
    monto,
    fecha,
    concepto: conceptoDe(texto),
    medioCobro: esCobro ? leerMedioCobro(texto) : undefined,
  }
}

/** Devuelve la consulta que reconoce en la frase, o null si no habla de ninguno de los temas que
 * el chat sabe contestar. Separado de interpretar() para poder mirarlo dos veces: por el signo de
 * pregunta y, si no hay verbo de carga, por el tema del que habla. */
function interpretarConsulta(texto: string, t: string, ctx: Contexto): Comando | null {
  if (/\bcheques?\b/.test(t)) return { tipo: 'consulta-cheques' }
  if (/\bsemana\b/.test(t)) {
    const lado = /\bcobrar\b|\bcobro\b/.test(t) ? 'emitida' : /\bpagar\b|\bpago\b/.test(t) ? 'recibida' : 'todo'
    return { tipo: 'consulta-semana', lado }
  }
  if (/\bcaja\b|\bplata\b|\bdisponible\b|\bcuentas?\b/.test(t) && !/\bcorriente\b/.test(t)) {
    return { tipo: 'consulta-caja' }
  }
  if (/\bdeb[eo]n?\b|\bdebemos\b|\badeuda\b|\bdeuda\b|\bcobrar\b|\bpagar\b|\bsaldo\b/.test(t)) {
    const lado: TipoFactura = /\bdebo\b|\bdebemos\b|\bpagar\b/.test(t) ? 'recibida' : 'emitida'
    const conocidas = lado === 'emitida' ? ctx.clientes : ctx.proveedores
    const { candidatas } = buscarContraparte(texto, conocidas)
    if (candidatas.length === 1) return { tipo: 'consulta-saldo', lado, contraparte: candidatas[0] }
    if (candidatas.length > 1) {
      return { tipo: 'elegir-contraparte', opciones: candidatas, parcial: { tipo: 'pago-cuenta', lado, monto: 0, fecha: ctx.hoyISO } }
    }
    return { tipo: 'consulta-saldo', lado }
  }
  return null
}

/** El texto que queda como concepto, sacándole el verbo, el importe y el medio. Si no queda nada
 * legible, queda marcado como sin identificar en vez de quedar vacío. */
function conceptoDe(texto: string): string {
  const limpio = texto
    .replace(/\$?\s*\d[\d.,]*/g, ' ')
    .replace(/\b(cobr[ée]|cobramos|pagu[ée]|pagamos|vend[íi]|gast[ée]|compr[ée]|abon[ée]|recib[íi]|me pag[óo]|entr[óo]|sali[óo])\b/gi, ' ')
    .replace(/\b(lucas?|mil|millones?|palos?|de|en|por|con|hoy|ayer|anteayer|efectivo|caja|contado|transferencia|transfer|cheque|qr|d[ée]bito|cr[ée]dito|tarjeta|banco)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  // Sin concepto legible queda SIN_IDENTIFICAR y no una frase cualquiera: facturaDesdeMovimientoDiario
  // copia el concepto a `contraparte`, así que ese texto terminaba figurando como si fuera un
  // cliente en la lista de Clientes. Ver identidadContraparte.ts.
  return limpio.length >= 3 ? limpio.charAt(0).toUpperCase() + limpio.slice(1) : SIN_IDENTIFICAR
}

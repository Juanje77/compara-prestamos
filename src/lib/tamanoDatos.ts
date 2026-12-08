// Cuánto ocupan los datos de una empresa contra el tope de Firestore.
//
// Firestore no acepta un documento de más de 1 MiB, y esta app guarda cada bloque del negocio en
// UN documento (ver negocioBloques.ts). O sea que hay un techo real: pasado ese punto, el guardado
// se rechaza. El guardado avisa cuando eso pasa, pero enterarse al chocar es tarde: la persona ya
// cargó el comprobante que no entró.
//
// De ahí este archivo. Mide lo mismo que se guarda —los bloques que arma partirNegocio— y avisa
// cuando se está acercando, con tiempo para migrar los datos antes de que algo falle.
//
// La medición es una aproximación por JSON, no el cálculo exacto de Firestore (que suma el nombre
// de cada campo más su valor, con su propia tabla de tamaños por tipo). Queda unos puntos por
// debajo del real, y por eso el umbral de aviso está en el 70% y no en el 95%: el margen absorbe
// la diferencia.

import { partirNegocio } from './negocioBloques'
import type { BloqueDatos } from './permisos'

/** El tope duro de Firestore por documento: 1 MiB. No es configurable ni se puede pedir más. */
export const LIMITE_DOCUMENTO = 1_048_576

/** Desde acá se avisa. Deja margen para seguir operando meses mientras se resuelve. */
export const UMBRAL_AVISO = 0.7
/** Desde acá el aviso pasa a ser urgente: queda poco antes de que un guardado se rechace. */
export const UMBRAL_CRITICO = 0.9

export type NivelOcupacion = 'ok' | 'aviso' | 'critico'

export interface MedicionBloque {
  bloque: BloqueDatos | 'backup'
  bytes: number
  /** Del 0 al 1 sobre el tope de un documento. Puede pasar de 1: ahí ya no entra. */
  ocupacion: number
}

export function nivelDeOcupacion(ocupacion: number): NivelOcupacion {
  if (ocupacion >= UMBRAL_CRITICO) return 'critico'
  if (ocupacion >= UMBRAL_AVISO) return 'aviso'
  return 'ok'
}

function bytesDe(valor: unknown): number {
  if (valor === undefined) return 0
  // TextEncoder y no Buffer: esto corre en el navegador.
  return new TextEncoder().encode(JSON.stringify(valor)).length
}

/**
 * Mide cada bloque y además el documento del backup automático, que guarda el negocio ENTERO en un
 * solo documento y por eso choca contra el tope antes que cualquier bloque suelto.
 */
export function medirBloques(negocioData: object): MedicionBloque[] {
  const partido = partirNegocio(negocioData as Record<string, unknown>)
  const mediciones: MedicionBloque[] = (Object.keys(partido) as BloqueDatos[]).map((bloque) => {
    const bytes = bytesDe(partido[bloque])
    return { bloque, bytes, ocupacion: bytes / LIMITE_DOCUMENTO }
  })
  const bytesBackup = bytesDe(negocioData)
  mediciones.push({ bloque: 'backup', bytes: bytesBackup, ocupacion: bytesBackup / LIMITE_DOCUMENTO })
  return mediciones.sort((a, b) => b.bytes - a.bytes)
}

/** El bloque más lleno, que es el que define cuánto margen queda de verdad. */
export function peorBloque(mediciones: MedicionBloque[]): MedicionBloque | null {
  return mediciones.length > 0 ? mediciones.reduce((peor, m) => (m.ocupacion > peor.ocupacion ? m : peor)) : null
}

const NOMBRE_BLOQUE: Record<BloqueDatos | 'backup', string> = {
  comercial: 'comprobantes, pagos, remitos y stock',
  tesoreria: 'cuentas, cheques y movimientos',
  sueldos: 'sueldos',
  impuestos: 'impuestos',
  negocio: 'datos del negocio',
  semana: 'planilla semanal',
  backup: 'la copia de seguridad diaria',
}

export interface AvisoDeEspacio {
  nivel: Exclude<NivelOcupacion, 'ok'>
  titulo: string
  detalle: string
  porcentaje: number
}

/**
 * El aviso para mostrar en pantalla, o null si todavía hay margen de sobra.
 *
 * El texto dice qué hacer, no solo que hay un problema: un cartel que avisa de un límite sin decir
 * cómo salir de él solo genera angustia.
 */
export function avisoDeEspacio(negocioData: object): AvisoDeEspacio | null {
  const peor = peorBloque(medirBloques(negocioData))
  if (!peor) return null
  const nivel = nivelDeOcupacion(peor.ocupacion)
  if (nivel === 'ok') return null

  const porcentaje = Math.round(peor.ocupacion * 100)
  const que = NOMBRE_BLOQUE[peor.bloque]
  const comun =
    'Escribinos antes de llegar al tope y pasamos tus datos a un formato sin límite, sin perder nada.'

  if (nivel === 'critico') {
    return {
      nivel,
      porcentaje,
      titulo: `Estás al ${porcentaje}% del espacio de un bloque de datos`,
      detalle: `Lo que más ocupa es ${que}. Cuando se llene, lo que cargues va a dejar de guardarse en la nube (te lo vamos a avisar, y no se pierde: queda en este navegador). ${comun}`,
    }
  }
  return {
    nivel,
    porcentaje,
    titulo: `Vas por el ${porcentaje}% del espacio de un bloque de datos`,
    detalle: `Lo que más ocupa es ${que}. Todavía andás con margen, pero conviene resolverlo antes de llegar. ${comun}`,
  }
}

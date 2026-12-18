// Cuándo el guardado a la nube no puede esperar.
//
// El guardado espera un momento antes de salir. Eso no es un capricho: cada escritura manda el
// BLOQUE ENTERO —todos los comprobantes, todos los cheques—, que en una empresa cargada es casi
// un mega. Sin esa espera, escribir "1500000" en un campo dispararía siete escrituras de un mega,
// una por tecla. Además Firestore aguanta cerca de una escritura por segundo sobre el mismo
// documento: pasarse no lo hace más rápido, lo encola y lo vuelve más lento.
//
// Pero esperar tiene un costo real, y se pagó: un cliente cargó comprobantes, actualizó la app y
// perdió lo que todavía no había salido.
//
// La salida no es elegir entre las dos cosas, es distinguirlas. Agregar un comprobante, cobrar un
// cheque o borrar un pago son hechos: pasan una vez y hay que guardarlos YA. Escribir dentro de un
// campo son muchos cambios seguidos del mismo dato, y ahí la espera corresponde.
//
// La señal que los separa es la CANTIDAD de registros: cambia cuando aparece o desaparece algo, y
// no cambia mientras se corrige un valor.

/** Las listas cuyo largo delata que pasó un hecho y no una corrección. */
const LISTAS = [
  'facturas',
  'pagos',
  'cheques',
  'remitos',
  'anticipos',
  'productos',
  'movimientosStock',
  'movimientosTesoreria',
  'movimientosBancarios',
  'movimientosDiarios',
  'cuentas',
  'deudas',
  'bienes',
  'empleados',
] as const

export function contarRegistros(datos: Record<string, unknown> | null | undefined): number {
  if (!datos) return 0
  let total = 0
  for (const clave of LISTAS) {
    const valor = datos[clave]
    if (Array.isArray(valor)) total += valor.length
  }
  return total
}

/**
 * Si este cambio tiene que salir sin esperar.
 *
 * Sin un conteo anterior con el que comparar —el primer guardado de la sesión— se espera: puede
 * ser el acomodo inicial del estado, no algo que la persona acaba de hacer.
 */
export function esCambioUrgente(conteoPrevio: number | null, conteoActual: number): boolean {
  if (conteoPrevio === null) return false
  return conteoActual !== conteoPrevio
}

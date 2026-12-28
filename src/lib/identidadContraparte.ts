// Quién es quién: cómo se decide que dos contrapartes son la misma.
//
// Por qué existe: todas las agrupaciones del sistema (Clientes, Proveedores, el ranking y las
// cuentas corrientes) usaban el texto crudo de `contraparte` como clave de su Map. Por eso
// "CLIENTES" y "clientes" figuraban como dos clientes distintos, igual que "BARBERIA" y
// "barberia". La función para normalizar ya existía, pero sólo dentro de arcaImport.ts y sólo para
// emparejar lo importado: nunca llegó a la agrupación.
//
// Nada de esto cambia lo guardado. El nombre se sigue almacenando tal como lo escribió el usuario;
// lo único que se normaliza es la clave con la que se comparan, que no se guarda en ningún lado.

/** Lo que queda como contraparte cuando no hay ninguna: no es un cliente ni un proveedor. */
export const SIN_IDENTIFICAR = 'Sin identificar'

/**
 * Textos que significan "no había contraparte".
 *
 * El chat venía guardando "Movimiento cargado desde el chat" como concepto cuando no lograba leer
 * ninguno, y facturaDesdeMovimientoDiario lo copia a `contraparte` (cfo.ts): por eso aparecía como
 * si fuera un cliente. Reconocerlo acá hace que los registros que ya existen salgan de la lista
 * sin tener que tocar un solo dato guardado.
 */
const SIN_CONTRAPARTE = new Set(['movimiento cargado desde el chat', 'sin identificar', ''])

/**
 * El nombre reducido a lo que importa para compararlo: sin mayúsculas, sin acentos y con un solo
 * espacio entre palabras. NO se guarda: es sólo la clave de comparación.
 */
export function normalizarNombre(valor: string): string {
  return valor
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

export function esSinIdentificar(contraparte: string): boolean {
  return SIN_CONTRAPARTE.has(normalizarNombre(contraparte))
}

/**
 * Con qué se compara una contraparte.
 *
 * Si hay CUIT, manda el CUIT: dos razones sociales escritas distinto con el mismo CUIT son la misma
 * persona, y es el único dato que lo dice con certeza. Un CUIT incompleto se ignora y se cae al
 * nombre — medio CUIT no identifica a nadie, y usarlo partiría un cliente en dos.
 */
export function claveContraparte(contraparte: string, cuit?: string): string {
  const digitos = (cuit ?? '').replace(/\D/g, '')
  if (digitos.length === 11) return `cuit:${digitos}`
  return `nombre:${normalizarNombre(contraparte)}`
}

/**
 * Con cuál de las formas de escribir un nombre se muestra el grupo: la que más veces aparece, y
 * ante empate la primera que se cargó. Siempre una que el usuario escribió — nunca una versión
 * normalizada, que se vería como un error de la app.
 */
export function nombreParaMostrar(variantes: string[]): string {
  if (variantes.length === 0) return SIN_IDENTIFICAR
  const veces = new Map<string, number>()
  for (const v of variantes) veces.set(v, (veces.get(v) ?? 0) + 1)
  let elegido = variantes[0]
  let maximo = veces.get(elegido) ?? 0
  for (const v of variantes) {
    const n = veces.get(v) ?? 0
    // Estrictamente mayor: ante empate gana el que ya estaba, que es el primero que se cargó.
    if (n > maximo) {
      elegido = v
      maximo = n
    }
  }
  return elegido
}

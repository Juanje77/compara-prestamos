// Si lo que está en pantalla ya llegó a la nube o todavía no.
//
// Existe por un caso concreto que costó un día de trabajo: la persona aprieta "Actualizar" cuando
// aparece el aviso de versión nueva, la página se recarga, y los cambios de los últimos segundos
// —o de toda la sesión, si la sincronización estaba caída— nunca habían salido. Recargar con algo
// pendiente es la forma más fácil de perder datos sin que nadie se entere.
//
// Vive aparte de React a propósito: el aviso de versión nueva está fuera del árbol de la app (no
// depende de en qué pantalla estés), así que no puede recibir esto por props.

export type EstadoGuardado =
  /** Todo lo que está en pantalla ya está confirmado en la nube. */
  | 'guardado'
  /** Hay cambios esperando salir. Son segundos, pero son segundos de datos reales. */
  | 'pendiente'
  /** La nube no respondió: no se está guardando nada, por más que se siga trabajando. */
  | 'sin-sincronizar'

let estado: EstadoGuardado = 'guardado'
const oyentes = new Set<(e: EstadoGuardado) => void>()

export function estadoGuardadoActual(): EstadoGuardado {
  return estado
}

export function fijarEstadoGuardado(nuevo: EstadoGuardado): void {
  if (nuevo === estado) return
  estado = nuevo
  for (const oyente of oyentes) oyente(estado)
}

export function suscribirAEstadoGuardado(oyente: (e: EstadoGuardado) => void): () => void {
  oyentes.add(oyente)
  return () => {
    oyentes.delete(oyente)
  }
}

/** Si recargar ahora puede perder algo. Es la pregunta que hace el aviso de versión nueva. */
export function recargarPuedePerderDatos(): boolean {
  return estado !== 'guardado'
}

/** Solo para los tests: deja el módulo como recién cargado. */
export function reiniciarEstadoGuardado(): void {
  estado = 'guardado'
  oyentes.clear()
}

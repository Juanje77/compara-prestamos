// Por qué falló un backup, y si hay que avisarle a la persona.
//
// El backup automático es best-effort: si falla no debe romper la carga de la app. Pero "no romper"
// no es lo mismo que "callarse". Antes el error se tragaba entero, así que una cuenta que había
// superado el tope de 1 MiB por documento se quedaba sin copias de seguridad en silencio, y nadie
// se enteraba hasta el día que necesitaba una.
//
// La distinción que importa: sin conexión es normal y se arregla solo en el próximo intento, no
// hay nada que avisar. Que el documento no entre, o que falten permisos, no se arregla solo.

export type MotivoFallo = 'sin-conexion' | 'demasiado-grande' | 'permisos' | 'otro'

export interface FalloBackup {
  motivo: MotivoFallo
  /** Si vale la pena interrumpir a la persona con esto. */
  avisar: boolean
  mensaje: string
}

/** Lo que trae el error de Firestore: `code` cuando es un FirebaseError, y el texto del mensaje. */
function pistas(error: unknown): { codigo: string; texto: string } {
  const e = error as { code?: unknown; message?: unknown } | null
  return {
    codigo: typeof e?.code === 'string' ? e.code : '',
    texto: typeof e?.message === 'string' ? e.message.toLowerCase() : String(error ?? '').toLowerCase(),
  }
}

export function clasificarFallo(error: unknown): FalloBackup {
  const { codigo, texto } = pistas(error)

  // Firestore rechaza un documento que pasa 1 MiB con invalid-argument y un mensaje que habla del
  // tamaño máximo. Se mira el texto además del código porque invalid-argument cubre otras cosas.
  if (texto.includes('maximum allowed size') || texto.includes('too large') || texto.includes('1048576')) {
    return {
      motivo: 'demasiado-grande',
      avisar: true,
      mensaje:
        'La copia de seguridad diaria dejó de hacerse: tus datos ya no entran en un solo documento. Lo que cargás se sigue guardando, pero sin copia. Escribinos y lo resolvemos.',
    }
  }

  if (codigo === 'unavailable' || codigo === 'deadline-exceeded' || texto.includes('offline') || texto.includes('network')) {
    return { motivo: 'sin-conexion', avisar: false, mensaje: 'Sin conexión: la copia se intenta de nuevo más tarde.' }
  }

  if (codigo === 'permission-denied' || texto.includes('permission')) {
    return {
      motivo: 'permisos',
      avisar: true,
      mensaje: 'La copia de seguridad diaria no se pudo guardar por un problema de permisos. Escribinos para revisarlo.',
    }
  }

  return {
    motivo: 'otro',
    avisar: true,
    mensaje: 'No se pudo guardar la copia de seguridad diaria. Si el aviso sigue mañana, escribinos.',
  }
}

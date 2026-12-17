// Dónde se crea la conexión a Firestore, una sola vez y con caché persistente.
//
// Por qué persistente: sin eso, Firestore guarda los cambios pendientes SOLO en memoria. Una
// escritura que arranca justo antes de que la página se cierre o se recargue —al apretar
// "Actualizar" cuando hay versión nueva, por ejemplo— nunca llega a salir, y se pierde sin dejar
// rastro. Con caché persistente queda anotada en el navegador y se manda sola al volver a abrir.
// Es exactamente el caso que le hizo perder un día de trabajo a un cliente.
//
// Antes esto se creaba en dos lugares (userSync y plan), cada uno con su getFirestore. Tiene que
// ser uno solo: initializeFirestore falla si alguien ya llamó a getFirestore antes, así que dos
// puntos de entrada significaban que cuál ganaba dependía del orden de carga.

import { app } from './firebase'
import type { Firestore } from 'firebase/firestore'

let instancia: Promise<Firestore | null> | null = null

/** La conexión, creada en el primer uso y reutilizada después. null sin Firebase configurado. */
export function obtenerDb(): Promise<Firestore | null> {
  if (!instancia) instancia = crear()
  return instancia
}

async function crear(): Promise<Firestore | null> {
  if (!app) return null
  const { initializeFirestore, getFirestore, persistentLocalCache, persistentMultipleTabManager } = await import(
    'firebase/firestore'
  )
  try {
    // Varias pestañas de la misma empresa son normales (una mirando cuentas corrientes, otra
    // cargando). El tab manager las coordina; sin él, la segunda pestaña se queda sin caché.
    return initializeFirestore(app, {
      localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
    })
  } catch {
    // Sin IndexedDB disponible (navegación privada en algunos navegadores, almacenamiento
    // bloqueado) o si alguien ya inicializó la conexión. Se sigue sin caché: perder la protección
    // es malo, no abrir la app es peor.
    return getFirestore(app)
  }
}

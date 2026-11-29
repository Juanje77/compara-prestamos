// Cuánto hace que la pantalla está esperando.
//
// Toda la carga de la app depende de cosas que pueden no contestar nunca: el servidor de
// autenticación, Firestore, la API. Con buena conexión tardan medio segundo; con una mala, o con
// una red que acepta la conexión y después no responde, no fallan — se quedan esperando. Y una
// promesa que no se resuelve ni se rechaza deja el cartel "Cargando…" para siempre.
//
// La respuesta no es adivinar el dato que falta: es dejar de mentir. Pasado un rato, la pantalla
// tiene que decir que algo no está respondiendo y dar un botón para reintentar, que es lo que
// cualquiera iba a hacer igual recargando a mano.

import { useEffect, useState } from 'react'

/** Después de `ms` esperando, devuelve true. Se reinicia cuando `esperando` vuelve a false. */
export function useEsperaLarga(esperando: boolean, ms = 6000): boolean {
  const [demorado, setDemorado] = useState(false)
  useEffect(() => {
    if (!esperando) {
      setDemorado(false)
      return
    }
    const reloj = setTimeout(() => setDemorado(true), ms)
    return () => clearTimeout(reloj)
  }, [esperando, ms])
  return demorado
}

/**
 * La misma promesa, pero que falla en vez de colgarse. Sin esto, una llamada que no contesta deja
 * esperando a quien la hizo para siempre: no entra ni al `then` ni al `catch`.
 *
 * El trabajo de fondo no se cancela —no se puede—, solo se deja de esperar por él.
 */
export function conLimite<T>(promesa: Promise<T>, ms: number, queEs: string): Promise<T> {
  return new Promise<T>((resolver, rechazar) => {
    const reloj = setTimeout(() => rechazar(new Error(`${queEs} no respondió en ${Math.round(ms / 1000)} segundos.`)), ms)
    promesa.then(
      (valor) => {
        clearTimeout(reloj)
        resolver(valor)
      },
      (error) => {
        clearTimeout(reloj)
        rechazar(error)
      },
    )
  })
}

import { beforeAll, describe, it } from 'vitest'
import type { RulesTestEnvironment } from '@firebase/rules-unit-testing'

// Que las reglas de Firestore hagan lo que dicen. Contra el emulador, con firestore.rules puesto.
//
// Las reglas son la ÚNICA frontera real: la app le habla directo a Firestore, así que cualquiera
// puede saltearse el código del navegador y pegarle a la base por su cuenta. Leer el archivo y
// que "se vea bien" no prueba nada — esto intenta los accesos indebidos y verifica que reboten.
//
// No corre en `npm test`: se saltea sola si no hay emulador. Para correrla: npm run test:emulador
//
// Vive en tests/ y no en src/ porque lee firestore.rules del disco, y el tsconfig de la app no
// tiene las APIs de Node a propósito: el código del navegador no debe poder usarlas.

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}
const EMULADOR = env.FIRESTORE_EMULATOR_HOST
const describeSiHayEmulador = EMULADOR ? describe : describe.skip

const DUENO = 'dueno-de-la-empresa'
const AJENO = 'otro-usuario-cualquiera'

describeSiHayEmulador('las reglas de Firestore', () => {
  let entorno: RulesTestEnvironment
  let assertFails: typeof import('@firebase/rules-unit-testing').assertFails
  let assertSucceeds: typeof import('@firebase/rules-unit-testing').assertSucceeds
  let doc: typeof import('firebase/firestore').doc
  let getDoc: typeof import('firebase/firestore').getDoc
  let setDoc: typeof import('firebase/firestore').setDoc

  beforeAll(async () => {
    const rut = await import('@firebase/rules-unit-testing')
    const fs = await import('firebase/firestore')
    const { readFileSync } = await import('node:fs')
    const [host, puerto] = EMULADOR!.split(':')
    entorno = await rut.initializeTestEnvironment({
      projectId: 'demo-reglas',
      firestore: { host, port: Number(puerto), rules: readFileSync('firestore.rules', 'utf8') },
    })
    ;({ assertFails, assertSucceeds } = rut)
    ;({ doc, getDoc, setDoc } = fs)
  })

  const comoDueno = () => entorno.authenticatedContext(DUENO).firestore()
  const comoAjeno = () => entorno.authenticatedContext(AJENO).firestore()
  const sinSesion = () => entorno.unauthenticatedContext().firestore()

  it('el dueño entra a lo suyo', async () => {
    const db = comoDueno()
    await assertSucceeds(setDoc(doc(db, 'users', DUENO, 'datos', 'comercial'), { facturas: [] }))
    await assertSucceeds(getDoc(doc(db, 'users', DUENO, 'datos', 'comercial')))
  })

  it('OTRO usuario NO puede leer los datos de una empresa ajena', async () => {
    // El caso que importa: tus clientes, tus importes, tus cheques.
    await assertFails(getDoc(doc(comoAjeno(), 'users', DUENO, 'datos', 'comercial')))
  })

  it('OTRO usuario NO puede escribir en una empresa ajena', async () => {
    await assertFails(setDoc(doc(comoAjeno(), 'users', DUENO, 'datos', 'comercial'), { facturas: [] }))
  })

  it('sin iniciar sesión no se lee nada', async () => {
    await assertFails(getDoc(doc(sinSesion(), 'users', DUENO, 'datos', 'comercial')))
  })

  it('las copias de seguridad son sólo del dueño', async () => {
    await assertSucceeds(setDoc(doc(comoDueno(), 'users', DUENO, 'backups', '2026-12-18'), { x: 1 }))
    await assertFails(getDoc(doc(comoAjeno(), 'users', DUENO, 'backups', '2026-12-18')))
  })

  it('el plan NO se puede escribir desde el navegador', async () => {
    // Si se pudiera, cualquiera se regalaría el plan Full sin pagar.
    await assertFails(setDoc(doc(comoDueno(), 'users', DUENO, 'meta', 'plan'), { plan: 'full' }))
  })

  it('los comprobantes emitidos no se pueden alterar desde el navegador', async () => {
    // Son el registro de lo que se emitió ante ARCA: los escribe el servidor y nadie más.
    await assertFails(setDoc(doc(comoDueno(), 'users', DUENO, 'emisiones', 'ref-1'), { estado: 'autorizado' }))
  })

  it('la colección de seguridad está cerrada hasta para el dueño', async () => {
    await assertFails(getDoc(doc(comoDueno(), 'users', DUENO, 'seguridad', 'mfa')))
    await assertFails(setDoc(doc(comoDueno(), 'users', DUENO, 'seguridad', 'mfa'), { x: 1 }))
  })
})

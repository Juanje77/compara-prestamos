import { beforeAll, describe, expect, it, vi } from 'vitest'

// Prueba de integración contra Firestore DE VERDAD, en el emulador local.
//
// Por qué hacía falta: el día que la app dejó de guardar había 826 tests en verde. Todos los de
// userSync corren contra un Firestore de mentira —un objeto que devuelve lo que se le pide—, así
// que prueban nuestra lógica y nada más. Lo que se rompió fue la conexión real.
//
// Esto escribe y lee documentos posta: si el nombre de un campo cambia, si un `undefined` rompe
// una escritura, si lo que se guarda no es lo que se lee, acá se nota.
//
// No corre en `npm test`: se saltea sola si no hay emulador. Para correrla:
//
//   npm run test:emulador
//
// Lo que NO cubre, y conviene tenerlo claro: el emulador corre en Node, así que nada de lo que
// pasa dentro del navegador —IndexedDB, la caché del SDK, el service worker— se ejercita acá. El
// error que rompió el guardado en producción fue justamente de ésos.

const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}
const EMULADOR = env.FIRESTORE_EMULATOR_HOST
const describeSiHayEmulador = EMULADOR ? describe : describe.skip

// userSync pide su conexión con getFirestore(app). Se intercepta SOLO esa función y el resto de
// Firestore queda real, para que la prueba ejercite el SDK de verdad: las escrituras, las lecturas
// y —esto es lo importante— las reglas de seguridad, que el emulador aplica igual que producción.
const { conexion } = vi.hoisted(() => ({ conexion: { db: null as unknown } }))
vi.mock('./firebase', () => ({ app: {}, firebaseHabilitado: true }))
vi.mock('firebase/firestore', async () => {
  const real = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore')
  return { ...real, getFirestore: () => conexion.db }
})

const UID = `prueba-${Date.now().toString(36)}`

describeSiHayEmulador('userSync contra Firestore real', () => {
  let guardarDatosUsuario: typeof import('./userSync').guardarDatosUsuario
  let cargarDatosUsuario: typeof import('./userSync').cargarDatosUsuario
  let guardarBackupAhora: typeof import('./userSync').guardarBackupAhora
  let cargarBackupAutomatico: typeof import('./userSync').cargarBackupAutomatico
  let leerDocumento: (ruta: string[]) => Promise<Record<string, unknown> | null>

  beforeAll(async () => {
    const { initializeTestEnvironment } = await import('@firebase/rules-unit-testing')
    const { doc, getDoc } = await vi.importActual<typeof import('firebase/firestore')>('firebase/firestore')
    const [host, puerto] = EMULADOR!.split(':')
    const entorno = await initializeTestEnvironment({
      projectId: 'demo-test',
      firestore: { host, port: Number(puerto) },
    })
    // Autenticado como el dueño de la cuenta: es el caso real. Las reglas del repositorio se
    // aplican tal cual, así que si una escritura legítima dejara de estar permitida, esto lo dice.
    const db = entorno.authenticatedContext(UID).firestore()
    conexion.db = db

    const modulo = await import('./userSync')
    guardarDatosUsuario = modulo.guardarDatosUsuario
    cargarDatosUsuario = modulo.cargarDatosUsuario
    guardarBackupAhora = modulo.guardarBackupAhora
    cargarBackupAutomatico = modulo.cargarBackupAutomatico
    leerDocumento = async (ruta) => {
      const snap = await getDoc(doc(db as never, ruta[0], ...ruta.slice(1)))
      return snap.exists() ? (snap.data() as Record<string, unknown>) : null
    }
  })

  /** Un negocio mínimo pero con las partes que importan: una cuenta en dólares y un comprobante. */
  function negocio(extra: Record<string, unknown> = {}) {
    return {
      ingresos: 0,
      meses: 6,
      montos: {},
      cuentas: [{ id: 'c1', nombre: 'Caja USD', saldo: 1_000, moneda: 'USD' }],
      deudas: [],
      facturas: [
        { id: 'f1', tipo: 'emitida', tipoComprobante: 'factura', contraparte: 'Cliente', monto: 100, fecha: '2026-12-18' },
      ],
      ...extra,
    } as never
  }

  it('lo que se guarda es lo que se lee', async () => {
    await guardarDatosUsuario(UID, { negocioData: negocio() })
    const leido = await cargarDatosUsuario(UID)
    expect(leido?.negocioData?.facturas).toHaveLength(1)
    expect(leido?.negocioData?.cuentas[0].nombre).toBe('Caja USD')
  })

  it('la cuenta se guarda en SU moneda, no convertida a pesos', async () => {
    // Guardar lo convertido escribiría pesos adentro de un campo que dice dólares. El dato
    // quedaría destruido y encima distinto según la cotización del día.
    const leido = await cargarDatosUsuario(UID)
    expect(leido?.negocioData?.cuentas[0].saldo).toBe(1_000)
    expect(leido?.negocioData?.cuentas[0].moneda).toBe('USD')
  })

  it('el campo del documento se llama `cuentas`', async () => {
    // Contra el documento real, no contra el código: si alguien renombrara el campo, lo ya escrito
    // en las cuentas de todos los clientes dejaría de encontrarse.
    const bloque = await leerDocumento(['users', UID, 'datos', 'tesoreria'])
    expect(bloque).not.toBeNull()
    expect(Object.keys(bloque!)).toContain('cuentas')
  })

  it('un undefined no rompe la escritura entera', async () => {
    // Firestore rechaza el documento COMPLETO si un campo vale undefined, no sólo ese campo. Pasó
    // en producción con un concepto sin texto y dejó de guardarse todo.
    const conUndefined = negocio({
      facturas: [
        { id: 'f2', tipo: 'emitida', tipoComprobante: 'factura', contraparte: 'X', monto: 1, fecha: '2026-12-18', numero: undefined },
      ],
    })
    await expect(guardarDatosUsuario(UID, { negocioData: conUndefined })).resolves.not.toThrow()
    const leido = await cargarDatosUsuario(UID)
    expect(leido?.negocioData?.facturas?.[0]?.id).toBe('f2')
  })

  it('una copia de seguridad se guarda y se recupera igual', async () => {
    const entrada = await guardarBackupAhora(UID, negocio({ nombreNegocio: 'Metalúrgica' }), [])
    const recuperado = await cargarBackupAutomatico(UID, entrada.id)
    expect(recuperado?.nombreNegocio).toBe('Metalúrgica')
    expect(recuperado?.cuentas[0].saldo).toBe(1_000)
  })

  it('guardar sólo los bloques permitidos no borra los demás', async () => {
    // Un empleado arranca con `empleados: []` porque no puede leer ese bloque. Si guardara todo,
    // estaría borrando la nómina.
    await guardarDatosUsuario(UID, { negocioData: negocio({ empleados: [{ id: 'e1', nombre: 'Ana' }] }) })
    await guardarDatosUsuario(UID, { negocioData: negocio({ empleados: [] }) }, ['comercial'])
    const sueldos = await leerDocumento(['users', UID, 'datos', 'sueldos'])
    expect((sueldos?.empleados as unknown[])?.length).toBe(1)
  })
})

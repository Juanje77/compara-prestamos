// Los fallos que YA pasaron en producción, convertidos en tests.
//
// Por qué este archivo existe aparte: el día que la app dejó de guardar había 826 tests en verde.
// Ninguno falló, porque todos prueban funciones puras y el error estaba en el CABLEADO — qué le
// pasa cada pantalla a cuál, qué nombre tiene el dato que se guarda, de dónde sale la copia de
// seguridad. Esa capa no se puede probar llamando a una función.
//
// Así que acá se lee el código como texto y se verifica que las decisiones que costaron caro
// sigan tomadas. Es menos elegante que un test normal y se rompe si alguien reacomoda el archivo,
// pero cuando falla el mensaje cuenta qué pasó la vez que esto estuvo mal, que es justamente lo
// que un comentario no alcanza a frenar.
//
// Lo que esto NO cubre, y hay que decirlo: nada de lo que pasa contra Firestore de verdad. Para
// eso hace falta el emulador, y es la deuda más grande que queda.

import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

// Vive en tests/ y no en src/ por una razón concreta: necesita leer archivos del disco, y el
// tsconfig de la app no tiene —ni debe tener— las APIs de Node, para que el código del navegador
// no pueda usarlas por error. Leerlos con el lector de Vite tampoco sirve: el plugin de Tailwind
// procesa index.css y devuelve vacío, así que los tokens de color no se podrían verificar.

function archivosDe(dir: string, extensiones: string[]): string[] {
  const salida: string[] = []
  for (const entrada of readdirSync(dir)) {
    const ruta = join(dir, entrada)
    if (statSync(ruta).isDirectory()) salida.push(...archivosDe(ruta, extensiones))
    else if (extensiones.some((e) => entrada.endsWith(e))) salida.push(ruta)
  }
  return salida
}

const FUENTES = new Map(
  archivosDe('src', ['.tsx', '.ts'])
    .filter((a) => !a.endsWith('.test.ts') && !a.endsWith('.test.tsx'))
    .map((a) => [a, readFileSync(a, 'utf8')] as const),
)

const empresasPage = readFileSync('src/pages/EmpresasPage.tsx', 'utf8')

// ---------------------------------------------------------------------------
// Colores inventados — "no se ve el botón" y "el panel está transparente"
// ---------------------------------------------------------------------------

describe('los colores que usa el código existen', () => {
  it('ningún var(--token) sin color de respaldo apunta a un token que no está definido', () => {
    const css = readFileSync('src/index.css', 'utf8')
    const definidos = new Set([...css.matchAll(/^\s*(--[a-z0-9-]+)\s*:/gm)].map((m) => m[1]))

    const usados = new Map<string, string>()
    for (const [archivo, texto] of FUENTES) {
      // Sólo los que NO traen alternativa: `var(--x, #fff)` funciona aunque --x no exista.
      for (const m of texto.matchAll(/var\((--[a-z0-9-]+)\s*\)/g)) {
        if (!definidos.has(m[1])) usados.set(m[1], archivo)
      }
    }

    // Dos veces pasó: var(--surface-0) dejó un panel transparente con el dashboard leyéndose por
    // debajo, y var(--accent) dejó un botón blanco sobre fondo blanco, invisible en tema claro.
    // Un color inválido el navegador lo descarta en silencio: no hay error, sólo algo que no se ve.
    expect([...usados.entries()].map(([t, a]) => `${t} en ${a}`)).toEqual([])
  })
})

// ---------------------------------------------------------------------------
// Monedas — "no me toma la caja en dólares"
// ---------------------------------------------------------------------------

describe('pesos y dólares no se mezclan', () => {
  it('lo que se guarda son las cuentas CRUDAS, en la moneda de cada una', () => {
    // Guardar las convertidas escribiría pesos adentro de un campo que dice dólares: el dato
    // quedaría destruido, y encima distinto según la cotización del día en que tocó guardar.
    expect(empresasPage).toContain('cuentas: cuentasCargadas')
  })

  it('el campo guardado sigue llamándose `cuentas`', () => {
    // Renombrarlo cambiaría el nombre del dato en Firestore y dejaría de encontrar lo que ya está
    // escrito en todas las cuentas de todos los clientes.
    expect(empresasPage).toMatch(/cuentas:\s*cuentasCargadas/)
    expect(empresasPage).not.toMatch(/cuentasCargadas:\s*cuentas/)
  })

  it('ya no existe el nombre ambiguo `cuentas`, que era la trampa', () => {
    // Mientras el nombre corto fueron las crudas, Cobranzas y pagos, el informe financiero y el
    // Excel del contador sumaron dólares como si fueran pesos, los tres sin que nadie lo notara.
    expect(empresasPage).not.toMatch(/=\{cuentas\}/)
    expect(empresasPage).not.toMatch(/\(cuentas[,)]/)
  })

  it('Cobranzas y pagos recibe las convertidas, porque suma la caja', () => {
    const bloque = empresasPage.slice(empresasPage.indexOf('<CobranzasPagosSemanal'))
    expect(bloque.slice(0, 1200)).toContain('cuentasConvertidas')
  })
})

// ---------------------------------------------------------------------------
// Copias de seguridad — "restauré y no volvieron mis datos"
// ---------------------------------------------------------------------------

describe('la copia de seguridad sirve para lo que existe', () => {
  it('copia lo que está en pantalla, no lo que trajo la nube', () => {
    // Salía del documento del servidor, así que si algo no llegaba a guardarse tampoco estaba en
    // la copia: era fiel a un estado que ya venía incompleto. Un cliente restauró y no recuperó
    // nada. Una copia que sale del servidor no sirve justo cuando más se la necesita.
    // Se mira de dónde SALE el dato, no cómo se llama la variable: la primera versión de este
    // test comprobaba que la llamada usara `paraGuardar`, y seguía pasando con
    // `const paraGuardar = d` — o sea, con el bug entero puesto de nuevo.
    expect(empresasPage).toMatch(/const paraGuardar = negocioEnPantalla\.current \?\? d/)
    const llamada = empresasPage.slice(
      empresasPage.indexOf('guardarBackupAutomaticoSiHaceFalta(uidDatos'),
    )
    expect(llamada.slice(0, 120)).toContain('paraGuardar')
  })

  it('nunca pisa una copia buena con una vacía', () => {
    expect(empresasPage).toMatch(/if \(!negocioDataTieneCarga\(paraGuardar\)\) return/)
  })

  it('no se dispara durante el arranque, que hacía que abrir se sintiera lentísimo', () => {
    // Es el negocio entero en un documento —hasta un mega— subiéndose mientras la app carga.
    expect(empresasPage).toContain('ESPERA_BACKUP_MS')
    expect(empresasPage).toMatch(/relojBackup\.current = setTimeout/)
  })
})

// ---------------------------------------------------------------------------
// Guardado — "cargué, actualicé y perdí todo"
// ---------------------------------------------------------------------------

describe('el guardado no espera cuando no puede esperar', () => {
  it('agregar o borrar un registro sale sin demora', () => {
    expect(empresasPage).toMatch(/esCambioUrgente\(conteoPrevio\.current, conteo\)/)
    expect(empresasPage).toMatch(/urgente \? 0 : ESPERA_GUARDADO_MS/)
  })

  it('sigue habiendo una espera para lo que se escribe a mano', () => {
    // Sin espera, cada tecla dispararía una escritura del bloque entero —casi un mega— y
    // Firestore encola lo que pasa de una escritura por segundo sobre el mismo documento.
    expect(empresasPage).toMatch(/ESPERA_GUARDADO_MS = \d+/)
  })

  it('el envío se dispara también al irse de la página', () => {
    expect(empresasPage).toContain("window.addEventListener('pagehide'")
    expect(empresasPage).toContain("document.addEventListener('visibilitychange'")
  })
})

// ---------------------------------------------------------------------------
// Piso de la semana — la fecha del bajón
// ---------------------------------------------------------------------------

describe('el piso de la semana cae en el día correcto', () => {
  const semanas = readFileSync('src/lib/semanas.ts', 'utf8')

  it('las fechas de los días salen en hora local, no en UTC', () => {
    // toISOString() devuelve UTC. En Argentina (UTC-3) da la misma fecha y el error no se ve,
    // pero con el navegador en una zona al este de Greenwich la medianoche local cae el día
    // anterior en UTC: el piso se informaría un día antes del que el cheque se presenta, que es
    // exactamente el dato por el que existe esta pantalla. Se comprobó: con TZ=Europe/Madrid,
    // cambiar este helper por toISOString() rompe 4 tests de semanas.test.ts.
    expect(semanas).toMatch(/export function fechaLocalISO\(fecha: Date\): string/)
    // Se busca la llamada (con el punto), no la palabra: el comentario del helper la nombra
    // justamente para explicar por qué no se usa.
    expect(semanas).not.toMatch(/\.toISOString\(/)
  })

  it('el piso se agrega al saldo de cierre y no lo reemplaza', () => {
    // La precaución de la especificación: el runway, el endeudamiento y el comparativo mes a mes
    // siguen leyendo saldoAcumulado. Si el piso le pisara el valor, esas pantallas cambiarían
    // de número sin que nadie las haya tocado.
    expect(semanas).toMatch(/piso: number/)
    expect(semanas).toMatch(/saldoAcumulado: number/)
    expect(semanas).toMatch(/totalesPorSemana\[i\]\.saldoAcumulado = acumulado/)
  })
})

// ---------------------------------------------------------------------------
// Informes — "me bloquea para generar los PDF" / "se descarga, no lo abre"
// ---------------------------------------------------------------------------

describe('el informe llega aunque el navegador niegue la ventana', () => {
  const informe = readFileSync('src/lib/htmlReport.ts', 'utf8')

  it('la pestaña se abre en blanco y recién después se la escribe', () => {
    // Navegar a una URL blob: es justamente lo que el navegador rechazaba. Abrir en blanco y
    // escribir el documento es lo que casi siempre pasa, sobre todo con la app instalada.
    expect(informe).toMatch(/window\.open\('', '_blank'\)/)
    expect(informe).not.toMatch(/window\.open\(url/)
  })

  it('si no hay ventana, se imprime desde un marco oculto antes de rendirse', () => {
    // Descargar un .html a la carpeta de descargas no es el PDF que se fue a buscar: queda
    // como último recurso, después de intentar el diálogo de impresión.
    expect(informe).toMatch(/function imprimirEnMarcoOculto/)
    expect(informe).toMatch(/if \(escribirEnVentanaNueva\(html\)\) return\s*\n\s*if \(imprimirEnMarcoOculto\(html\)\) return/)
  })

  it('el marco sigue en la página mientras dura el diálogo', () => {
    // Sacarlo antes imprime una hoja en blanco.
    expect(informe).toMatch(/addEventListener\('afterprint'/)
  })
})

// ---------------------------------------------------------------------------
// Vencido — "dice $67.073.963 en 115 movimientos y el Dashboard dice Nada vencido"
// ---------------------------------------------------------------------------

describe('el vencido de la pantalla no cuenta lo ya cumplido', () => {
  const pantalla = readFileSync('src/components/CobranzasPagosSemanal.tsx', 'utf8')

  it('el total sale de resumirVencidos y no de un reduce propio', () => {
    // El reduce sobre agrupacion.vencidos no miraba `cumplido`, y como cada carga de Ingresos y
    // gastos se guarda como comprobante ya cumplido (facturaDesdeMovimientoDiario), el renglón
    // sumaba meses de movimientos cobrados. El criterio vive en vencidos.ts, probado contra
    // resumenCuentasPendientes, que es lo que usa el Dashboard.
    expect(pantalla).toMatch(/resumirVencidos\(todosMovimientos/)
    expect(pantalla).not.toMatch(/agrupacion\.vencidos\.reduce/)
  })

  it('se muestran los dos lados por separado, no solo el neto', () => {
    // Un neto en cero puede ser "no hay nada" o "me deben diez millones y debo diez millones".
    expect(pantalla).toMatch(/vencidos\.aCobrar\.total/)
    expect(pantalla).toMatch(/vencidos\.aPagar\.total/)
  })

  it('cuando no hay nada vencido lo dice', () => {
    expect(pantalla).toMatch(/Nada vencido/)
  })
})

// ---------------------------------------------------------------------------
// Doble conteo — "Te queda $20.071.161" vs "Caja proyectada $20.359.461"
// ---------------------------------------------------------------------------

describe('la proyección no cuenta dos veces lo ya cobrado', () => {
  const semanas = readFileSync('src/lib/semanas.ts', 'utf8')
  const pantalla = readFileSync('src/components/CobranzasPagosSemanal.tsx', 'utf8')
  const caja = readFileSync('src/lib/cajaAlDia.ts', 'utf8')
  const page = readFileSync('src/pages/EmpresasPage.tsx', 'utf8')

  it('agruparPorSemana deja afuera lo cumplido por defecto', () => {
    // Su plata ya está dentro del saldo de las cuentas. Sumarla otra vez en su semana era la
    // diferencia exacta entre la posición financiera y la caja proyectada.
    expect(semanas).toMatch(/movimientos\.filter\(\(m\) => !m\.cumplido\)/)
  })

  it('solo el pasado pide verlo, y lo pide explícito', () => {
    // Una semana que ya pasó está hecha de movimientos cumplidos: filtrarlos la dejaría en cero.
    expect(pantalla).toMatch(/incluirCumplidos: mirandoElPasado/)
  })

  it('la caja de hoy no cuenta la plata fechada más adelante', () => {
    // Tesorería registra el cobro de una factura con su FECHA ESTIMADA, que puede ser futura, y lo
    // suma al saldo en el acto. El total no cambia, pero se abre en renglones.
    expect(caja).toMatch(/if \(aMedianoche\(m\.fecha\) <= hoy\) continue/)
    expect(pantalla).toMatch(/Caja y bancos hoy/)
    expect(pantalla).toMatch(/Cobros programados/)
  })

  it('una transferencia futura no inventa un cobro programado', () => {
    // Sus dos patas se anulan en el total: no entra ni sale plata del negocio.
    expect(caja).toMatch(/if \(m\.origen === 'transferencia'\) continue/)
  })

  it('un movimiento de una cuenta borrada no descuenta nada', () => {
    // Su saldo ya no está en el total: restarlo lo dejaría de menos.
    expect(caja).toMatch(/if \(!conocidas\.has\(m\.cuentaId\)\) continue/)
  })

  it('la fecha de hoy se toma en hora local', () => {
    // Con UTC, después de las 21 hora argentina "hoy" es mañana, y un cobro fechado mañana pasaría
    // por disponible. Ahora de esta fecha depende un cálculo de plata.
    expect(page).toMatch(/return fechaLocalISO\(new Date\(\)\)/)
  })
})

// ---------------------------------------------------------------------------
// Clientes duplicados — "CLIENTES" y "clientes" figuraban como dos
// ---------------------------------------------------------------------------

describe('las contrapartes se comparan normalizadas', () => {
  const cfo = readFileSync('src/lib/cfo.ts', 'utf8')
  const unificar = readFileSync('src/lib/unificarContrapartes.ts', 'utf8')
  const chat = readFileSync('src/lib/chatComandos.ts', 'utf8')

  it('ninguna agrupación usa el texto crudo de contraparte como clave', () => {
    // Era exactamente eso lo que partía un cliente en dos según cómo se hubiera escrito el nombre.
    expect(cfo).not.toMatch(/mapa\.set\(f\.contraparte/)
    expect(cfo).not.toMatch(/mapa\.get\(f\.contraparte\)/)
  })

  it('las cuatro agrupaciones pasan por claveContraparte', () => {
    // Clientes, Proveedores, el ranking y las cuentas corrientes.
    const usos = cfo.match(/claveContraparte\(/g) ?? []
    expect(usos.length).toBeGreaterThanOrEqual(4)
  })

  it('el nombre que se muestra es el que escribió el usuario', () => {
    // Nunca la clave normalizada: se vería como un error de la app.
    expect(cfo).toMatch(/nombreParaMostrar\(/)
  })

  it('una carga sin contraparte no crea un cliente ni un proveedor', () => {
    expect(cfo).toMatch(/if \(esSinIdentificar\(f\.contraparte\)\) continue/)
    expect(chat).toMatch(/: SIN_IDENTIFICAR/)
  })

  it('unificar nunca lo hace sola: planificar no escribe nada', () => {
    // planificarUnificacion arma la vista previa que se le muestra al usuario; recién
    // aplicarUnificacion toca los datos, y solo el texto del nombre.
    expect(unificar).toMatch(/export function planificarUnificacion/)
    expect(unificar).toMatch(/contraparte: plan\.destino/)
    expect(unificar).not.toMatch(/monto:/)
  })
})

// ---------------------------------------------------------------------------
// Las ventas del mes cambiaban según la pantalla — $944.300 vs $1.518.000
// ---------------------------------------------------------------------------

describe('una sola cuenta de ventas para todas las pantallas', () => {
  const dashboard = readFileSync('src/lib/dashboardMes.ts', 'utf8')
  const resultados = readFileSync('src/lib/estadoResultados.ts', 'utf8')
  const ventas = readFileSync('src/lib/ventasDelPeriodo.ts', 'utf8')

  it('el Dashboard no vuelve a contar las ventas por su cuenta', () => {
    // Era su propio bucle, con `|| f.esInterna`, lo que lo dejaba abajo de las otras pantallas.
    expect(dashboard).toMatch(/ventasDelPeriodo\(/)
    expect(dashboard).not.toMatch(/f\.esInterna\) continue/)
  })

  it('el Estado de resultados usa la misma cuenta', () => {
    expect(resultados).toMatch(/ventasDelPeriodo\(delPeriodo/)
  })

  it('"Cobraste" cuenta lo cumplido que no dejó un Pago, y una sola vez', () => {
    // Sin esto el Dashboard mostraba "Cobraste $0" en un mes con ventas cargadas; sin el
    // `conPagos` las contaría dos veces.
    expect(dashboard).toMatch(/if \(!f\.cumplido \|\| conPagos\.has\(f\.id\)/)
  })

  it('lo fiscal sigue mirando solo lo facturado', () => {
    // IVA, Ingresos Brutos, Monotributo y el Excel del contador. Si alguno empezara a contar los
    // internos, el usuario pagaría impuestos sobre ventas que no se facturaron.
    expect(readFileSync('src/lib/monotributo.ts', 'utf8')).toMatch(/!f\.esInterna/)
    expect(readFileSync('src/lib/contadorExport.ts', 'utf8')).toMatch(/!f\.esInterna/)
    const cfo = readFileSync('src/lib/cfo.ts', 'utf8')
    expect(cfo).toMatch(/if \(f\.esInterna\) continue/)
    expect(cfo).toMatch(/if \(f\.tipo !== 'emitida' \|\| f\.esInterna\) continue/)
  })

  it('el total es siempre facturado + sin factura, no otra cosa', () => {
    expect(ventas).toMatch(/r\.total = r\.facturado \+ r\.sinFactura/)
  })
})

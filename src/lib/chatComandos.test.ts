import { describe, expect, it } from 'vitest'
import { buscarContraparte, interpretar, leerFecha, leerImporte, leerMedioPago, type Contexto } from './chatComandos'

const CTX: Contexto = {
  clientes: ['METALURGICA DEL SUR SOCIEDAD ANONIMA', 'Panadería Rivadavia', 'Transportes Kraft SRL'],
  proveedores: ['Aceros Pampeanos SA', 'METALURGICA DEL SUR SOCIEDAD ANONIMA'],
  hoyISO: '2026-12-12',
}

describe('leerImporte', () => {
  it('entiende el formato argentino: el punto es miles y la coma decimales', () => {
    expect(leerImporte('cobré 1.250.000')).toBe(1_250_000)
    expect(leerImporte('cobré 1.250,50')).toBe(1250.5)
    expect(leerImporte('cobré 50.000')).toBe(50_000)
  })

  it('entiende cómo se habla de plata', () => {
    expect(leerImporte('cobré 50 lucas')).toBe(50_000)
    expect(leerImporte('cobré 50 mil')).toBe(50_000)
    expect(leerImporte('pagué 2 palos')).toBe(2_000_000)
    expect(leerImporte('cobré 50k')).toBe(50_000)
  })

  it('acepta el signo pesos pegado o separado', () => {
    expect(leerImporte('cobré $50.000')).toBe(50_000)
    expect(leerImporte('cobré $ 50.000')).toBe(50_000)
  })

  it('ante dos números no elige: devuelve null para que el chat pregunte', () => {
    expect(leerImporte('pagué 2 facturas de 30.000')).toBeNull()
  })

  it('devuelve null cuando no hay ningún número', () => {
    expect(leerImporte('cobré algo de plata')).toBeNull()
  })
})

describe('leerFecha', () => {
  const hoy = '2026-12-12'
  it('entiende los días relativos', () => {
    expect(leerFecha('cobré hoy', hoy)).toBe('2026-12-12')
    expect(leerFecha('cobré ayer', hoy)).toBe('2026-12-11')
    expect(leerFecha('cobré anteayer', hoy)).toBe('2026-12-10')
  })

  it('lee día/mes al modo argentino, nunca mes/día', () => {
    expect(leerFecha('cobré el 3/12', hoy)).toBe('2026-12-03')
    expect(leerFecha('cobré el 1/11/2026', hoy)).toBe('2026-11-01')
  })

  it('sin fecha en la frase, es hoy', () => {
    expect(leerFecha('cobré 50.000 de Metalúrgica', hoy)).toBe(hoy)
  })

  it('ignora una fecha imposible en vez de inventar uno raro', () => {
    expect(leerFecha('cobré el 45/99', hoy)).toBe(hoy)
  })
})

describe('leerMedioPago', () => {
  it('reconoce cómo se nombra cada medio', () => {
    expect(leerMedioPago('en efectivo')).toBe('caja')
    expect(leerMedioPago('por transferencia')).toBe('transferencia')
    expect(leerMedioPago('me dio un cheque')).toBe('cheque')
    expect(leerMedioPago('lo pagué')).toBeUndefined()
  })
})

describe('buscarContraparte', () => {
  it('encuentra una razón social larga con una sola palabra', () => {
    const r = buscarContraparte('cobré de metalúrgica', CTX.clientes)
    expect(r.candidatas).toEqual(['METALURGICA DEL SUR SOCIEDAD ANONIMA'])
  })

  it('no se confunde con las palabras que están en media guía de razones sociales', () => {
    // "sociedad" y "anonima" no deberían hacer coincidir a nadie por sí solas.
    expect(buscarContraparte('cobré de una sociedad anonima', CTX.clientes).candidatas).toEqual([])
  })

  it('ignora tildes y mayúsculas', () => {
    expect(buscarContraparte('panaderia', CTX.clientes).candidatas).toEqual(['Panadería Rivadavia'])
  })

  it('no inventa una contraparte que no existe', () => {
    expect(buscarContraparte('cobré de Juan Pérez', CTX.clientes).candidatas).toEqual([])
  })
})

describe('interpretar — cargas', () => {
  it('un cobro a un cliente conocido va contra su cuenta corriente', () => {
    const c = interpretar('cobré 50.000 de Metalúrgica en efectivo', CTX)
    expect(c).toEqual({
      tipo: 'pago-cuenta',
      lado: 'emitida',
      contraparte: 'METALURGICA DEL SUR SOCIEDAD ANONIMA',
      monto: 50_000,
      fecha: '2026-12-12',
      medioPago: 'caja',
    })
  })

  it('un pago a un proveedor conocido va del otro lado', () => {
    const c = interpretar('le pagué 80 lucas a Aceros Pampeanos por transferencia', CTX)
    expect(c).toMatchObject({ tipo: 'pago-cuenta', lado: 'recibida', contraparte: 'Aceros Pampeanos SA', monto: 80_000, medioPago: 'transferencia' })
  })

  it('sin contraparte conocida, es un movimiento de caja', () => {
    const c = interpretar('gasté 15.000 en combustible', CTX)
    expect(c).toMatchObject({ tipo: 'movimiento', movimiento: 'gasto', monto: 15_000 })
    if (c.tipo === 'movimiento') expect(c.concepto.toLowerCase()).toContain('combustible')
  })

  it('una venta de mostrador queda como ingreso con su medio de cobro', () => {
    const c = interpretar('vendí 30.000 por QR', CTX)
    expect(c).toMatchObject({ tipo: 'movimiento', movimiento: 'ingreso', monto: 30_000, medioCobro: 'qr' })
  })

  it('cuando el nombre coincide con un cliente Y un proveedor del mismo lado, pregunta', () => {
    // Metalúrgica está en las dos listas; del lado proveedor hay dos candidatas posibles.
    const c = interpretar('le pagué 10.000 a metalúrgica y a aceros', CTX)
    expect(c.tipo).toBe('elegir-contraparte')
    if (c.tipo === 'elegir-contraparte') expect(c.opciones.length).toBe(2)
  })

  it('sin verbo reconocible, lo dice en vez de adivinar', () => {
    const c = interpretar('50.000 metalúrgica', CTX)
    expect(c.tipo).toBe('no-entendido')
    if (c.tipo === 'no-entendido') expect(c.motivo).toContain('cobré')
  })

  it('sin importe claro, lo dice y no carga nada', () => {
    const c = interpretar('cobré algo de Metalúrgica', CTX)
    expect(c.tipo).toBe('no-entendido')
    if (c.tipo === 'no-entendido') expect(c.motivo).toContain('importe')
  })

  it('con dos importes no elige uno: pide que lo aclare', () => {
    expect(interpretar('pagué 2 facturas de 30.000 a Aceros', CTX).tipo).toBe('no-entendido')
  })
})

describe('interpretar — consultas', () => {
  it('cuánto me debe un cliente', () => {
    expect(interpretar('cuánto me debe Metalúrgica?', CTX)).toEqual({
      tipo: 'consulta-saldo',
      lado: 'emitida',
      contraparte: 'METALURGICA DEL SUR SOCIEDAD ANONIMA',
    })
  })

  it('cuánto le debo a un proveedor mira el otro lado', () => {
    expect(interpretar('cuánto le debo a Aceros Pampeanos?', CTX)).toMatchObject({ tipo: 'consulta-saldo', lado: 'recibida' })
  })

  it('sin nombre, pregunta por el total', () => {
    expect(interpretar('cuánto me deben?', CTX)).toEqual({ tipo: 'consulta-saldo', lado: 'emitida', contraparte: undefined })
  })

  it('la caja, los cheques y la semana tienen su propia respuesta', () => {
    expect(interpretar('cuánto hay en caja?', CTX).tipo).toBe('consulta-caja')
    expect(interpretar('qué cheques tengo?', CTX).tipo).toBe('consulta-cheques')
    expect(interpretar('qué tengo que cobrar esta semana?', CTX)).toEqual({ tipo: 'consulta-semana', lado: 'emitida' })
  })

  it('una consulta no carga nada aunque lleve un número', () => {
    expect(interpretar('cuánto me debe Metalúrgica, 50.000?', CTX).tipo).toBe('consulta-saldo')
  })

  it('entiende una pregunta sin signo de interrogación, que es como se escribe de verdad', () => {
    // Esto fallaba: "qué cheques tengo" no lleva "cuánto" ni "?", y caía en no-entendido.
    expect(interpretar('qué cheques tengo', CTX).tipo).toBe('consulta-cheques')
    expect(interpretar('cuánto hay en caja', CTX).tipo).toBe('consulta-caja')
    expect(interpretar('qué tengo que cobrar esta semana', CTX).tipo).toBe('consulta-semana')
    expect(interpretar('cómo vengo esta semana', CTX)).toEqual({ tipo: 'consulta-semana', lado: 'todo' })
  })

  it('aguanta mayúsculas, que es como escribe medio mundo', () => {
    const c = interpretar('COBRÉ 1.250.000 DE METALURGICA', CTX)
    expect(c).toMatchObject({ tipo: 'pago-cuenta', monto: 1_250_000 })
  })

  it('ayuda explica qué sabe hacer', () => {
    expect(interpretar('ayuda', CTX).tipo).toBe('ayuda')
  })
})

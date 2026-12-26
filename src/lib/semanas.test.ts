import { describe, expect, it } from 'vitest'
import {
  agruparPorSemana,
  colchonSemanal,
  estadoDeSemana,
  indiceDeSemana,
  obtenerProximasSemanas,
} from './semanas'
import type { Movimiento } from './movimientosSemana'

// Un miércoles, para que la semana en curso tenga días antes y después de "hoy".
const HOY = new Date(2026, 8, 30)

function mov(tipo: 'cobro' | 'pago', monto: number, fecha: string, cumplido = false): Movimiento {
  return { id: `${tipo}-${fecha}-${monto}`, tipo, concepto: 'x', monto, fecha, cumplido }
}

describe('obtenerProximasSemanas', () => {
  it('arranca el lunes de la semana en curso', () => {
    const [primera] = obtenerProximasSemanas(4, HOY)
    expect(primera.inicio.getDay()).toBe(1)
    expect(primera.inicio.getDate()).toBe(28)
  })

  it('cada semana termina el domingo', () => {
    for (const s of obtenerProximasSemanas(4, HOY)) expect(s.fin.getDay()).toBe(0)
  })

  it('un domingo pertenece a la semana que arrancó el lunes anterior', () => {
    const [primera] = obtenerProximasSemanas(1, new Date(2026, 9, 4))
    expect(primera.inicio.getDate()).toBe(28)
  })
})

describe('indiceDeSemana', () => {
  const semanas = obtenerProximasSemanas(4, HOY)

  it('ubica una fecha en su semana', () => {
    expect(indiceDeSemana('2026-09-30', semanas)).toBe(0)
    expect(indiceDeSemana('2026-10-06', semanas)).toBe(1)
  })

  it('devuelve null para lo que cae fuera del rango', () => {
    expect(indiceDeSemana('2026-09-20', semanas)).toBeNull()
    expect(indiceDeSemana('2026-12-01', semanas)).toBeNull()
  })
})

describe('agruparPorSemana', () => {
  it('suma cobros y pagos en la semana que corresponde', () => {
    const { totalesPorSemana } = agruparPorSemana(
      [mov('cobro', 100, '2026-09-30'), mov('pago', 40, '2026-10-01'), mov('cobro', 25, '2026-10-07')],
      4,
      HOY,
    )
    expect(totalesPorSemana[0]).toMatchObject({ cobros: 100, pagos: 40, saldo: 60 })
    expect(totalesPorSemana[1]).toMatchObject({ cobros: 25, pagos: 0, saldo: 25 })
  })

  it('el acumulado arrastra lo de las semanas anteriores', () => {
    const { totalesPorSemana } = agruparPorSemana(
      [mov('cobro', 100, '2026-09-30'), mov('pago', 30, '2026-10-06'), mov('pago', 50, '2026-10-13')],
      4,
      HOY,
    )
    expect(totalesPorSemana.map((t) => t.saldo)).toEqual([100, -30, -50, 0])
    expect(totalesPorSemana.map((t) => t.saldoAcumulado)).toEqual([100, 70, 20, 20])
  })

  it('una semana buena puede seguir dejando el acumulado en rojo', () => {
    const { totalesPorSemana } = agruparPorSemana(
      [mov('pago', 500, '2026-09-30'), mov('cobro', 100, '2026-10-06')],
      4,
      HOY,
    )
    expect(totalesPorSemana[1].saldo).toBe(100)
    expect(totalesPorSemana[1].saldoAcumulado).toBe(-400)
  })

  it('el saldo inicial entra en el acumulado desde la primera semana', () => {
    const { totalesPorSemana, saldoInicial } = agruparPorSemana([mov('cobro', 100, '2026-09-30')], 4, HOY, -250)
    expect(saldoInicial).toBe(-250)
    expect(totalesPorSemana[0].saldoAcumulado).toBe(-150)
    expect(totalesPorSemana[3].saldoAcumulado).toBe(-150)
  })

  it('sin movimientos, el acumulado es el saldo inicial en todas las semanas', () => {
    const { totalesPorSemana } = agruparPorSemana([], 4, HOY, -80)
    expect(totalesPorSemana.map((t) => t.saldoAcumulado)).toEqual([-80, -80, -80, -80])
  })

  it('no depende del orden en que vengan los movimientos', () => {
    const movimientos = [mov('pago', 30, '2026-10-06'), mov('cobro', 100, '2026-09-30'), mov('pago', 50, '2026-10-13')]
    const derecho = agruparPorSemana(movimientos, 4, HOY).totalesPorSemana.map((t) => t.saldoAcumulado)
    const alReves = agruparPorSemana([...movimientos].reverse(), 4, HOY).totalesPorSemana.map((t) => t.saldoAcumulado)
    expect(derecho).toEqual(alReves)
  })

  it('lo vencido y lo lejano quedan aparte, sin ensuciar las semanas', () => {
    const r = agruparPorSemana([mov('cobro', 100, '2026-09-01'), mov('pago', 70, '2026-12-01')], 4, HOY)
    expect(r.vencidos).toHaveLength(1)
    expect(r.aFuturo).toHaveLength(1)
    expect(r.totalesPorSemana.every((t) => t.saldo === 0)).toBe(true)
  })

  it('el acumulado de la última semana es el total del período', () => {
    const movimientos = [mov('cobro', 100, '2026-09-30'), mov('pago', 30, '2026-10-06'), mov('cobro', 10, '2026-10-20')]
    const r = agruparPorSemana(movimientos, 4, HOY, 5)
    const suma = r.totalesPorSemana.reduce((s, t) => s + t.saldo, 0) + r.saldoInicial
    expect(r.totalesPorSemana[3].saldoAcumulado).toBe(suma)
  })
})

describe('movimientosPorSemana', () => {
  const mov = (id: string, fecha: string, tipo: 'cobro' | 'pago', monto = 1000): Movimiento => ({
    id, concepto: id, fecha, tipo, monto, cumplido: false,
  })

  it('guarda en cada semana los movimientos que le tocan', () => {
    const lunes = new Date('2026-11-16T10:00:00')
    const a = agruparPorSemana(
      [mov('a', '2026-11-18', 'cobro'), mov('b', '2026-11-25', 'pago'), mov('c', '2026-11-20', 'pago')],
      4,
      lunes,
    )
    expect(a.movimientosPorSemana[0].map((m) => m.id)).toEqual(['a', 'c'])
    expect(a.movimientosPorSemana[1].map((m) => m.id)).toEqual(['b'])
    expect(a.movimientosPorSemana[2]).toEqual([])
  })

  it('los ordena por fecha adentro de cada semana', () => {
    const lunes = new Date('2026-11-16T10:00:00')
    const a = agruparPorSemana([mov('tarde', '2026-11-20', 'cobro'), mov('temprano', '2026-11-17', 'cobro')], 4, lunes)
    expect(a.movimientosPorSemana[0].map((m) => m.id)).toEqual(['temprano', 'tarde'])
  })

  it('lo vencido y lo lejano no entran en ninguna semana', () => {
    const lunes = new Date('2026-11-16T10:00:00')
    const a = agruparPorSemana([mov('viejo', '2026-10-01', 'cobro'), mov('lejano', '2027-05-01', 'cobro')], 4, lunes)
    expect(a.movimientosPorSemana.every((s) => s.length === 0)).toBe(true)
    expect(a.vencidos.map((m) => m.id)).toEqual(['viejo'])
    expect(a.aFuturo.map((m) => m.id)).toEqual(['lejano'])
  })
})

// El caso que motiva todo esto: la semana cierra en positivo y aun así hay un día en que la caja
// no alcanza. Jueves 1/10 sale un cheque propio de 3M con 1M en caja; el viernes entra una
// cobranza de 4M. La semana termina con 2M, pero el jueves la caja estuvo en -2M y el cheque
// rebota ese jueves.
const SEMANA_QUE_SE_HUNDE_EL_JUEVES = [
  mov('pago', 3_000_000, '2026-10-01'),
  mov('cobro', 4_000_000, '2026-10-02'),
]

describe('piso de la semana', () => {
  it('encuentra el bajón del jueves aunque la semana cierre en positivo', () => {
    const { totalesPorSemana } = agruparPorSemana(SEMANA_QUE_SE_HUNDE_EL_JUEVES, 4, HOY, 1_000_000)
    const semana = totalesPorSemana[0]

    expect(semana.saldoAcumulado).toBe(2_000_000)
    expect(semana.piso).toBe(-2_000_000)
    expect(semana.pisoFecha).toBe('2026-10-01')
  })

  it('no le cambia el saldo de cierre a nadie: el acumulado sigue siendo cobros menos pagos', () => {
    const movimientos = [
      ...SEMANA_QUE_SE_HUNDE_EL_JUEVES,
      mov('pago', 500_000, '2026-10-07'),
      mov('cobro', 1_200_000, '2026-10-14'),
    ]
    const { totalesPorSemana } = agruparPorSemana(movimientos, 4, HOY, 1_000_000)

    // Los mismos números que daba antes de que el piso existiera.
    expect(totalesPorSemana.map((t) => t.saldoAcumulado)).toEqual([2_000_000, 1_500_000, 2_700_000, 2_700_000])
  })

  it('el último día de cada semana cierra en la caja proyectada de esa semana', () => {
    const movimientos = [
      ...SEMANA_QUE_SE_HUNDE_EL_JUEVES,
      mov('pago', 500_000, '2026-10-07'),
      mov('cobro', 1_200_000, '2026-10-14'),
    ]
    const { totalesPorSemana, saldosDiariosPorSemana } = agruparPorSemana(movimientos, 4, HOY, 1_000_000)

    saldosDiariosPorSemana.forEach((dias, i) => {
      expect(dias).toHaveLength(7)
      expect(dias[6].saldo).toBe(totalesPorSemana[i].saldoAcumulado)
    })
  })

  it('el piso nunca queda por encima del cierre: el cierre es uno de los días', () => {
    const movimientos = [
      ...SEMANA_QUE_SE_HUNDE_EL_JUEVES,
      mov('pago', 9_000_000, '2026-10-08'),
      mov('cobro', 300_000, '2026-10-15'),
    ]
    const { totalesPorSemana } = agruparPorSemana(movimientos, 4, HOY, 1_000_000)

    for (const t of totalesPorSemana) expect(t.piso).toBeLessThanOrEqual(t.saldoAcumulado)
  })

  it('una semana sin movimientos toca su piso el lunes, con lo que venía de arrastre', () => {
    const { totalesPorSemana } = agruparPorSemana([], 4, HOY, 750_000)

    expect(totalesPorSemana[0].piso).toBe(750_000)
    expect(totalesPorSemana[0].pisoFecha).toBe('2026-09-28')
  })

  it('cuando el mínimo se repite se queda con el primer día', () => {
    // Baja el martes, se mantiene toda la semana: lo que importa es cuándo cayó.
    const { totalesPorSemana } = agruparPorSemana([mov('pago', 400_000, '2026-09-29')], 4, HOY, 100_000)

    expect(totalesPorSemana[0].piso).toBe(-300_000)
    expect(totalesPorSemana[0].pisoFecha).toBe('2026-09-29')
  })

  it('arrastra el hundimiento a la semana siguiente', () => {
    // La semana 1 no tiene movimientos propios, pero hereda el rojo de la semana 0.
    const { totalesPorSemana } = agruparPorSemana([mov('pago', 2_000_000, '2026-09-30')], 4, HOY, 500_000)

    expect(totalesPorSemana[1].piso).toBe(-1_500_000)
    expect(totalesPorSemana[1].pisoFecha).toBe('2026-10-05')
  })
})

describe('colchonSemanal', () => {
  it('es una semana de los gastos fijos del mes', () => {
    expect(colchonSemanal(5_200_000)).toBeCloseTo(1_200_000, 6)
  })

  it('sin gastos fijos cargados no hay colchón', () => {
    expect(colchonSemanal(0)).toBe(0)
    expect(colchonSemanal(-1000)).toBe(0)
  })
})

describe('estadoDeSemana', () => {
  const colchon = colchonSemanal(5_200_000) // 1.200.000

  it('marca en rojo el día que la caja queda en negativo', () => {
    expect(estadoDeSemana(-1, colchon)).toBe('critico')
    expect(estadoDeSemana(-2_000_000, colchon)).toBe('critico')
  })

  it('avisa en amarillo cuando no llega a negativo pero se mete en el colchón', () => {
    expect(estadoDeSemana(0, colchon)).toBe('atencion')
    expect(estadoDeSemana(1_199_999, colchon)).toBe('atencion')
  })

  it('deja en verde lo que no toca el colchón', () => {
    expect(estadoDeSemana(1_200_000, colchon)).toBe('ok')
    expect(estadoDeSemana(9_000_000, colchon)).toBe('ok')
  })

  it('sin gastos fijos cargados solo queda el rojo', () => {
    expect(estadoDeSemana(0, 0)).toBe('ok')
    expect(estadoDeSemana(-1, 0)).toBe('critico')
  })
})

// El doble conteo del punto 1.1: un cobro con fecha futura YA marcado como cobrado. Su plata está
// en el saldo de las cuentas (Tesorería la registró al instante) y la proyección lo volvía a sumar
// en su semana. Era la diferencia entre "Te queda" y la caja proyectada.
describe('lo ya cumplido no se cuenta en la proyección', () => {
  const COBRO_YA_COBRADO = [mov('cobro', 288_300, '2026-10-01', true)]

  it('no suma a los cobros de su semana', () => {
    const { totalesPorSemana } = agruparPorSemana(COBRO_YA_COBRADO, 4, HOY, 1_000_000)
    expect(totalesPorSemana[0].cobros).toBe(0)
  })

  it('no mueve la caja proyectada: esa plata ya está en el saldo', () => {
    const { totalesPorSemana } = agruparPorSemana(COBRO_YA_COBRADO, 4, HOY, 1_000_000)
    expect(totalesPorSemana[3].saldoAcumulado).toBe(1_000_000)
  })

  it('tampoco cae en lo vencido ni en lo que está más allá de las cuatro semanas', () => {
    const a = agruparPorSemana(
      [mov('cobro', 500, '2026-08-01', true), mov('cobro', 700, '2027-06-01', true)],
      4,
      HOY,
    )
    expect(a.vencidos).toHaveLength(0)
    expect(a.aFuturo).toHaveLength(0)
  })

  it('mirando el pasado sí se muestran: es lo que efectivamente pasó esa semana', () => {
    // Las semanas que ya pasaron están hechas casi solo de movimientos cumplidos. Filtrarlos ahí
    // dejaría la pantalla del pasado en cero.
    const { totalesPorSemana } = agruparPorSemana(COBRO_YA_COBRADO, 4, HOY, 0, {
      incluirCumplidos: true,
    })
    expect(totalesPorSemana[0].cobros).toBe(288_300)
  })

  it('lo pendiente sigue contando igual que siempre', () => {
    const { totalesPorSemana } = agruparPorSemana(
      [mov('cobro', 288_300, '2026-10-01', true), mov('cobro', 656_000, '2026-10-01')],
      4,
      HOY,
      0,
    )
    expect(totalesPorSemana[0].cobros).toBe(656_000)
  })
})

// Lo que el chat contesta a una consulta.
//
// Son funciones puras sobre los datos que ya están en pantalla: no consultan nada, no llaman a
// ningún servicio y no mandan los saldos de la empresa a ningún lado. Eso es deliberado — la
// información financiera de un cliente no tiene por qué salir del navegador para que él pueda
// preguntar cuánto le deben.
//
// Cada respuesta es un texto corto. Si la cuenta no existe o no hay nada que mostrar, lo dice con
// todas las letras: un "no encontré ese cliente" es información, un "$0" cuando en realidad no se
// buscó bien es un error silencioso.

import type { CuentaBancaria, CuentaCorrienteContraparte, Cheque } from './cfo'

export interface DatosParaConsulta {
  cobrar: CuentaCorrienteContraparte[]
  pagar: CuentaCorrienteContraparte[]
  cuentas: CuentaBancaria[]
  cheques: Cheque[]
  hoyISO: string
}

/** Cómo se escribe un importe en la respuesta. Se recibe la función de formato de la app para que
 * el chat muestre la plata igual que el resto de las pantallas. */
export type Formato = (monto: number) => string

export function responderSaldo(
  lado: 'emitida' | 'recibida',
  contraparte: string | undefined,
  datos: DatosParaConsulta,
  formato: Formato,
): string {
  const grupos = lado === 'emitida' ? datos.cobrar : datos.pagar
  const verbo = lado === 'emitida' ? 'te deben' : 'debés'

  if (!contraparte) {
    const total = grupos.reduce((s, g) => s + g.saldo, 0)
    if (grupos.length === 0) return `No hay saldos pendientes: no ${verbo} nada.`
    const top = [...grupos].sort((a, b) => b.saldo - a.saldo).slice(0, 3)
    const detalle = top.map((g) => `${g.contraparte} ${formato(g.saldo)}`).join(', ')
    return `En total ${verbo} ${formato(total)}, repartido en ${grupos.length} cuenta${grupos.length === 1 ? '' : 's'}. Los más grandes: ${detalle}.`
  }

  const grupo = grupos.find((g) => g.contraparte === contraparte)
  if (!grupo) {
    return `${contraparte} no tiene saldo pendiente${lado === 'emitida' ? '' : ' a pagar'} en este momento.`
  }
  const cantidad = grupo.facturas.length
  const notas = grupo.creditoSinAplicar > 0 ? ` Tiene ${formato(grupo.creditoSinAplicar)} de notas de crédito a favor, ya descontados.` : ''
  return `${grupo.contraparte}: ${formato(grupo.saldo)} pendiente${
    cantidad > 0 ? `, en ${cantidad} comprobante${cantidad === 1 ? '' : 's'}` : ''
  }.${notas}`
}

export function responderCaja(datos: DatosParaConsulta, formato: Formato): string {
  if (datos.cuentas.length === 0) return 'Todavía no cargaste ninguna cuenta ni caja en Tesorería.'
  const detalle = datos.cuentas.map((c) => `${c.nombre} ${formato(c.saldo)}`).join(', ')
  const total = datos.cuentas.reduce((s, c) => s + c.saldo, 0)
  return datos.cuentas.length === 1
    ? `${detalle}.`
    : `En total ${formato(total)} entre ${datos.cuentas.length} cuentas: ${detalle}.`
}

/** Los cheques en cartera que todavía no se cobraron, con el primero que vence. */
export function responderCheques(datos: DatosParaConsulta, formato: Formato): string {
  const vivos = datos.cheques
    .filter((c) => c.estado === 'cartera')
    .sort((a, b) => a.fechaCobro.localeCompare(b.fechaCobro))
  if (vivos.length === 0) return 'No tenés cheques en cartera.'

  const recibidos = vivos.filter((c) => c.tipo === 'recibido')
  const emitidos = vivos.filter((c) => c.tipo === 'emitido')
  const partes: string[] = []
  if (recibidos.length > 0) {
    partes.push(`${recibidos.length} a cobrar por ${formato(recibidos.reduce((s, c) => s + c.monto, 0))}`)
  }
  if (emitidos.length > 0) {
    partes.push(`${emitidos.length} emitidos por ${formato(emitidos.reduce((s, c) => s + c.monto, 0))}`)
  }
  const primero = vivos[0]
  const cuando = new Date(`${primero.fechaCobro}T00:00:00`).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })
  const vencido = primero.fechaCobro < datos.hoyISO
  return `${partes.join(' y ')}. El próximo ${vencido ? 'venció' : 'vence'} el ${cuando}: ${primero.contraparte}, ${formato(primero.monto)}.`
}

/** Qué cae en los próximos 7 días, que es lo que alguien quiere saber un lunes a la mañana. */
export function responderSemana(lado: 'emitida' | 'recibida' | 'todo', datos: DatosParaConsulta, formato: Formato): string {
  const hasta = new Date(new Date(`${datos.hoyISO}T00:00:00`).getTime() + 7 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10)

  function enLaSemana(grupos: CuentaCorrienteContraparte[]): number {
    return grupos.reduce(
      (s, g) =>
        s +
        g.facturas
          .filter((f) => {
            const cuando = f.fechaEstimadaCobroPago ?? f.fecha
            return cuando <= hasta
          })
          .reduce((x, f) => x + f.saldo, 0),
      0,
    )
  }

  const aCobrar = enLaSemana(datos.cobrar)
  const aPagar = enLaSemana(datos.pagar)
  if (lado === 'emitida') return aCobrar > 0 ? `Esta semana tenés ${formato(aCobrar)} para cobrar.` : 'Esta semana no hay nada para cobrar.'
  if (lado === 'recibida') return aPagar > 0 ? `Esta semana tenés ${formato(aPagar)} para pagar.` : 'Esta semana no hay nada para pagar.'

  const neto = aCobrar - aPagar
  return `Esta semana: ${formato(aCobrar)} para cobrar y ${formato(aPagar)} para pagar. ${
    neto >= 0 ? `Te quedan ${formato(neto)} a favor.` : `Te faltan ${formato(Math.abs(neto))}.`
  }`
}

export const TEXTO_AYUDA = [
  'Escribime como le hablarías a alguien del equipo. Por ejemplo:',
  '',
  '**Para cargar**',
  '· cobré 50 lucas de Metalúrgica en efectivo',
  '· le pagué 80.000 a Aceros por transferencia',
  '· gasté 15.000 en combustible',
  '· vendí 30.000 por QR ayer',
  '',
  '**Para consultar**',
  '· cuánto me debe Metalúrgica',
  '· cuánto hay en caja',
  '· qué cheques tengo',
  '· qué tengo que cobrar esta semana',
  '',
  'Antes de guardar algo siempre te muestro qué entendí y esperás a confirmarlo.',
].join('\n')

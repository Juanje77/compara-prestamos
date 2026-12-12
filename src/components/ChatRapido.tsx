// El chat rápido: cargar un movimiento o preguntar algo escribiendo una frase.
//
// No habla con ningún servidor ni con ningún modelo: interpretar() y las respuestas son funciones
// puras que corren acá mismo (ver chatComandos.ts y chatRespuestas.ts). Por eso no cuesta nada por
// mensaje, anda sin conexión y los saldos de la empresa no salen del navegador.
//
// La regla que ordena toda la pantalla: ANTES de guardar algo siempre se muestra qué se entendió y
// se espera el OK. Es un chat para ir rápido, pero un importe mal interpretado se convierte en un
// saldo mal cargado, y eso se descubre semanas después, discutiendo con un cliente.

import { useEffect, useRef, useState } from 'react'
import { MessageSquare, Send, X } from 'lucide-react'
import { Button } from './Button'
import { IconButton } from './IconButton'
import { interpretar, type Comando, type Contexto } from '../lib/chatComandos'
import {
  responderCaja,
  responderCheques,
  responderSaldo,
  responderSemana,
  TEXTO_AYUDA,
  type DatosParaConsulta,
} from '../lib/chatRespuestas'
import type { MedioCobro, MedioPago, TipoFactura, TipoMovimientoDiario } from '../lib/cfo'

interface Props {
  datos: DatosParaConsulta
  clientes: string[]
  proveedores: string[]
  formato: (monto: number) => string
  onCargarMovimiento: (m: { tipo: TipoMovimientoDiario; monto: number; fecha: string; concepto: string; medioCobro?: MedioCobro }) => void
  onAplicarPago: (contraparte: string, lado: TipoFactura, monto: number, fecha: string, medioPago?: MedioPago) => void
}

interface Linea {
  de: 'persona' | 'app'
  texto: string
}

const MEDIO_LABEL: Record<string, string> = {
  caja: 'efectivo',
  cheque: 'cheque',
  transferencia: 'transferencia',
  efectivo: 'efectivo',
  qr: 'QR',
  debito: 'débito',
  credito: 'crédito',
}

function fechaLegible(iso: string, hoyISO: string): string {
  if (iso === hoyISO) return 'hoy'
  return new Date(`${iso}T00:00:00`).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' })
}

export function ChatRapido({ datos, clientes, proveedores, formato, onCargarMovimiento, onAplicarPago }: Props) {
  const [abierto, setAbierto] = useState(false)
  const [texto, setTexto] = useState('')
  const [lineas, setLineas] = useState<Linea[]>([
    { de: 'app', texto: 'Escribime qué cargar o qué querés saber. Si no entiendo algo, te lo digo. Poné "ayuda" para ver ejemplos.' },
  ])
  // Lo que está esperando confirmación. Mientras hay algo acá, nada se guardó todavía.
  const [pendiente, setPendiente] = useState<Comando | null>(null)
  const finRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    finRef.current?.scrollIntoView({ block: 'end' })
  }, [lineas, pendiente])

  const ctx: Contexto = { clientes, proveedores, hoyISO: datos.hoyISO }

  function decir(texto: string) {
    setLineas((prev) => [...prev, { de: 'app', texto }])
  }

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    const frase = texto.trim()
    if (!frase) return
    setLineas((prev) => [...prev, { de: 'persona', texto: frase }])
    setTexto('')
    setPendiente(null)

    const comando = interpretar(frase, ctx)
    switch (comando.tipo) {
      case 'ayuda':
        decir(TEXTO_AYUDA)
        return
      case 'no-entendido':
        decir(comando.motivo)
        return
      case 'consulta-saldo':
        decir(responderSaldo(comando.lado, comando.contraparte, datos, formato))
        return
      case 'consulta-caja':
        decir(responderCaja(datos, formato))
        return
      case 'consulta-cheques':
        decir(responderCheques(datos, formato))
        return
      case 'consulta-semana':
        decir(responderSemana(comando.lado, datos, formato))
        return
      default:
        // Las cargas y la elección de contraparte quedan esperando el OK.
        setPendiente(comando)
    }
  }

  function confirmar() {
    if (!pendiente) return
    if (pendiente.tipo === 'movimiento') {
      onCargarMovimiento({
        tipo: pendiente.movimiento,
        monto: pendiente.monto,
        fecha: pendiente.fecha,
        concepto: pendiente.concepto,
        medioCobro: pendiente.medioCobro,
      })
      decir(`Listo: ${pendiente.movimiento === 'ingreso' ? 'ingreso' : 'gasto'} de ${formato(pendiente.monto)} cargado.`)
    } else if (pendiente.tipo === 'pago-cuenta') {
      onAplicarPago(pendiente.contraparte, pendiente.lado, pendiente.monto, pendiente.fecha, pendiente.medioPago)
      decir(
        `Listo: ${formato(pendiente.monto)} imputado${
          pendiente.lado === 'emitida' ? ' al saldo de' : ' al pago a'
        } ${pendiente.contraparte}, de la factura más vieja hacia adelante.`,
      )
    }
    setPendiente(null)
  }

  function elegir(contraparte: string) {
    if (!pendiente || pendiente.tipo !== 'elegir-contraparte') return
    const { parcial } = pendiente
    if (parcial.monto > 0) {
      setPendiente({ ...parcial, tipo: 'pago-cuenta', contraparte })
    } else {
      // Venía de una consulta: se contesta directamente.
      setPendiente(null)
      decir(responderSaldo(parcial.lado, contraparte, datos, formato))
    }
  }

  if (!abierto) {
    return (
      <button
        onClick={() => setAbierto(true)}
        aria-label="Abrir el chat rápido"
        className="fixed right-5 bottom-24 z-[60] flex h-14 w-14 items-center justify-center rounded-full shadow-lg transition-transform hover:scale-105"
        style={{ background: 'var(--chat-boton)', color: 'var(--chat-boton-icono)' }}
      >
        <MessageSquare size={24} aria-hidden="true" />
      </button>
    )
  }

  return (
    // En el celular ocupa casi toda la pantalla: un panel chico contra el borde deja el teclado
    // tapando lo que acabás de escribir. En pantalla grande vuelve a ser una ventanita. El z-60 lo
    // pone por encima del botón de WhatsApp, que si no se le monta arriba del campo de texto.
    <div
      className="fixed inset-x-3 top-16 bottom-3 z-[60] flex flex-col overflow-hidden rounded-2xl border shadow-2xl sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:max-h-[80vh] sm:w-[26rem]"
      style={{ borderColor: 'var(--border)', background: 'var(--surface-1)' }}
    >
      <header
        className="flex items-center justify-between border-b px-4 py-2.5"
        style={{ borderColor: 'var(--border)', background: 'var(--surface-2)' }}
      >
        <p className="text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
          Carga rápida
        </p>
        <IconButton icon={X} onClick={() => setAbierto(false)} label="Cerrar el chat" />
      </header>

      <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
        {lineas.map((l, i) => (
          <p
            key={i}
            // Las burbujas de la app llevan borde: en el tema claro --surface-1 y --surface-2 son
            // casi el mismo blanco, así que sin borde el globo desaparece contra el panel.
            className={`max-w-[90%] rounded-xl px-3 py-2 text-sm whitespace-pre-line ${
              l.de === 'persona' ? 'ml-auto' : 'border'
            }`}
            style={
              l.de === 'persona'
                ? { background: 'var(--series-blue)', color: '#fff' }
                : { background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-secondary)' }
            }
          >
            {l.texto}
          </p>
        ))}

        {pendiente?.tipo === 'elegir-contraparte' && (
          <div className="rounded-xl border p-3" style={{ borderColor: 'var(--border)' }}>
            <p className="text-sm" style={{ color: 'var(--text-primary)' }}>
              ¿Cuál de estos?
            </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {pendiente.opciones.map((o) => (
                <Button key={o} variante="secundario" onClick={() => elegir(o)}>
                  {o}
                </Button>
              ))}
            </div>
          </div>
        )}

        {(pendiente?.tipo === 'movimiento' || pendiente?.tipo === 'pago-cuenta') && (
          <div className="rounded-xl border p-3" style={{ borderColor: 'var(--series-blue)' }}>
            <p className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--text-muted)' }}>
              Esto es lo que entendí
            </p>
            <p className="mt-1 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
              {pendiente.tipo === 'movimiento'
                ? `${pendiente.movimiento === 'ingreso' ? 'Ingreso' : 'Gasto'} de ${formato(pendiente.monto)}`
                : `${pendiente.lado === 'emitida' ? 'Cobro' : 'Pago'} de ${formato(pendiente.monto)} — ${pendiente.contraparte}`}
            </p>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
              {pendiente.tipo === 'movimiento' ? pendiente.concepto : 'Se imputa a la factura más vieja con saldo'}
              {' · '}
              {fechaLegible(pendiente.fecha, datos.hoyISO)}
              {pendiente.tipo === 'movimiento' && pendiente.medioCobro ? ` · ${MEDIO_LABEL[pendiente.medioCobro]}` : ''}
              {pendiente.tipo === 'pago-cuenta' && pendiente.medioPago ? ` · ${MEDIO_LABEL[pendiente.medioPago]}` : ''}
            </p>
            <div className="mt-3 flex gap-2">
              <Button variante="primario" onClick={confirmar}>
                Guardar
              </Button>
              <Button
                variante="fantasma"
                onClick={() => {
                  setPendiente(null)
                  decir('No guardé nada. Escribilo de nuevo como te parezca.')
                }}
              >
                Cancelar
              </Button>
            </div>
          </div>
        )}
        <div ref={finRef} />
      </div>

      <form onSubmit={enviar} className="flex gap-2 border-t px-3 py-2.5" style={{ borderColor: 'var(--border)' }}>
        <input
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          placeholder="cobré 50 lucas de…"
          aria-label="Escribí qué cargar o qué querés saber"
          className="flex-1 rounded-lg border px-3 py-2 text-sm"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-2)', color: 'var(--text-primary)' }}
        />
        <Button type="submit" variante="primario" aria-label="Enviar" icono={<Send size={16} aria-hidden="true" />}>
          <span className="sr-only">Enviar</span>
        </Button>
      </form>
    </div>
  )
}

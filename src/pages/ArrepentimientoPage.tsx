// El Botón de Arrepentimiento.
//
// La Resolución 424/2020 de la Secretaría de Comercio Interior obliga a que quien vende por
// internet tenga este botón en su sitio, visible y accesible SIN tener que registrarse ni iniciar
// sesión. De ahí que esta pantalla no pida cuenta: la persona que se arrepintió puede no acordarse
// la clave, o no haber llegado nunca a entrar.
//
// Lo único que pide es nombre y correo. El motivo es opcional: la ley no obliga a justificar el
// arrepentimiento, así que exigirlo sería ponerle una traba al derecho.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '../components/Button'

type Estado = { tipo: 'formulario' } | { tipo: 'enviando' } | { tipo: 'listo'; conConstancia: boolean } | { tipo: 'error'; mensaje: string }

const CAMPO =
  'w-full rounded-lg border px-3 py-2 text-sm'
const ESTILO_CAMPO = { borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }

export function ArrepentimientoPage() {
  const [nombre, setNombre] = useState('')
  const [correo, setCorreo] = useState('')
  const [motivo, setMotivo] = useState('')
  const [estado, setEstado] = useState<Estado>({ tipo: 'formulario' })

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    setEstado({ tipo: 'enviando' })
    try {
      const resp = await fetch('/api/publico?accion=arrepentimiento', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ accion: 'arrepentimiento', nombre, correo, motivo }),
      })
      const datos = await resp.json().catch(() => ({}))
      if (!resp.ok) {
        setEstado({ tipo: 'error', mensaje: datos.error || 'No se pudo enviar el pedido. Probá de nuevo en un rato.' })
        return
      }
      setEstado({ tipo: 'listo', conConstancia: Boolean(datos.conConstancia) })
    } catch {
      setEstado({ tipo: 'error', mensaje: 'No se pudo enviar el pedido. Revisá la conexión y probá de nuevo.' })
    }
  }

  return (
    <article className="mx-auto max-w-2xl px-4 py-8">
      <h1 className="text-2xl font-semibold" style={{ color: 'var(--text-primary)' }}>
        Botón de Arrepentimiento
      </h1>
      <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
        Si contrataste FinCorp hace 10 días corridos o menos, podés dar marcha atrás sin costo y sin
        tener que explicar por qué (artículo 34 de la Ley 24.240). Completá esto y damos de baja la
        suscripción y te devolvemos lo abonado.
      </p>
      <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
        Pasados los 10 días también podés dar de baja cuando quieras: usá este mismo formulario. En
        ese caso la baja detiene las renovaciones siguientes y el período ya pagado sigue activo
        hasta que venza.
      </p>

      {estado.tipo === 'listo' ? (
        <div
          className="mt-6 rounded-lg border p-4 text-sm"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-secondary)' }}
        >
          <p className="font-semibold" style={{ color: 'var(--text-primary)' }}>
            Listo, tu pedido quedó registrado.
          </p>
          <p className="mt-2">
            {estado.conConstancia
              ? `Te mandamos la constancia a ${correo}. Guardala: es el comprobante de que hiciste el pedido hoy.`
              : `El pedido ya nos llegó, pero no pudimos enviarte la constancia a ${correo}. El pedido vale igual y queda registrado con la fecha de hoy.`}
          </p>
        </div>
      ) : (
        <form onSubmit={enviar} className="mt-6 space-y-4">
          <div>
            <label htmlFor="nombre" className="block text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Nombre completo
            </label>
            <input
              id="nombre"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className={`mt-1 ${CAMPO}`}
              style={ESTILO_CAMPO}
            />
          </div>
          <div>
            <label htmlFor="correo" className="block text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Correo con el que contrataste
            </label>
            <input
              id="correo"
              type="email"
              required
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              className={`mt-1 ${CAMPO}`}
              style={ESTILO_CAMPO}
            />
          </div>
          <div>
            <label htmlFor="motivo" className="block text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
              Motivo <span style={{ color: 'var(--text-muted)' }}>(opcional)</span>
            </label>
            <textarea
              id="motivo"
              rows={3}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              className={`mt-1 ${CAMPO}`}
              style={ESTILO_CAMPO}
            />
            <p className="mt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
              No hace falta justificar nada. Si querés contarnos qué no funcionó, nos sirve para
              mejorar.
            </p>
          </div>

          {estado.tipo === 'error' && (
            <p className="text-sm" style={{ color: 'var(--status-critical)' }}>
              {estado.mensaje}
            </p>
          )}

          <Button type="submit" variante="primario" disabled={estado.tipo === 'enviando'}>
            {estado.tipo === 'enviando' ? 'Enviando…' : 'Enviar el pedido'}
          </Button>
        </form>
      )}

      <p className="mt-10 text-xs" style={{ color: 'var(--text-muted)' }}>
        <Link to="/terminos" className="underline">
          Términos y Condiciones
        </Link>
        {' · '}
        <Link to="/privacidad" className="underline">
          Política de Privacidad
        </Link>
        {' · '}
        <Link to="/" className="underline">
          Volver al inicio
        </Link>
      </p>
    </article>
  )
}

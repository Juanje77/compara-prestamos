import { useState } from 'react'
import { Merge } from 'lucide-react'
import { formatoMoneda } from '../lib/finance'
import type { PlanDeUnificacion } from '../lib/unificarContrapartes'
import { Button } from './Button'

interface Props {
  /** "cliente" o "proveedor", en singular: va en los textos que lee el usuario. */
  queEs: 'cliente' | 'proveedor'
  /** Todos los nombres de la lista, para elegir cuáles unificar. */
  nombres: string[]
  /** Qué cambiaría. No escribe nada: es lo que se muestra para que el usuario confirme. */
  planificar: (destino: string, absorbidos: string[]) => PlanDeUnificacion
  onConfirmar: (destino: string, absorbidos: string[]) => void
}

/**
 * Unificar dos nombres que son la misma persona escrita distinto.
 *
 * Nunca unifica sola: primero muestra exactamente qué comprobantes van a cambiar de nombre y
 * espera la confirmación. Lo que se cambia es solo el nombre — ver unificarContrapartes.ts.
 */
export function UnificarContrapartes({ queEs, nombres, planificar, onConfirmar }: Props) {
  const [abierto, setAbierto] = useState(false)
  const [elegidos, setElegidos] = useState<string[]>([])
  const [destino, setDestino] = useState('')
  const [plan, setPlan] = useState<PlanDeUnificacion | null>(null)

  const plural = queEs === 'cliente' ? 'clientes' : 'proveedores'
  const afectados = plan ? plan.facturasAfectadas.length + plan.remitosAfectados.length : 0

  function cerrar() {
    setAbierto(false)
    setElegidos([])
    setDestino('')
    setPlan(null)
  }

  function alternar(nombre: string) {
    // Cualquier cambio en la selección invalida la vista previa: no se confirma un plan viejo.
    setPlan(null)
    setElegidos((prev) => {
      const siguiente = prev.includes(nombre) ? prev.filter((n) => n !== nombre) : [...prev, nombre]
      if (!siguiente.includes(destino)) setDestino(siguiente[0] ?? '')
      else if (!destino) setDestino(siguiente[0] ?? '')
      return siguiente
    })
  }

  if (nombres.length < 2) return null

  if (!abierto) {
    return (
      <div className="mt-4">
        <Button type="button" variante="secundario" onClick={() => setAbierto(true)}>
          <Merge size={14} aria-hidden="true" className="mr-1 inline" />
          Unificar {plural} repetidos
        </Button>
      </div>
    )
  }

  return (
    <div className="mt-4 rounded-lg border p-3" style={{ borderColor: 'var(--border)' }}>
      <p className="mb-1 text-sm font-semibold" style={{ color: 'var(--text-primary)' }}>
        Unificar {plural}
      </p>
      <p className="mb-3 text-xs" style={{ color: 'var(--text-secondary)' }}>
        Para cuando la misma persona quedó cargada con dos nombres distintos, como "Costantini SA" y
        "Costantini S.A.". Elegí cuáles son el mismo y con qué nombre queda. Antes de cambiar nada se
        te muestra qué comprobantes se tocan.
      </p>

      <div className="mb-3 max-h-56 overflow-y-auto">
        {nombres.map((nombre) => (
          <label key={nombre} className="flex items-center gap-2 py-1 text-sm" style={{ color: 'var(--text-primary)' }}>
            <input type="checkbox" checked={elegidos.includes(nombre)} onChange={() => alternar(nombre)} />
            {nombre}
          </label>
        ))}
      </div>

      {elegidos.length >= 2 && (
        <div className="mb-3">
          <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            Queda con el nombre
          </label>
          <select
            value={destino}
            onChange={(e) => {
              setDestino(e.target.value)
              setPlan(null)
            }}
            className="w-full rounded-lg border px-2 py-1.5 text-sm"
            style={{ borderColor: 'var(--border)', background: 'var(--surface-1)', color: 'var(--text-primary)' }}
          >
            {elegidos.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </div>
      )}

      {plan && (
        <div
          className="mb-3 rounded-lg border p-2 text-xs"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-2)' }}
        >
          {plan.facturasAfectadas.length === 0 && plan.remitosAfectados.length === 0 ? (
            <p style={{ color: 'var(--text-secondary)' }}>
              No hay ningún comprobante cargado con {plan.absorbidos.length === 1 ? 'ese nombre' : 'esos nombres'}, así
              que no cambia nada.
            </p>
          ) : (
            <>
              <p className="mb-1 font-semibold" style={{ color: 'var(--text-primary)' }}>
                {afectados === 1
                  ? `1 registro pasa a nombre de «${plan.destino}»`
                  : `${afectados} registros pasan a nombre de «${plan.destino}»`}
              </p>
              <ul className="max-h-40 overflow-y-auto" style={{ color: 'var(--text-secondary)' }}>
                {plan.facturasAfectadas.map((f) => (
                  <li key={f.id}>
                    {f.fecha} · {f.contraparte} · {formatoMoneda(f.monto)}
                    {f.numero ? ` · ${f.numero}` : ''}
                  </li>
                ))}
                {plan.remitosAfectados.map((r) => (
                  <li key={r.id}>
                    {r.fecha} · {r.contraparte} · {formatoMoneda(r.monto)} · remito
                  </li>
                ))}
              </ul>
              {/* --text-secondary y no --text-muted: la advertencia de qué se toca y qué no es
                  justo lo que hay que poder leer antes de confirmar, y en letra chica el muted
                  queda en 3.4 de contraste sobre fondo claro. */}
              <p className="mt-1" style={{ color: 'var(--text-secondary)' }}>
                Solo cambia el nombre. Los importes, las fechas y los pagos quedan como están.
              </p>
            </>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {!plan ? (
          <Button
            type="button"
            variante="primario"
            disabled={elegidos.length < 2 || !destino}
            onClick={() => setPlan(planificar(destino, elegidos))}
          >
            Ver qué cambia
          </Button>
        ) : (
          <Button
            type="button"
            variante="primario"
            disabled={plan.absorbidos.length === 0}
            onClick={() => {
              onConfirmar(plan.destino, plan.absorbidos)
              cerrar()
            }}
          >
            Confirmar
          </Button>
        )}
        <Button type="button" variante="secundario" onClick={cerrar}>
          Cancelar
        </Button>
      </div>
    </div>
  )
}

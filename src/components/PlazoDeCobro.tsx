import { useState } from 'react'
import { Clock } from 'lucide-react'
import { formatoMoneda } from '../lib/finance'
import type { PlazoAgrupado, PlazoDeCobro as Datos } from '../lib/plazoDeCobro'

// Cuántos días pasan entre que se termina un trabajo y entra la plata, abierto por sector y por
// cliente.
//
// El DSO de arriba es un promedio de toda la empresa, y un promedio no señala a nadie. Este es el
// mismo número abierto: "Obra civil cobra a 67 días y Metalúrgica a 28" dice dónde mirar, y es el
// mismo dato para el que ejecuta y para el que cobra.
//
// Se ordena de peor a mejor a propósito: arriba el que más tarda, que es sobre el que hay algo
// que hacer.

function Dias({ dias }: { dias: number | null }) {
  if (dias === null) {
    return (
      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
        sin cobros aún
      </span>
    )
  }
  // Los cortes son los de la práctica: hasta 30 días es contado o cuenta corriente normal; más de
  // 60 ya es financiar al cliente sin haberlo decidido.
  const color = dias <= 30 ? 'var(--status-good-text)' : dias <= 60 ? 'var(--status-warning)' : 'var(--status-critical)'
  return (
    <span className="tabular font-semibold" style={{ color }}>
      {dias} días
    </span>
  )
}

function Tabla({ grupos, encabezado }: { grupos: PlazoAgrupado[]; encabezado: string }) {
  if (grupos.length === 0) {
    return (
      <p className="text-sm" style={{ color: 'var(--text-muted)' }}>
        Todavía no hay trabajos entregados para medir.
      </p>
    )
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr style={{ color: 'var(--text-muted)' }}>
            <th className="py-1 text-left text-xs font-semibold">{encabezado}</th>
            <th className="py-1 text-right text-xs font-semibold">Tarda en cobrar</th>
            <th className="py-1 text-right text-xs font-semibold">Cobrados</th>
            <th className="py-1 text-right text-xs font-semibold">Sin cobrar</th>
            <th className="py-1 text-right text-xs font-semibold">El más viejo</th>
          </tr>
        </thead>
        <tbody>
          {grupos.map((g) => (
            <tr key={g.clave} style={{ borderTop: '1px solid var(--border)' }}>
              <td className="py-1.5 pr-2" style={{ color: 'var(--text-primary)' }}>
                {g.etiqueta}
              </td>
              <td className="py-1.5 text-right">
                <Dias dias={g.diasPromedio} />
              </td>
              <td className="tabular py-1.5 text-right text-xs" style={{ color: 'var(--text-secondary)' }}>
                {g.cantidadCobrados > 0 ? `${g.cantidadCobrados} · ${formatoMoneda(g.montoCobrado)}` : '—'}
              </td>
              <td className="tabular py-1.5 text-right text-xs" style={{ color: 'var(--text-secondary)' }}>
                {g.cantidadEnCurso > 0 ? `${g.cantidadEnCurso} · ${formatoMoneda(g.montoEnCurso)}` : '—'}
              </td>
              <td className="tabular py-1.5 text-right text-xs" style={{ color: g.diasDelMasViejo && g.diasDelMasViejo > 60 ? 'var(--status-critical)' : 'var(--text-secondary)' }}>
                {g.diasDelMasViejo !== null ? `${g.diasDelMasViejo} días` : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function PlazoDeCobro({ datos, haySectores }: { datos: Datos; haySectores: boolean }) {
  const [vista, setVista] = useState<'sector' | 'cliente'>(haySectores ? 'sector' : 'cliente')
  if (!datos.general) return null

  const grupos = vista === 'sector' ? datos.porSector : datos.porCliente

  return (
    <section className="rounded-xl border p-5" style={{ borderColor: 'var(--border)', background: 'var(--surface-1)' }}>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-2 text-base font-semibold" style={{ color: 'var(--text-primary)' }}>
          <Clock size={17} aria-hidden="true" /> De la entrega al cobro
        </h3>
        {haySectores && (
          <div className="flex rounded-lg border p-0.5" style={{ borderColor: 'var(--border)' }} role="group" aria-label="Agrupar por">
            {(
              [
                ['sector', 'Por sector'],
                ['cliente', 'Por cliente'],
              ] as const
            ).map(([valor, etiqueta]) => (
              <button
                key={valor}
                type="button"
                onClick={() => setVista(valor)}
                aria-pressed={vista === valor}
                className="rounded-md px-2.5 py-1 text-xs font-medium"
                style={vista === valor ? { background: 'var(--series-blue)', color: '#fff' } : { color: 'var(--text-secondary)' }}
              >
                {etiqueta}
              </button>
            ))}
          </div>
        )}
      </div>
      <p className="mb-4 text-xs" style={{ color: 'var(--text-muted)' }}>
        Días entre que entregás y entra el último peso. Si la factura vino de un remito, cuenta desde la
        entrega — así la demora en facturar no queda escondida. En promedio, todo el negocio tarda{' '}
        <Dias dias={datos.general.diasPromedio} />.
      </p>

      <Tabla grupos={grupos} encabezado={vista === 'sector' ? 'Sector' : 'Cliente'} />

      {datos.sinFechaDeCobro > 0 && (
        <p className="mt-3 text-xs" style={{ color: 'var(--status-warning)' }}>
          {datos.sinFechaDeCobro} {datos.sinFechaDeCobro === 1 ? 'factura figura cobrada' : 'facturas figuran cobradas'} sin
          un pago registrado, así que no se puede saber cuándo entró la plata y{' '}
          {datos.sinFechaDeCobro === 1 ? 'no entra' : 'no entran'} en el promedio. Registrá el cobro desde Cuentas
          corrientes y el dato mejora solo.
        </p>
      )}
    </section>
  )
}

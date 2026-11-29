import { useEffect, useRef, useState, type ReactNode } from 'react'

// Monta lo de adentro recién cuando está por verse.
//
// Los gráficos del Dashboard están abajo de todo, pero su librería —recharts, unos 390 KB— se
// bajaba antes de que la pantalla pudiera mostrar nada. La persona esperaba por algo que todavía
// no estaba mirando.
//
// Con `margen` se empieza a cargar un poco antes de que entre en pantalla, así en el scroll
// normal ya está listo y no se ve el salto.

export function AlEntrarEnPantalla({
  children,
  margen = '300px',
  placeholder,
}: {
  children: ReactNode
  margen?: string
  /** Ocupa el lugar mientras no se montó, para que al aparecer no empuje lo que se está leyendo. */
  placeholder?: ReactNode
}) {
  const ref = useRef<HTMLDivElement>(null)
  // Sin IntersectionObserver (navegador viejo) se muestra de entrada: perder la optimización es
  // mucho mejor que dejar un hueco en blanco para siempre.
  const [visible, setVisible] = useState(() => typeof IntersectionObserver === 'undefined')

  useEffect(() => {
    if (visible || !ref.current) return
    const observador = new IntersectionObserver(
      (entradas) => {
        if (entradas.some((e) => e.isIntersecting)) setVisible(true)
      },
      { rootMargin: margen },
    )
    observador.observe(ref.current)
    return () => observador.disconnect()
  }, [visible, margen])

  if (visible) return <>{children}</>
  return <div ref={ref}>{placeholder}</div>
}

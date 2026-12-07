import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router-dom'
import { FincorpLogo } from './FincorpLogo'
import { BrandHeader } from './BrandHeader'
import { WhatsAppFloatingButton } from './WhatsAppContact'
import { LoginModal } from './LoginModal'
import { Button } from './Button'
import { ThemeToggle } from './ThemeToggle'
import { useAuth } from '../lib/AuthContext'

const SECCIONES: { to: string; label: string; end?: boolean }[] = [
  { to: '/', label: 'Inicio', end: true },
  { to: '/prestamos', label: 'Préstamos' },
  { to: '/empresas', label: 'Para empresas' },
]

/** El estado de la sesión y el botón de salir. Lo usan la barra del sitio y la de la app. */
export function SesionUsuario() {
  const { habilitado, user, cerrarSesion } = useAuth()
  const [mostrarLogin, setMostrarLogin] = useState(false)

  if (!habilitado) return null

  if (user) {
    return (
      <div className="flex items-center gap-2 text-sm">
        <span className="hidden max-w-[140px] truncate sm:inline" style={{ color: 'var(--text-secondary)' }}>
          {user.displayName || user.email}
        </span>
        <Button pill onClick={() => cerrarSesion()} style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
          Cerrar sesión
        </Button>
      </div>
    )
  }

  return (
    <>
      <Button pill onClick={() => setMostrarLogin(true)}>
        Iniciar sesión
      </Button>
      {mostrarLogin && <LoginModal onCerrar={() => setMostrarLogin(false)} />}
    </>
  )
}

export function Layout() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <FincorpLogo />
          <div className="flex flex-wrap items-center gap-3">
            <nav className="flex flex-wrap gap-2" role="tablist">
              {SECCIONES.map((s) => (
                <NavLink
                  key={s.to}
                  to={s.to}
                  end={s.end}
                  className="rounded-full border px-4 py-2 text-sm font-medium transition-colors"
                  style={({ isActive }) =>
                    isActive
                      ? { background: 'var(--series-blue)', borderColor: 'var(--series-blue)', color: 'white' }
                      : { borderColor: 'var(--border)', color: 'var(--text-secondary)', background: 'var(--surface-1)' }
                  }
                >
                  {s.label}
                </NavLink>
              ))}
            </nav>
            <SesionUsuario />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <Outlet />

      <footer className="mt-4 border-t pt-6 pb-10 text-xs" style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}>
        <p className="mb-3 text-center text-xs font-medium tracking-wide uppercase" style={{ color: 'var(--text-muted)' }}>
          Creado por
        </p>
        <div className="flex justify-center">
          <BrandHeader />
        </div>
        <p className="mt-6 text-center">
          <Link to="/terminos" className="underline">
            Términos y Condiciones
          </Link>
          <span aria-hidden="true"> · </span>
          <Link to="/privacidad" className="underline">
            Política de Privacidad
          </Link>
          <span aria-hidden="true"> · </span>
          {/* La Resolución 424/2020 pide que este enlace esté visible en el sitio, así que va en el
              pie de todas las páginas públicas y no escondido adentro de los términos. */}
          <Link to="/arrepentimiento" className="underline">
            Botón de Arrepentimiento
          </Link>
        </p>
      </footer>

      <WhatsAppFloatingButton />
    </div>
  )
}

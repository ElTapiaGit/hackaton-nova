import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react'
import type { Usuario } from './tipos'

// Perfil activo del dispositivo. Se recuerda en localStorage solo por comodidad
// (si no está disponible, se vuelve a pedir el PIN).
const CLAVE = 'silpancheria.perfil'

function leer(): Usuario | null {
  try {
    const crudo = localStorage.getItem(CLAVE)
    return crudo ? (JSON.parse(crudo) as Usuario) : null
  } catch {
    return null
  }
}

interface ContextoSesion {
  usuario: Usuario | null
  entrar: (u: Usuario) => void
  salir: () => void
}

const Ctx = createContext<ContextoSesion | null>(null)

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(leer)

  const entrar = useCallback((u: Usuario) => {
    setUsuario(u)
    try {
      localStorage.setItem(CLAVE, JSON.stringify(u))
    } catch {
      /* sin almacenamiento */
    }
  }, [])

  const salir = useCallback(() => {
    setUsuario(null)
    try {
      localStorage.removeItem(CLAVE)
    } catch {
      /* sin almacenamiento */
    }
  }, [])

  const valor = useMemo(() => ({ usuario, entrar, salir }), [usuario, entrar, salir])
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>
}

export function useSesion() {
  const c = useContext(Ctx)
  if (!c) throw new Error('useSesion fuera de ProveedorSesion')
  return c
}

/** Usuario garantizado (solo dentro de las vistas con sesión). */
export function useUsuario(): Usuario {
  const { usuario } = useSesion()
  if (!usuario) throw new Error('Sin perfil activo')
  return usuario
}

export const NOMBRE_ROL: Record<Usuario['rol'], string> = {
  mesero: 'Mesero',
  cajera: 'Cajera',
  cocina: 'Cocina',
  barra: 'Barra',
  admin: 'Administrador',
}

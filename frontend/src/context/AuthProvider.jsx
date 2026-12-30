import { useEffect, useLayoutEffect, useState } from 'react'
import { AuthContext } from './AuthContext'
import {
  getMe,
  login as loginService,
  logout as logoutService,
} from '../services/authService'
import api from '../services/api'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [sessionExpiree, setSessionExpiree] = useState(false)

  useEffect(() => {
    async function restoreSession() {
      try {
        const response = await getMe()

        setUser(response.data)
      } catch (error) {
        if (error.response?.status !== 401) {
          console.error('Erreur de restauration :', error)
        }

        setUser(null)
      } finally {
        setLoading(false)
      }
    }

    restoreSession()
  }, [])

  /**
   * Session terminée pendant l'utilisation : retour à la connexion.
   * - 401 : le serveur ne reconnaît plus la session ;
   * - 419 : jeton refusé. C'est aussi la réponse à un enregistrement quand la
   *   session est terminée : `getMe` répond alors 401, et on passe par le cas
   *   précédent. Si la session est encore ouverte, on reste sur la page.
   *
   * `useLayoutEffect` : en place avant les premières lectures des pages.
   * `active` : une réponse en retard ne coupe pas la connexion suivante.
   */
  useLayoutEffect(() => {
    if (!user) return undefined
    let active = true

    const intercepteur = api.interceptors.response.use(undefined, (error) => {
      const status = error.response?.status

      if (active && status === 401 && error.config?.url !== '/auth/logout') {
        setUser(null)
        setSessionExpiree(true)
      } else if (active && status === 419) {
        getMe().catch(() => {})
      }

      return Promise.reject(error)
    })

    return () => {
      active = false
      api.interceptors.response.eject(intercepteur)
    }
  }, [user])

  const login = async (email, password) => {
    const response = await loginService(email, password)

    const userData = response.data.user

    setUser(userData)
    setSessionExpiree(false)

    return response
  }

  /**
   * Quitte l'application seulement si la session est bien fermée côté serveur
   * (ou l'était déjà : 401). Sinon l'erreur remonte : afficher la page de
   * connexion ferait croire que le poste peut être laissé à quelqu'un d'autre.
   */
  const logout = async () => {
    try {
      await logoutService()
    } catch (error) {
      if (error.response?.status !== 401) throw error
    }

    setUser(null)
  }

  const value = {
    user,
    loading,
    isAuthenticated: Boolean(user),
    sessionExpiree,
    login,
    logout,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
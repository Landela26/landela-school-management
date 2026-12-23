import { useEffect, useState } from 'react'
import { AuthContext } from './AuthContext'
import {
  getMe,
  login as loginService,
  logout as logoutService,
} from '../services/authService'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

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

  const login = async (email, password) => {
    const response = await loginService(email, password)

    const userData = response.data.user

    setUser(userData)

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
    login,
    logout,
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, test } from 'vitest'

import Sidebar from '../components/layout/Sidebar'
import { fakeServer } from '../test/fakeServer'
import { AuthProvider } from './AuthProvider'
import { useAuth } from './useAuth'

function Ecran() {
  const { isAuthenticated, loading } = useAuth()
  if (loading) return null
  return isAuthenticated ? <Sidebar /> : <p>Page de connexion</p>
}

async function deconnecter(reponse) {
  const user = userEvent.setup()
  fakeServer({
    'GET /auth/me': () => ({ status: 200, data: { data: { id: 1 } } }),
    'POST /auth/logout': reponse,
  })
  render(<MemoryRouter><AuthProvider><Ecran /></AuthProvider></MemoryRouter>)
  await user.click(await screen.findByRole('button', { name: 'Déconnexion' }))
}

test.each([
  ['le serveur confirme', () => ({ status: 200, data: { success: true } })],
  ['la session était déjà fermée', () => ({ status: 401, data: {} })],
])('déconnexion : %s, retour à la connexion', async (_cas, reponse) => {
  await deconnecter(reponse)
  expect(await screen.findByText('Page de connexion')).toBeInTheDocument()
})

test.each([
  ['serveur injoignable', () => null],
  ['panne du serveur', () => ({ status: 500, data: {} })],
  ['jeton refusé', () => ({ status: 419, data: {} })],
])('déconnexion : %s, l’écran prévient que la session est encore ouverte', async (_cas, reponse) => {
  await deconnecter(reponse)
  expect(await screen.findByRole('alert')).toHaveTextContent(/session est encore ouverte/i)
  expect(screen.queryByText('Page de connexion')).not.toBeInTheDocument()
  await waitFor(() => expect(screen.getByRole('button', { name: 'Déconnexion' })).toBeEnabled())
})

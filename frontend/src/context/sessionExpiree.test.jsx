import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, test, vi } from 'vitest'

import App from '../App'
import api, { csrf } from '../services/api'
import { fakeServer, paginated } from '../test/fakeServer'
import { AuthProvider } from './AuthProvider'

vi.mock('react-apexcharts', () => ({ default: () => null }))
// Le jeton CSRF passe par une autre instance d'axios que fakeServer.
vi.spyOn(csrf, 'get').mockResolvedValue({ status: 204 })

const REFUS = { status: 401, data: { success: false, message: 'Utilisateur non authentifié.' } }
const JETON = { status: 419, data: { message: 'CSRF token mismatch.' } }
const CLASSE = {
  id_classe: 1, code_classe: '6A', nom_classe: '6ème A', niveau: '6ème', annee_scolaire: '2026-2027',
}

/** Comme le vrai back : session fermée = 401 en lecture, 419 en écriture. */
function ouvrir({ connecte = true, ...autres } = {}) {
  const session = { ouverte: connecte }
  const requests = fakeServer({
    'GET /auth/me': () => (session.ouverte ? { status: 200, data: { data: { id_utilisateur: 1, username: 'test' } } } : REFUS),
    'GET /classes': () => (session.ouverte ? paginated([CLASSE]) : REFUS),
    'GET /personnels': () => (session.ouverte ? paginated([]) : REFUS),
    'GET /students': (_b, c) => (session.ouverte ? paginated([], c.params) : REFUS),
    'GET /attendances': (_b, c) => (session.ouverte ? paginated([], c.params) : REFUS),
    'POST /classes': () => JETON,
    ...autres,
  })
  render(<MemoryRouter initialEntries={['/classes']}><AuthProvider><App /></AuthProvider></MemoryRouter>)
  return { session, requests }
}

const pageConnexion = () => screen.findByRole('button', { name: 'Se connecter' })

test('session terminée pendant une lecture : retour à la connexion, avec l’explication', async () => {
  const { session } = ouvrir()
  await screen.findByText('6ème A')
  session.ouverte = false
  await api.get('/classes').catch(() => {})
  await pageConnexion()
  expect(screen.getByRole('alert')).toHaveTextContent(/votre session a expiré/i)
})

test('session terminée dès les premières lectures de la page : retour à la connexion', async () => {
  ouvrir({ 'GET /classes': () => REFUS, 'GET /students': () => REFUS })
  await pageConnexion()
  expect(screen.getByRole('alert')).toHaveTextContent(/votre session a expiré/i)
})

test('session terminée pendant un enregistrement (419) : retour à la connexion', async () => {
  const { session } = ouvrir()
  await screen.findByText('6ème A')
  session.ouverte = false
  await api.post('/classes', {}).catch(() => {})
  await pageConnexion()
})

test('jeton refusé mais session encore ouverte : on reste sur la page', async () => {
  const { requests } = ouvrir()
  await screen.findByText('6ème A')
  const avant = requests.length
  await api.post('/classes', {}).catch(() => {})
  await waitFor(() => expect(requests.slice(avant).map((r) => r.route)).toContain('GET /auth/me'))
  expect(screen.getByText('6ème A')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Se connecter' })).not.toBeInTheDocument()
})

test.each([
  ['serveur injoignable', null],
  ['panne du serveur', { status: 500, data: {} }],
  ['action interdite', { status: 403, data: { message: 'Action interdite.' } }],
])('%s : on reste sur la page', async (_cas, reponse) => {
  ouvrir({ 'DELETE /classes/1': () => reponse })
  await screen.findByText('6ème A')
  await expect(api.delete('/classes/1')).rejects.toThrow()
  expect(screen.getByText('6ème A')).toBeInTheDocument()
})

test('première visite sans session : pas de message d’expiration', async () => {
  ouvrir({ connecte: false })
  await pageConnexion()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('déconnexion volontaire, même si la session était déjà fermée : pas de message d’expiration', async () => {
  const user = userEvent.setup()
  ouvrir({ 'POST /auth/logout': () => REFUS })
  await screen.findByText('6ème A')
  await user.click(screen.getByRole('button', { name: 'Déconnexion' }))
  await pageConnexion()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('réponse en retard de l’ancienne session : la nouvelle connexion n’est pas coupée', async () => {
  const user = userEvent.setup()
  let repondre
  ouvrir({
    'GET /lente': () => new Promise((resolve) => { repondre = () => resolve(REFUS) }),
    'POST /auth/logout': () => ({ status: 200, data: { success: true } }),
    'POST /auth/login': () => ({ status: 200, data: { data: { user: { id_utilisateur: 1, username: 'test' } } } }),
  })
  await screen.findByText('6ème A')
  const lente = api.get('/lente').catch(() => {})
  await user.click(screen.getByRole('button', { name: 'Déconnexion' }))
  await pageConnexion()
  await user.type(screen.getByLabelText('Adresse email'), 'test@exemple.com')
  await user.type(screen.getByLabelText('Mot de passe'), 'valeur-de-test')
  await user.click(screen.getByRole('button', { name: 'Se connecter' }))
  await screen.findByRole('button', { name: 'Déconnexion' })
  await act(async () => { repondre(); await lente })
  expect(screen.getByRole('button', { name: 'Déconnexion' })).toBeInTheDocument()
})

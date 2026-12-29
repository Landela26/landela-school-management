import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, test, vi } from 'vitest'
import { AxiosError } from 'axios'

import { AuthContext } from '../context/AuthContext'
import Login from './Login'

const erreur = (status, data = {}) =>
  new AxiosError('Technical message', 'ERR', null, null, status && { status, data })

async function connecter(login) {
  const user = userEvent.setup()
  render(
    <AuthContext.Provider value={{ login, isAuthenticated: false }}><MemoryRouter><Login /></MemoryRouter></AuthContext.Provider>,
  )
  await user.type(screen.getByLabelText(/email/i), 'test@exemple.com')
  await user.type(screen.getByLabelText('Mot de passe'), 'valeur-de-test')
  await user.click(screen.getByRole('button', { name: 'Se connecter' }))
  return screen.findByRole('alert')
}

test.each([
  ['mauvais identifiants', erreur(401), 'Identifiant ou mot de passe incorrect.'],
  ['serveur injoignable', erreur(), /serveur injoignable/i],
  ['panne du serveur', erreur(500, { message: 'SQLSTATE' }), /le serveur a rencontré une erreur/i],
  ['trop de tentatives', erreur(429, { message: 'Too Many Attempts.' }), /trop de tentatives/i],
  ['compte désactivé', erreur(403, { message: 'Votre compte est désactivé.' }), 'Votre compte est désactivé.'],
])('connexion refusée : %s', async (_cas, err, message) => {
  const alerte = await connecter(vi.fn().mockRejectedValue(err))
  expect(alerte).toHaveTextContent(message)
})

test('mot de passe oublié : pas de lien vers une page qui n’existe pas', () => {
  render(
    <AuthContext.Provider value={{ login: vi.fn(), isAuthenticated: false }}><MemoryRouter><Login /></MemoryRouter></AuthContext.Provider>,
  )
  expect(screen.queryByRole('link', { name: /mot de passe oublié/i })).not.toBeInTheDocument()
  expect(screen.getByText(/contactez l’administrateur/i)).toBeInTheDocument()
})

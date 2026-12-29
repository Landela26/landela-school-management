import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, test } from 'vitest'

import { fakeServer, paginated } from '../test/fakeServer'
import EleveDetail from './EleveDetail'
import ElevesSupprimes from './ElevesSupprimes'
import ParametresPage from './ParametresPage'
import PresencesList from './PresencesList'

const ok = (data) => ({ status: 200, data: { success: true, data } })
const panne = () => ({ status: 500, data: { message: 'SQLSTATE[HY000]: General error' } })
const ouvrir = (chemin, path, element) => render(
  <MemoryRouter initialEntries={[chemin]}><Routes><Route path={path} element={element} /></Routes></MemoryRouter>,
)

test.each([
  ['historique', PresencesList, 'GET /attendances'],
  ['élèves supprimés', ElevesSupprimes, 'GET /students/deleted'],
  ['paramètres', ParametresPage, 'GET /settings'],
])('%s : une panne ou une coupure donne un message clair, sans détail technique', async (_nom, Page, route) => {
  const commun = { 'GET /classes': () => ok([]), 'GET /settings': () => ok({}) }
  fakeServer({ ...commun, [route]: panne })
  const { unmount } = ouvrir('/', '/', <Page />)
  expect(await screen.findByText(/le serveur a rencontré une erreur/i)).toBeInTheDocument()
  expect(screen.queryByText(/SQLSTATE/)).not.toBeInTheDocument()
  unmount()

  fakeServer({ ...commun, [route]: () => null })
  ouvrir('/', '/', <Page />)
  expect(await screen.findByText(/serveur injoignable/i)).toBeInTheDocument()
})

test('service absent du serveur : le message prévu reste affiché', async () => {
  fakeServer({ 'GET /classes': () => ok([]), 'GET /settings': () => ({ status: 404, data: {} }) })
  ouvrir('/', '/', <ParametresPage />)
  expect(await screen.findByText(/service des paramètres n’est pas encore disponible/i)).toBeInTheDocument()
})

test('suppression d’un élève : une panne ne montre pas de détail technique', async () => {
  const user = userEvent.setup()
  fakeServer({
    'GET /classes': () => ok([]), 'GET /settings': () => ok({}), 'GET /attendances': () => paginated([]),
    'GET /students/1': () => ok({ id_eleve: 1, nom: 'Test', postnom: 'Eleve', prenom: 'Awa', attributions_cartes: [] }),
    'DELETE /students/1': panne,
  })
  ouvrir('/e/1', '/e/:id', <EleveDetail />)
  await user.click(await screen.findByRole('button', { name: 'Supprimer' }))
  await user.click((await screen.findAllByRole('button', { name: 'Supprimer' })).pop())
  expect(await screen.findByText(/le serveur a rencontré une erreur/i)).toBeInTheDocument()
})

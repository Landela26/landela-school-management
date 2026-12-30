import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { expect, test, vi } from 'vitest'

import { fakeServer, paginated } from '../test/fakeServer'
import ClassesList from './ClassesList'

vi.mock('../components/charts/ClassesPointageChart', () => ({ default: () => null }))

const CLASSES = [
  { id_classe: 1, code_classe: '6A-2025', nom_classe: '6ème A', niveau: '6ème', annee_scolaire: '2025-2026', id_enseignant: 1, statut: 'active' },
  { id_classe: 2, code_classe: '5A-2025', nom_classe: '5ème A', niveau: '5ème', annee_scolaire: '2025-2026', id_enseignant: 1, statut: 'active' },
]
const ELEVES = Array.from({ length: 120 }, (_, i) => ({ id_eleve: i + 1, nom: `N${i}`, classe_id: i === 119 ? 1 : 9 }))
const ok = (data) => ({ status: 200, data: { success: true, data } })

function ouvrir(routes = {}) {
  const requests = fakeServer({
    'GET /classes': () => ok(CLASSES),
    'GET /personnels': () => ok([{ id_personnel: 1, nom: 'Mbuyi', prenom: 'Jean' }]),
    'GET /students': (_b, c) => paginated(ELEVES, c.params),
    ...routes,
  })
  render(<MemoryRouter><ClassesList /></MemoryRouter>)
  return requests
}
const envoyees = (requests, methode) => requests.filter((r) => r.route.startsWith(methode))

async function remplir(user, valeurs) {
  const dialogue = within(await screen.findByRole('dialog'))
  for (const [champ, valeur] of Object.entries(valeurs)) {
    const el = dialogue.getByLabelText(new RegExp(`^${champ}`))
    await user.clear(el)
    await user.type(el, valeur)
  }
  return dialogue
}
async function creer(user, valeurs) {
  await user.click(await screen.findByRole('button', { name: /ajouter une classe/i }))
  const dialogue = await remplir(user, { Code: '4A-2026', Nom: '4ème A', Niveau: '4ème', 'Année scolaire': '2026-2027', ...valeurs })
  await user.selectOptions(dialogue.getByLabelText(/^Enseignant/), '1')
  await user.click(dialogue.getByRole('button', { name: /créer la classe/i }))
  return dialogue
}

test('suppression refusée tant que la classe a des élèves', async () => {
  const user = userEvent.setup()
  const requests = ouvrir()
  await user.click(await screen.findByRole('button', { name: 'Supprimer 6ème A' }))
  const dialogue = within(await screen.findByRole('dialog'))

  expect(await dialogue.findByText(/a encore 1 élève/i)).toBeInTheDocument()
  expect(dialogue.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument()
  expect(dialogue.getByRole('button', { name: /voir les élèves/i })).toBeInTheDocument()
  expect(envoyees(requests, 'DELETE')).toEqual([])
})

test('suppression possible pour une classe vide', async () => {
  const user = userEvent.setup()
  const requests = ouvrir({ 'DELETE /classes/2': () => ok(null) })
  await user.click(await screen.findByRole('button', { name: 'Supprimer 5ème A' }))
  await user.click(await within(await screen.findByRole('dialog')).findByRole('button', { name: 'Supprimer' }))
  await waitFor(() => expect(envoyees(requests, 'DELETE')).toHaveLength(1))
  expect(await screen.findByText('Classe supprimée.')).toBeInTheDocument()
})

test('si la vérification des élèves échoue, la suppression reste bloquée', async () => {
  const user = userEvent.setup()
  ouvrir({ 'GET /students': () => null })
  await user.click(await screen.findByRole('button', { name: 'Supprimer 5ème A' }))
  const dialogue = within(await screen.findByRole('dialog'))
  expect(await dialogue.findByText(/serveur injoignable/i)).toBeInTheDocument()
  expect(dialogue.queryByRole('button', { name: 'Supprimer' })).not.toBeInTheDocument()
})

test('refus du serveur à la suppression : message dans la fenêtre, la liste reste visible', async () => {
  const user = userEvent.setup()
  ouvrir({ 'DELETE /classes/2': () => ({ status: 409, data: { success: false, message: 'Classe utilisée.' } }) })
  await user.click(await screen.findByRole('button', { name: 'Supprimer 5ème A' }))
  const dialogue = within(await screen.findByRole('dialog'))
  await user.click(await dialogue.findByRole('button', { name: 'Supprimer' }))
  expect(await dialogue.findByText('Classe utilisée.')).toBeInTheDocument()
  expect(screen.getByText('6A-2025')).toBeInTheDocument()
})

test.each([
  ['code déjà utilisé', { Code: ' 6a-2025 ' }, /code est déjà utilisé/i],
  ['même nom la même année', { Nom: '6ÈME A', 'Année scolaire': '2025-2026' }, /porte déjà ce nom/i],
  ['années non consécutives', { 'Année scolaire': '2026-2020' }, /années qui se suivent/i],
])('création refusée : %s', async (_cas, valeurs, message) => {
  const user = userEvent.setup()
  const requests = ouvrir()
  const dialogue = await creer(user, valeurs)
  expect(await dialogue.findByText(message)).toBeInTheDocument()
  expect(envoyees(requests, 'POST')).toEqual([])
})

test('création : même nom accepté pour une autre année', async () => {
  const user = userEvent.setup()
  const requests = ouvrir({ 'POST /classes': () => ({ status: 201, data: { success: true } }) })
  await creer(user, { Nom: '6ème A' })
  await waitFor(() => expect(envoyees(requests, 'POST')).toHaveLength(1))
})

test('modification : une classe n’est pas son propre doublon', async () => {
  const user = userEvent.setup()
  const requests = ouvrir({ 'PUT /classes/1': () => ok(CLASSES[0]) })
  await user.click(await screen.findByRole('button', { name: 'Modifier 6ème A' }))
  const dialogue = await remplir(user, { Niveau: 'Sixième' })
  await user.click(dialogue.getByRole('button', { name: /enregistrer/i }))
  await waitFor(() => expect(envoyees(requests, 'PUT')).toHaveLength(1))
})

test('refus du serveur sur un champ : le message s’affiche une seule fois', async () => {
  const user = userEvent.setup()
  const message = 'Le niveau ne doit pas dépasser 50 caractères.'
  ouvrir({ 'POST /classes': () => ({ status: 422, data: { success: false, message, errors: { niveau: [message] } } }) })
  const dialogue = await creer(user, {})
  expect(await dialogue.findAllByText(message)).toHaveLength(1)
})

test('refus du serveur sans champ connu : le message reste visible en haut du formulaire', async () => {
  const user = userEvent.setup()
  const message = 'La classe parente n’existe pas.'
  ouvrir({ 'POST /classes': () => ({ status: 422, data: { success: false, message, errors: { id_classe_parent: [message] } } }) })
  const dialogue = await creer(user, {})
  expect(await dialogue.findByText(message)).toBeInTheDocument()
})

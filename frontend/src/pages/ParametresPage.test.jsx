import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, test } from 'vitest'

import { fakeServer, paginated } from '../test/fakeServer'
import EleveDetail from './EleveDetail'
import ElevesSupprimes from './ElevesSupprimes'
import ParametresPage from './ParametresPage'

const reglages = (late_after, student_deletion_delay_days) => ({
  status: 200, data: { success: true, data: { late_after, student_deletion_delay_days } },
})

async function ouvrir(routes = {}, jours = 45) {
  const requests = fakeServer({ 'GET /settings': () => reglages('07:45', jours), ...routes })
  render(<ParametresPage />)
  const heure = await screen.findByLabelText('Seuil de retard')
  return {
    requests, heure,
    delai: screen.getByLabelText('Délai de suppression définitive'),
    enregistrer: screen.getByRole('button', { name: 'Enregistrer' }),
  }
}
const saisir = (champ, value) => fireEvent.change(champ, { target: { value } })
const envois = (requests) => requests.filter((r) => r.route === 'PUT /settings')

test('affiche les réglages du serveur ; rien à enregistrer sans changement', async () => {
  const { heure, delai, enregistrer } = await ouvrir()
  expect(heure).toHaveValue('07:45')
  expect(delai).toHaveValue(45)
  expect(enregistrer).toBeDisabled()
})

test('heure limite : le texte dit que l’heure exacte compte déjà comme un retard', async () => {
  await ouvrir()
  expect(screen.getByText(/tout pointage effectué/i)).toHaveTextContent(
    'Tout pointage effectué à partir de cette heure est compté comme un retard.',
  )
})

test('enregistre les deux réglages et le confirme', async () => {
  const user = userEvent.setup()
  const { requests, heure, delai, enregistrer } = await ouvrir({
    'PUT /settings': (b) => reglages(b.late_after, b.student_deletion_delay_days),
  })
  saisir(heure, '08:30')
  saisir(delai, '60')
  await user.click(enregistrer)
  expect(await screen.findByText('Paramètres enregistrés.')).toBeInTheDocument()
  expect(envois(requests).map((r) => r.body)).toEqual([{ late_after: '08:30', student_deletion_delay_days: 60 }])
  expect(enregistrer).toBeDisabled()
})

test.each([
  ['heure vide', 'heure', '', /heure invalide/i],
  ['délai vide', 'delai', '', /nombre de jours ≥ 1/i],
  ['délai à zéro', 'delai', '0', /nombre de jours ≥ 1/i],
  ['délai à virgule', 'delai', '1.5', /nombre de jours ≥ 1/i],
  ['délai trop long', 'delai', '3651', /maximum 3650 jours/i],
])('%s : refusé sans appeler le serveur', async (_cas, champ, valeur, message) => {
  const page = await ouvrir()
  saisir(page[champ], valeur)
  fireEvent.submit(page.enregistrer.closest('form'))
  expect(await screen.findByText(message)).toBeInTheDocument()
  expect(envois(page.requests)).toHaveLength(0)
})

test('« Valeurs par défaut » remplit le formulaire, sans enregistrer', async () => {
  const user = userEvent.setup()
  const { requests, heure, delai, enregistrer } = await ouvrir()
  await user.click(screen.getByRole('button', { name: 'Valeurs par défaut' }))
  expect(heure).toHaveValue('08:00')
  expect(delai).toHaveValue(30)
  expect(enregistrer).toBeEnabled()
  expect(envois(requests)).toHaveLength(0)
})

test('serveur injoignable : message clair et saisie conservée', async () => {
  const user = userEvent.setup()
  const { delai, enregistrer } = await ouvrir({ 'PUT /settings': () => null })
  saisir(delai, '60')
  await user.click(enregistrer)
  expect(await screen.findByText(/serveur injoignable/i)).toBeInTheDocument()
  expect(delai).toHaveValue(60)
  expect(screen.queryByText('Paramètres enregistrés.')).not.toBeInTheDocument()
})

// --- Délai affiché : « 1 jour », « 45 jours » ---

test.each([[1, 'jour'], [45, 'jours']])('Paramètres : %i %s', async (jours, mot) => {
  const { delai } = await ouvrir({}, jours)
  expect(delai.parentElement).toHaveTextContent(new RegExp(`^${mot}$`))
})

test.each([[1, 'pendant 1 jour.'], [45, 'pendant 45 jours.']])('Élèves supprimés, délai de %i : « %s »', async (jours, texte) => {
  fakeServer({
    'GET /settings': () => reglages('08:00', jours),
    'GET /classes': () => paginated([]),
    'GET /students/deleted': (_b, c) => paginated([], c.params),
  })
  render(<MemoryRouter><ElevesSupprimes /></MemoryRouter>)
  await waitFor(() => expect(screen.getByText(/peut être réintégré pendant/)).toHaveTextContent(texte))
})

test.each([[1, 'pendant 1 jour.'], [45, 'pendant 45 jours.']])('Suppression d’un élève, délai de %i : « %s »', async (jours, texte) => {
  const user = userEvent.setup()
  fakeServer({
    'GET /settings': () => reglages('08:00', jours),
    'GET /students/1': () => ({
      status: 200,
      data: { success: true, data: { id_eleve: 1, nom: 'Test', postnom: 'Eleve', prenom: 'Awa', statut: 'actif' } },
    }),
    'GET /attendances': (_b, c) => paginated([], c.params),
  })
  render(
    <MemoryRouter initialEntries={['/eleves/eleve/1']}>
      <Routes><Route path="/eleves/eleve/:id" element={<EleveDetail />} /></Routes>
    </MemoryRouter>,
  )
  await user.click(await screen.findByRole('button', { name: /supprimer/i }))
  await waitFor(() => expect(screen.getByText(/vous pourrez le réintégrer/i)).toHaveTextContent(texte))
})

import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, test } from 'vitest'

import { fakeServer, paginated } from '../test/fakeServer'
import ClasseEleves from './ClasseEleves'
import EleveDetail from './EleveDetail'

const ok = (data) => ({ status: 200, data: { success: true, data } })
const panne = { status: 500, data: { message: 'SQLSTATE[HY000]' } }
const CLASSE = { id_classe: 1, nom_classe: '6ème A', niveau: '6ème', annee_scolaire: '2025-2026' }
const eleve = (id_eleve, nom, postnom, prenom) => ({
  id_eleve, nom, postnom, prenom, sexe: 'F', date_naissance: '2014-05-06', adresse: 'Avenue du Test',
  statut: 'actif', classe_id: 1, classe: CLASSE, attributions_cartes: [],
})
// Comme le back : le dernier ajouté en premier.
const ELEVES = [
  eleve(5, 'Zola', 'Ilunga', 'Marie-Bénédicte'), eleve(4, 'Éyenga', 'Mbéki', 'Zoé'),
  eleve(3, 'Ngoy', 'Kalala', 'David'), eleve(2, 'ngoy', 'Ilunga', 'Awa'), eleve(1, 'Bondo', 'Kisinza', 'Josué'),
]

function serveur(routes = {}) {
  return fakeServer({
    'GET /classes': () => ok([CLASSE]),
    'GET /settings': () => ok({}),
    'GET /students': (_b, { params }) => paginated(ELEVES.filter((e) => String(e.classe_id) === String(params.classe_id)), params),
    'GET /students/3': () => ok(ELEVES[2]),
    'GET /attendances': () => paginated([
      { id_presence: 1, id_eleve: 3, statut_presence: 'retard', date_heure: '2026-12-01T08:10:00+01:00', source_pointage: 'nfc' },
    ]),
    ...routes,
  })
}
const afficher = (...chemins) => render(
  <MemoryRouter initialEntries={chemins}>
    <Routes>
      <Route path="/eleves" element={<p>Page des classes</p>} />
      <Route path="/eleves/classe/:classeId" element={<ClasseEleves />} />
      <Route path="/eleves/eleve/:id" element={<EleveDetail />} />
    </Routes>
  </MemoryRouter>,
)
const noms = () => screen.queryAllByRole('listitem').map((li) => li.querySelector('p').textContent)

test('liste : les élèves sont par ordre alphabétique, sans tenir compte des accents ni des majuscules', async () => {
  serveur()
  afficher('/eleves/classe/1')
  await screen.findByText(/Bondo/)
  expect(noms()).toEqual([
    'Bondo Kisinza Josué', 'Éyenga Mbéki Zoé', 'ngoy Ilunga Awa', 'Ngoy Kalala David', 'Zola Ilunga Marie-Bénédicte',
  ])
})

test.each([
  ['zoe', ['Éyenga Mbéki Zoé']],
  ['EYENGA', ['Éyenga Mbéki Zoé']],
  ['David Ngoy', ['Ngoy Kalala David']],
  ['ngoy  kalala ', ['Ngoy Kalala David']],
  ['marie benedicte', ['Zola Ilunga Marie-Bénédicte']],
  ['ngoy', ['ngoy Ilunga Awa', 'Ngoy Kalala David']],
  ['ngoy josue', []],
])('recherche « %s »', async (texte, attendus) => {
  const user = userEvent.setup()
  serveur()
  afficher('/eleves/classe/1')
  await user.type(await screen.findByPlaceholderText(/rechercher/i), texte)
  expect(noms()).toEqual(attendus)
})

test('classe inconnue : on le dit, sans proposer d’y ajouter un élève', async () => {
  const user = userEvent.setup()
  serveur()
  afficher('/eleves/classe/999')
  expect(await screen.findByText('Classe introuvable')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /ajouter/i })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Retour aux classes' }))
  expect(screen.getByText('Page des classes')).toBeInTheDocument()
})

test('fiche : si l’historique ne charge pas, la fiche reste affichée et on peut réessayer', async () => {
  const user = userEvent.setup()
  let essais = 0
  const retard = { id_presence: 1, id_eleve: 3, statut_presence: 'retard', date_heure: '2026-12-01T08:10:00+01:00', source_pointage: 'nfc' }
  const requests = serveur({ 'GET /attendances': () => (++essais === 1 ? panne : paginated([retard])) })
  afficher('/eleves/eleve/3')
  expect(await screen.findByText(/le serveur a rencontré une erreur/i)).toBeInTheDocument()
  expect(screen.getByRole('heading', { name: 'Ngoy Kalala David' })).toBeInTheDocument()
  // On ne sait pas : ni zéro pointage, ni statistiques.
  expect(screen.queryByText(/aucun pointage/i)).not.toBeInTheDocument()
  expect(screen.queryByText('Taux de présence')).not.toBeInTheDocument()

  await user.click(screen.getByRole('button', { name: 'Réessayer' }))
  expect((await screen.findByText('Retards')).parentElement).toHaveTextContent('1')
  expect(requests.filter((r) => r.route === 'GET /students/3')).toHaveLength(1)
})

test('fiche : serveur injoignable, on peut réessayer', async () => {
  const user = userEvent.setup()
  let essais = 0
  serveur({ 'GET /students/3': () => (++essais === 1 ? null : ok(ELEVES[2])) })
  afficher('/eleves/eleve/3')
  expect(await screen.findByText(/serveur injoignable/i)).toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Réessayer' }))
  expect(await screen.findByRole('heading', { name: 'Ngoy Kalala David' })).toBeInTheDocument()
})

test('fiche : élève inconnu, réessayer ne servirait à rien', async () => {
  serveur({ 'GET /students/3': () => ({ status: 404, data: { success: false, message: 'Élève non trouvé.' } }) })
  afficher('/eleves/eleve/3')
  expect(await screen.findByText('Élève non trouvé.')).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Retour aux classes' })).toBeInTheDocument()
})

test('fiche ouverte par un lien direct : « Retour » mène à la classe de l’élève', async () => {
  const user = userEvent.setup()
  serveur()
  afficher('/eleves/eleve/3')
  await user.click(await screen.findByRole('button', { name: 'Retour' }))
  expect(await screen.findByRole('heading', { name: '6ème A' })).toBeInTheDocument()
})

test('fiche ouverte depuis la liste : « Retour » revient à la page d’avant', async () => {
  const user = userEvent.setup()
  serveur()
  afficher('/eleves/classe/1')
  await user.click(await screen.findByRole('button', { name: /Ngoy Kalala David/ }))
  await user.click(await screen.findByRole('button', { name: 'Retour' }))
  await waitFor(() => expect(noms()).toHaveLength(5))
})

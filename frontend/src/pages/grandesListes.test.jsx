import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import DashboardAnalytics from '../components/charts/DashboardAnalytics'
import { fakeServer, paginated } from '../test/fakeServer'
import ClasseEleves from './ClasseEleves'
import EleveClasses from './EleveClasses'
import EleveDetail from './EleveDetail'
import ElevesSupprimes from './ElevesSupprimes'
import PointagePage from './PointagePage'

// Le dessin du graphique n'est pas testé ici (jsdom ne sait pas le rendre).
vi.mock('react-apexcharts', () => ({ default: () => null }))

const CLASSES = [{ id_classe: 1, nom_classe: '6ème A' }, { id_classe: 2, nom_classe: '5ème A' }]
// 250 élèves : les 3 de la 6ème A sont les plus anciens, donc en dernière page.
const ELEVES = Array.from({ length: 250 }, (_, i) => {
  const id = 250 - i
  const classe = id <= 3 ? CLASSES[0] : CLASSES[1]
  return {
    id_eleve: id, nom: `Nom${id}`, postnom: 'Test', prenom: `Prenom${id}`, sexe: 'F', statut: 'actif',
    date_naissance: '2013-08-03', classe_id: classe.id_classe, classe, attributions_cartes: [],
  }
})
const pointage = (n, id_eleve, statut_presence, date_heure = '2026-12-23T07:00:00+00:00') => ({
  id_presence: n, id_eleve, statut_presence, date_heure, classe_snapshot: id_eleve <= 3 ? '6ème A' : '5ème A', source_pointage: 'manuel',
})
const ok = (data) => ({ status: 200, data: { success: true, data } })
const commun = {
  'GET /classes': () => ok(CLASSES),
  'GET /settings': () => ok({}),
  'GET /students': (_b, c) => paginated(ELEVES, c.params),
}
const ouvrir = (chemin, path, element) => render(
  <MemoryRouter initialEntries={[chemin]}><Routes><Route path={path} element={element} /></Routes></MemoryRouter>,
)

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 9, 30) }) })
afterEach(() => { vi.useRealTimers() })

test('élèves par classe : les effectifs comptent tous les élèves', async () => {
  fakeServer(commun)
  ouvrir('/eleves', '/eleves', <EleveClasses />)
  expect(within(await screen.findByRole('button', { name: /6ème A/ })).getByText('3 élèves')).toBeInTheDocument()
  expect(within(screen.getByRole('button', { name: /5ème A/ })).getByText('247 élèves')).toBeInTheDocument()
})

test('liste d’une classe : montre les élèves de la dernière page', async () => {
  fakeServer(commun)
  ouvrir('/eleves/classe/1', '/eleves/classe/:classeId', <ClasseEleves />)
  expect(await screen.findByText(/Prenom1$/)).toBeInTheDocument()
  expect(screen.getByText(/Prenom3$/)).toBeInTheDocument()
})

test('pointage : la classe entière peut être pointée', async () => {
  fakeServer({ ...commun, 'GET /attendances': (_b, c) => paginated([], c.params) })
  ouvrir('/p?classe=5%C3%A8me%20A', '/p', <PointagePage />)
  expect(await screen.findByText('Prenom4')).toBeInTheDocument()
  expect(screen.getByText(/\/ 247/)).toBeInTheDocument()
})

test('tableau de bord : totaux du jour complets, sans charger deux fois les élèves', async () => {
  const user = userEvent.setup()
  const jour = ELEVES.slice(0, 200).map((e, i) => pointage(i, e.id_eleve, i < 150 ? 'present' : 'absent'))
  const requests = fakeServer({ ...commun, 'GET /attendances': (_b, c) => paginated(jour, c.params) })
  ouvrir('/', '/', <DashboardAnalytics />)

  const tuile = async (nom) => (await screen.findByText(nom)).closest('button')
  expect(await tuile('Élèves')).toHaveTextContent('250')
  expect(await tuile('Présents')).toHaveTextContent('150')
  expect(await tuile('Absents')).toHaveTextContent('50')
  expect(await tuile('Taux de présence')).toHaveTextContent('60%')

  await user.click(screen.getByRole('button', { name: 'Données' }))
  const ligne = (await screen.findByRole('cell', { name: '5ème A' })).closest('tr')
  expect(within(ligne).getAllByRole('cell').map((c) => c.textContent)).toEqual(['5ème A', '150', '0', '50', '47', '247', '81%'])
  expect(requests.filter((r) => r.route === 'GET /students')).toHaveLength(3)
})

test('élèves supprimés : tous sont proposés à la réintégration', async () => {
  const supprimes = ELEVES.slice(0, 45).map((e) => ({ ...e, deleted_at: '2026-12-20T10:00:00Z' }))
  fakeServer({ ...commun, 'GET /students/deleted': (_b, c) => paginated(supprimes, c.params) })
  ouvrir('/eleves/supprimes', '/eleves/supprimes', <ElevesSupprimes />)
  expect(await screen.findAllByRole('button', { name: /réintégrer/i })).toHaveLength(45)
})

test('une page qui échoue affiche une erreur, jamais une liste incomplète', async () => {
  fakeServer({
    ...commun,
    'GET /students': (_b, c) => (c.params.page === 2 ? { status: 500, data: { message: 'SQLSTATE' } } : paginated(ELEVES, c.params)),
  })
  ouvrir('/eleves', '/eleves', <EleveClasses />)
  expect(await screen.findByText('Erreur de chargement')).toBeInTheDocument()
  expect(screen.queryByText(/SQLSTATE/)).not.toBeInTheDocument()
})

/** Historique d'une classe : `jours` jours d'école, 30 élèves pointés par jour, l'élève 1 en retard. */
const historique = (jours) => Array.from({ length: jours * 30 }, (_, i) => {
  const jour = new Date(Date.UTC(2026, 11, 22 - Math.floor(i / 30), 7)).toISOString()
  return pointage(i + 1, (i % 30) + 1, i % 30 === 0 ? 'retard' : 'present', jour)
})
const tuileStat = async (nom) => (await screen.findByText(nom)).parentElement
const fiche = (rows) => {
  const requests = fakeServer({
    ...commun,
    'GET /students/1': () => ok(ELEVES.find((e) => e.id_eleve === 1)),
    'GET /attendances': (_b, c) => paginated(rows, c.params),
  })
  ouvrir('/eleves/eleve/1', '/eleves/eleve/:id', <EleveDetail />)
  return requests
}

test('fiche élève : les statistiques dépassent les 100 derniers pointages de la classe', async () => {
  const requests = fiche(historique(12))
  expect(await tuileStat('Retards')).toHaveTextContent('12')
  expect(screen.queryByText(/calculé depuis/i)).not.toBeInTheDocument()
  expect(requests.find((r) => r.route === 'GET /attendances').params).toMatchObject({ class_id: 1, id_eleve: 1 })
})

test('fiche élève : si l’historique est trop long, la période prise en compte est indiquée', async () => {
  const requests = fiche(historique(60))
  // 1000 lignes = 33 jours complets de 30 élèves ; le 34e, coupé, n'est pas compté.
  expect(await screen.findByText('Calculé depuis le 20/11/2026')).toBeInTheDocument()
  expect(await tuileStat('Retards')).toHaveTextContent('33')
  expect(requests.filter((r) => r.route === 'GET /attendances')).toHaveLength(10)
})

test('fiche élève : historique trop long sur un seul jour, on prévient au lieu d’annoncer zéro pointage', async () => {
  const memeJour = Array.from({ length: 1100 }, (_, i) => pointage(i + 1, i === 0 ? 1 : i + 1000, 'present'))
  fiche(memeJour)
  expect(await screen.findByText(/historique incomplet/i)).toBeInTheDocument()
  expect(screen.queryByText('Aucun pointage enregistré pour cet élève.')).not.toBeInTheDocument()
})

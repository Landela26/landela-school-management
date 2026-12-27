import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import ClassesPointageChart from '../components/charts/ClassesPointageChart'
import DashboardAnalytics from '../components/charts/DashboardAnalytics'
import { fakeServer, paginated } from '../test/fakeServer'
import PointagePage from './PointagePage'
import PresencesList from './PresencesList'

// Le dessin du graphique n'est pas testé ici (jsdom ne sait pas le rendre).
vi.mock('react-apexcharts', () => ({ default: () => null }))

const JOUR = '2026-12-23'
const CLASSE = { id_classe: 1, nom_classe: '6ème A' }
const ELEVES = ['Awa', 'Ben', 'Cleo'].map((prenom, i) => ({
  id_eleve: i + 1, nom: 'Test', postnom: 'Eleve', prenom, statut: 'actif', classe_id: 1, classe: CLASSE,
}))

/** Vrai comportement du back : plus récents d'abord, filtre par date. `badger` imite une carte posée. */
function serveur(autres = {}) {
  const presences = []
  const etat = { panne: false }
  const requests = fakeServer({
    'GET /classes': () => ({ status: 200, data: { success: true, data: [CLASSE] } }),
    'GET /students': (_b, c) => paginated(ELEVES, c.params),
    'GET /attendances': (_b, c) => (etat.panne ? null : paginated(
      presences.filter((p) => !c.params.date || p.date_heure.startsWith(c.params.date)), c.params,
    )),
    ...autres,
  })
  const badger = (id_eleve, statut_presence = 'present') => presences.unshift({
    id_presence: presences.length + 1, id_eleve, statut_presence, date_heure: `${JOUR}T07:0${presences.length}:00+00:00`,
    nom_eleve_snapshot: `Test Eleve ${ELEVES[id_eleve - 1].prenom}`, classe_snapshot: '6ème A', source_pointage: 'nfc',
  })
  const nb = () => requests.filter((r) => r.route === 'GET /attendances').length
  return { badger, etat, nb, requests }
}

const attendre = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))
const afficher = (page, url = '/') => render(<MemoryRouter initialEntries={[url]}>{page}</MemoryRouter>)
const pointage = () => afficher(<PointagePage />, '/presences/pointage?classe=6%C3%A8me%20A')
const ligne = async (prenom) => within((await screen.findByText(prenom)).closest('li'))
const compteur = () => screen.queryByText(/\d+ élèves pointé/)?.textContent.replace(/\s+/g, ' ')
const cacher = (hidden) => {
  vi.spyOn(document, 'hidden', 'get').mockReturnValue(hidden)
  fireEvent(document, new Event('visibilitychange'))
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], shouldAdvanceTime: true, now: new Date(2026, 11, 23, 9, 30) })
})
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers() })

test('Pointage : une carte posée sur le lecteur apparaît sans recharger la page', async () => {
  const { badger } = serveur()
  pointage()
  expect((await ligne('Awa')).queryByText('Déjà pointé')).toBeNull()

  badger(1, 'retard')
  await attendre(6000)
  const awa = await ligne('Awa')
  expect(awa.getByText('Déjà pointé')).toBeInTheDocument()
  expect(awa.getByRole('button', { name: 'Retard' })).toHaveAttribute('aria-pressed', 'true')
  expect((await ligne('Ben')).getByRole('button', { name: 'Présent' })).toBeEnabled()
})

test('Pointage : l’actualisation ne touche pas à un enregistrement en cours', async () => {
  let repondre
  const { badger } = serveur({ 'POST /attendances': () => new Promise((r) => { repondre = r }) })
  pointage()
  fireEvent.click((await ligne('Ben')).getByRole('button', { name: 'Présent' }))
  badger(1)
  await attendre(6000)
  expect((await ligne('Awa')).getByText('Déjà pointé')).toBeInTheDocument()
  expect((await ligne('Ben')).getByText('Enreg.…')).toBeInTheDocument()

  await act(async () => repondre({ status: 201, data: { success: true, data: { statut_presence: 'present' } } }))
  expect(await (await ligne('Ben')).findByText('Enregistré')).toBeInTheDocument()
})

test('Tableau de bord : tuiles et graphique suivent, et la liste complète n’est rechargée que s’il y a du nouveau', async () => {
  const { badger, requests } = serveur()
  badger(1)
  afficher(<DashboardAnalytics />)
  await waitFor(() => expect(compteur()).toMatch(/^1 \/ 3/))
  const completes = () => requests.filter((r) => r.route === 'GET /attendances' && r.params.per_page === 100).length

  await attendre(16000)
  expect(completes()).toBe(1)

  badger(2, 'retard')
  await attendre(6000)
  expect(compteur()).toMatch(/^2 \/ 3/)
  expect(screen.getByText('Retards').parentElement.parentElement).toHaveTextContent('1')
  expect(completes()).toBe(2)
})

test('Graphique de la page Classes : suit le jour même, mais pas une date passée', async () => {
  const { badger, nb } = serveur()
  afficher(<ClassesPointageChart classes={[CLASSE]} />)
  await waitFor(() => expect(compteur()).toMatch(/^0 \/ 3/))
  badger(1)
  await attendre(6000)
  expect(compteur()).toMatch(/^1 \/ 3/)

  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-22' } })
  await waitFor(() => expect(compteur()).toMatch(/^0 \/ 3/))
  const avant = nb()
  await attendre(16000)
  expect(nb()).toBe(avant)
})

test('Historique : le nouveau pointage arrive en tête, une coupure n’efface pas la liste', async () => {
  const { badger, etat } = serveur()
  badger(1)
  afficher(<PresencesList />)
  await screen.findByText('Test Eleve Awa')

  etat.panne = true
  await attendre(6000)
  expect(screen.getByText('Test Eleve Awa')).toBeInTheDocument()
  expect(screen.queryByText('Erreur de chargement')).toBeNull()

  etat.panne = false
  badger(2)
  await attendre(6000)
  expect(screen.getAllByRole('row')[1]).toHaveTextContent('Test Eleve Ben')
})

test('onglet caché : aucune requête, puis mise à jour dès le retour', async () => {
  const { badger, nb } = serveur()
  pointage()
  await ligne('Awa')
  cacher(true)
  const avant = nb()
  badger(1)
  await attendre(30000)
  expect(nb()).toBe(avant)

  cacher(false)
  await attendre(100)
  expect((await ligne('Awa')).getByText('Déjà pointé')).toBeInTheDocument()
})

test('sans activité pendant une heure, l’actualisation s’arrête et laisse la session expirer', async () => {
  const { badger, nb } = serveur()
  pointage()
  await ligne('Awa')
  await attendre(6000) // l'actualisation tourne bien avant la pause
  expect(nb()).toBe(2)
  vi.setSystemTime(new Date(2026, 11, 23, 10, 31))
  await attendre(6000)
  const avant = nb()
  badger(1)
  await attendre(20000)
  expect(nb()).toBe(avant)

  fireEvent.pointerMove(window)
  await attendre(6000)
  expect((await ligne('Awa')).getByText('Déjà pointé')).toBeInTheDocument()
})

test('page quittée : plus aucune requête', async () => {
  const { nb } = serveur()
  const { unmount } = pointage()
  await ligne('Awa')
  unmount()
  const avant = nb()
  await attendre(20000)
  expect(nb()).toBe(avant)
})

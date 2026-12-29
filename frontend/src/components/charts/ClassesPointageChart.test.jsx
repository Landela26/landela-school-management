import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { fakeServer, paginated } from '../../test/fakeServer'
import ClassesPointageChart from './ClassesPointageChart'
import DashboardAnalytics from './DashboardAnalytics'

// Le dessin du graphique n'est pas testé ici (jsdom ne sait pas le rendre).
vi.mock('react-apexcharts', () => ({ default: () => null }))

const CLASSES = [{ id_classe: 1, nom_classe: '6ème A' }]
const ELEVES = [1, 2, 3].map((id) => ({ id_eleve: id, nom: `N${id}`, statut: 'actif', classe_id: 1 }))
const pointages = (n, jour) => paginated(Array.from({ length: n }, (_, i) => ({
  id_presence: i + 1, id_eleve: i + 1, statut_presence: 'present', date_heure: `${jour}T07:00:00+00:00`, classe_snapshot: '6ème A',
})))

/** Serveur dont les réponses de pointage partent seulement quand le test appelle `repondre(date, n)`. */
function serveurLent() {
  const attente = {}
  const requests = fakeServer({
    'GET /classes': () => ({ status: 200, data: { success: true, data: CLASSES } }),
    'GET /students': (_b, c) => paginated(ELEVES, c.params),
    'GET /attendances': (_b, c) => new Promise((r) => { attente[c.params.date] = r }),
  })
  const repondre = async (date, n) => {
    await waitFor(() => expect(attente[date]).toBeDefined())
    attente[date](typeof n === 'number' ? pointages(n, date) : n)
  }
  return { requests, repondre }
}
const compteur = () => screen.queryByText(/\d+ élèves pointé/)?.textContent.replace(/\s+/g, ' ')
const choisir = (date) => fireEvent.change(screen.getByLabelText('Date'), { target: { value: date } })
const afficher = () => render(<MemoryRouter><ClassesPointageChart classes={CLASSES} eleves={ELEVES} /></MemoryRouter>)

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 9, 30) }) })
afterEach(() => { vi.useRealTimers() })

test('tableau de bord : les pointages du jour ne sont chargés qu’une fois', async () => {
  const { requests, repondre } = serveurLent()
  render(<MemoryRouter><DashboardAnalytics /></MemoryRouter>)
  await repondre('2026-12-23', 2)
  await screen.findByText('Pointage par classe')
  expect(compteur()).toMatch(/^2 \/ 3 élèves/)
  expect(requests.filter((r) => r.route === 'GET /attendances')).toHaveLength(1)
})

test('pendant le chargement, aucun chiffre provisoire n’est affiché', async () => {
  const { repondre } = serveurLent()
  afficher()
  expect(compteur()).toBeUndefined()
  expect(screen.getByText(/chargement du pointage/i)).toBeInTheDocument()

  await repondre('2026-12-23', 2)
  await waitFor(() => expect(compteur()).toMatch(/^2 \/ 3 élèves/))

  choisir('2026-12-22')
  expect(compteur()).toBeUndefined()
  await repondre('2026-12-22', 1)
  await waitFor(() => expect(compteur()).toMatch(/^1 \/ 3 élèves/))
})

test('changement rapide de date : seule la dernière date choisie est affichée', async () => {
  const { repondre } = serveurLent()
  afficher()
  await repondre('2026-12-23', 0)
  choisir('2026-12-21')
  choisir('2026-12-22')
  await repondre('2026-12-22', 1)
  await repondre('2026-12-21', 3)
  await new Promise((r) => setTimeout(r, 30))
  expect(compteur()).toMatch(/^1 \/ 3 élèves/)
})

test('en cas de panne, on affiche l’erreur sans « 0 pointé », et une autre date recharge', async () => {
  const { repondre } = serveurLent()
  afficher()
  await repondre('2026-12-23', { status: 500, data: {} })
  expect(await screen.findByText(/le serveur a rencontré une erreur/i)).toBeInTheDocument()
  expect(compteur()).toBeUndefined()

  choisir('2026-12-22')
  await repondre('2026-12-22', 3)
  await waitFor(() => expect(compteur()).toMatch(/^3 \/ 3 élèves/))
})

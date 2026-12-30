import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'

import { fakeServer } from '../test/fakeServer'
import PointagePage from './PointagePage'

const eleve = (id_eleve, prenom, nom_classe = '6ème A') => ({
  id_eleve, nom: 'Test', postnom: 'Eleve', prenom, classe_id: nom_classe === '6ème A' ? 1 : 2, classe: { nom_classe },
})
const pointage = (id_eleve, statut_presence, date_heure = '2026-12-23T07:00:00+00:00') => ({
  id_presence: id_eleve * 10, id_eleve, statut_presence, date_heure, classe_snapshot: '6ème A',
})
const ok = (data) => ({ status: 200, data: { success: true, data } })
const cree = (statut_presence) => ({ status: 201, data: { success: true, data: { statut_presence } } })
const dejaPointe = { status: 409, data: { success: false, message: 'Cet élève a déjà été pointé aujourd’hui.' } }

/** Serveur avec deux élèves ; `jour` donne les pointages déjà enregistrés. */
function serveur({ jour = () => [], post, eleves = [eleve(1, 'Awa'), eleve(2, 'Ben')] } = {}) {
  return fakeServer({
    'GET /classes': () => ok([{ id_classe: 1, nom_classe: '6ème A' }, { id_classe: 2, nom_classe: '5ème A' }]),
    'GET /students': () => ok(eleves),
    'GET /attendances': (_b, config) => ok(jour(config.params)),
    'POST /attendances': post,
  })
}

const afficher = () => render(
  <MemoryRouter initialEntries={['/presences/pointage?classe=1']}><PointagePage /></MemoryRouter>,
)
const ligne = async (prenom) => within((await screen.findByText(prenom)).closest('li'))
const bouton = (l, name) => l.getByRole('button', { name })
const compteur = () => screen.getByText(/\/ \d+ pointé/).textContent.replace(/\s+/g, ' ')

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 9, 30) }) })
afterEach(() => { vi.useRealTimers() })

test('à l’ouverture, les élèves déjà pointés ce jour sont signalés avec leur vrai statut', async () => {
  const requests = serveur({ jour: () => [pointage(1, 'retard')] })
  afficher()

  const awa = await ligne('Awa')
  expect(awa.getByText('Déjà pointé')).toBeInTheDocument()
  expect(bouton(awa, 'Retard')).toHaveAttribute('aria-pressed', 'true')
  expect(bouton(awa, 'Présent')).toBeDisabled()
  expect(bouton(await ligne('Ben'), 'Présent')).toBeEnabled()
  expect(compteur()).toBe('1 / 2 pointé')
  expect(requests.find((r) => r.route === 'GET /attendances').params).toMatchObject({ date: '2026-12-23', class_id: '1' })
})

test('après l’heure limite, l’écran affiche le « Retard » enregistré par le serveur, pas le « Présent » cliqué', async () => {
  const user = userEvent.setup()
  const requests = serveur({ post: () => cree('retard') })
  afficher()

  const awa = await ligne('Awa')
  await user.click(bouton(awa, 'Présent'))

  expect(await awa.findByText('Enregistré en retard')).toBeInTheDocument()
  expect(bouton(awa, 'Retard')).toHaveAttribute('aria-pressed', 'true')
  expect(bouton(awa, 'Présent')).toHaveAttribute('aria-pressed', 'false')
  expect(requests.filter((r) => r.route === 'POST /attendances').map((r) => r.body)).toEqual([
    expect.objectContaining({ id_eleve: 1, statut: 'present', date: '2026-12-23' }),
  ])
})

test('un pointage enregistré ne peut plus être cliqué', async () => {
  const user = userEvent.setup()
  serveur({ post: () => cree('present') })
  afficher()

  const awa = await ligne('Awa')
  await user.click(bouton(awa, 'Présent'))
  await awa.findByText('Enregistré')
  expect(bouton(awa, 'Absent')).toBeDisabled()
  expect(compteur()).toBe('1 / 2 pointé')
})

test('élève pointé entre-temps par le lecteur : affiche le statut enregistré, pas celui cliqué', async () => {
  const user = userEvent.setup()
  let scanne = false
  serveur({
    jour: () => (scanne ? [pointage(1, 'present')] : []),
    post: () => { scanne = true; return dejaPointe },
  })
  afficher()

  const awa = await ligne('Awa')
  await user.click(bouton(awa, 'Absent'))

  expect(await awa.findByText('Déjà pointé')).toBeInTheDocument()
  expect(bouton(awa, 'Présent')).toHaveAttribute('aria-pressed', 'true')
  expect(bouton(awa, 'Absent')).toHaveAttribute('aria-pressed', 'false')
})

test('date passée : consultation seule, aucun pointage n’est envoyé', async () => {
  const user = userEvent.setup()
  const requests = serveur({
    jour: ({ date }) => (date === '2026-12-21' ? [pointage(2, 'absent', '2026-12-21T07:00:00+00:00')] : []),
  })
  afficher()
  await ligne('Awa')

  fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-21' } })

  expect(await screen.findByText(/consultation seule/i)).toBeInTheDocument()
  await waitFor(async () => expect(bouton(await ligne('Ben'), 'Absent')).toHaveAttribute('aria-pressed', 'true'))
  const awa = await ligne('Awa')
  expect(awa.getByText('Non pointé')).toBeInTheDocument()
  await user.click(bouton(awa, 'Présent'))
  expect(requests.filter((r) => r.route === 'POST /attendances')).toEqual([])
})

test('page restée ouverte après minuit : rien n’est enregistré sur le mauvais jour', async () => {
  const user = userEvent.setup()
  const requests = serveur({ post: () => cree('present') })
  afficher()
  const awa = await ligne('Awa')

  vi.setSystemTime(new Date(2026, 11, 24, 7, 0))
  await user.click(bouton(awa, 'Présent'))

  expect(await screen.findByText(/consultation seule/i)).toBeInTheDocument()
  expect(requests.filter((r) => r.route === 'POST /attendances')).toEqual([])
})

test('juste après minuit, la date proposée est celle du jour local', async () => {
  vi.setSystemTime(new Date(2026, 11, 23, 0, 30))
  serveur()
  afficher()
  await ligne('Awa')
  expect(screen.getByLabelText('Date')).toHaveValue('2026-12-23')
})

test('changement de classe pendant un enregistrement : l’ancienne réponse ne fausse pas la nouvelle classe', async () => {
  const user = userEvent.setup()
  let repondre
  serveur({
    eleves: [eleve(1, 'Awa'), eleve(3, 'Chris', '5ème A')],
    post: () => new Promise((r) => { repondre = () => r(cree('present')) }),
  })
  afficher()
  await user.click(bouton(await ligne('Awa'), 'Présent'))
  await user.selectOptions(screen.getByLabelText('Classe'), '5ème A')
  await ligne('Chris')
  repondre()
  await new Promise((r) => setTimeout(r, 20))
  expect(compteur()).toBe('0 / 1 pointé')
})

test('serveur injoignable : message clair, et on peut réessayer', async () => {
  const user = userEvent.setup()
  let essais = 0
  serveur({ post: () => (++essais === 1 ? null : cree('absent')) })
  afficher()

  const awa = await ligne('Awa')
  await user.click(bouton(awa, 'Absent'))
  expect(await awa.findByText(/serveur injoignable/i)).toBeInTheDocument()

  await user.click(bouton(awa, 'Absent'))
  expect(await awa.findByText('Enregistré')).toBeInTheDocument()
})

test('si les pointages du jour ne chargent pas, on affiche une erreur au lieu de « 0 pointé »', async () => {
  fakeServer({
    'GET /classes': () => ok([]),
    'GET /students': () => ok([eleve(1, 'Awa')]),
    'GET /attendances': () => ({ status: 500, data: { message: 'SQLSTATE[HY000]' } }),
  })
  afficher()
  expect(await screen.findByRole('button', { name: 'Réessayer' })).toBeInTheDocument()
  expect(screen.queryByText(/SQLSTATE/)).not.toBeInTheDocument()
  expect(screen.queryByText('Awa')).not.toBeInTheDocument()
})

test('si les classes ne chargent pas, on affiche l’erreur au lieu d’un menu vide, et on peut réessayer', async () => {
  const user = userEvent.setup()
  let essais = 0
  fakeServer({ 'GET /classes': () => (++essais === 1 ? null : ok([{ id_classe: 1, nom_classe: '6ème A' }])) })
  render(<MemoryRouter initialEntries={['/presences/pointage']}><PointagePage /></MemoryRouter>)

  expect(await screen.findByText(/serveur injoignable/i)).toBeInTheDocument()
  expect(screen.queryByText('Sélectionnez une classe')).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Réessayer' }))
  expect(await screen.findByRole('option', { name: /6ème A/ })).toBeInTheDocument()
  expect(screen.queryByText(/serveur injoignable/i)).not.toBeInTheDocument()
  expect(screen.getByText('Sélectionnez une classe')).toBeInTheDocument()
})

test('panne à l’ouverture depuis une classe : une seule erreur, et « Réessayer » recharge tout', async () => {
  const user = userEvent.setup()
  let panne = true
  const siMarche = (reponse) => () => (panne ? null : reponse)
  fakeServer({
    'GET /classes': siMarche(ok([{ id_classe: 1, nom_classe: '6ème A' }])),
    'GET /students': siMarche(ok([eleve(1, 'Awa')])),
    'GET /attendances': siMarche(ok([])),
  })
  afficher()
  expect(await screen.findAllByText(/serveur injoignable/i)).toHaveLength(1)
  panne = false
  await user.click(screen.getByRole('button', { name: 'Réessayer' }))
  expect(await ligne('Awa')).toBeDefined()
  expect(screen.getByLabelText('Classe')).toHaveDisplayValue(/6ème A/)
})

test('les élèves sont dans l’ordre alphabétique, accents compris', async () => {
  serveur({ eleves: [eleve(4, 'Zoé'), eleve(3, 'Émile'), eleve(2, 'Fatou'), eleve(1, 'awa')] })
  afficher()
  await ligne('Zoé')
  expect(screen.getAllByRole('listitem').map((l) => l.querySelectorAll('p')[1].textContent)).toEqual(['awa', 'Émile', 'Fatou', 'Zoé'])
})

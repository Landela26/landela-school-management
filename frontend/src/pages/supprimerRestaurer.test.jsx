import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, expect, test, vi } from 'vitest'

import { fakeServer, paginated } from '../test/fakeServer'
import EleveClasses from './EleveClasses'
import EleveDetail from './EleveDetail'
import ElevesSupprimes from './ElevesSupprimes'

const CLASSE = { id_classe: 1, nom_classe: '6ème A', niveau: '6ème', annee_scolaire: '2026-2027' }
const eleve = (champs = {}) => ({
  id_eleve: 5, nom: 'Tshimanga', postnom: 'Kalala', prenom: 'Léa', sexe: 'F', adresse: 'Avenue du Test',
  date_naissance: '2014-03-02', classe_id: 1, classe: CLASSE, deleted_at: new Date().toISOString(), ...champs,
})
const ok = (data) => ({ status: 200, data: { success: true, message: 'OK', data } })
const refus = (status, message) => ({ status, data: { success: false, message } })

function serveur(supprimes, routes = {}) {
  return fakeServer({
    'GET /classes': () => paginated([CLASSE]),
    'GET /settings': () => ok({ late_after: '08:00', student_deletion_delay_days: 30 }),
    'GET /students': (_b, c) => paginated([], c.params),
    'GET /attendances': (_b, c) => paginated([], c.params),
    'GET /students/deleted': (_b, c) => paginated(supprimes, c.params),
    ...routes,
  })
}
const afficher = (chemin) => render(
  <MemoryRouter initialEntries={[chemin]}>
    <Routes>
      <Route path="/eleves" element={<EleveClasses />} />
      <Route path="/eleves/supprimes" element={<ElevesSupprimes />} />
      <Route path="/eleves/eleve/:id" element={<EleveDetail />} />
      <Route path="/eleves/:id/modifier" element={<p>Formulaire de l’élève</p>} />
    </Routes>
  </MemoryRouter>,
)
const reintegrer = async (user) => user.click(await screen.findByRole('button', { name: 'Réintégrer' }))

afterEach(() => vi.useRealTimers())

test.each([
  ['déjà sans classe dans la liste', { classe_id: null, classe: null }],
  ['classe supprimée pendant que la page est ouverte', {}],
])('restaurer un élève : %s, on le dit et on propose d’en choisir une', async (_cas, champs) => {
  const user = userEvent.setup()
  serveur([eleve(champs)], {
    'POST /students/5/restore': () => ok(eleve({ classe_id: null, classe: null, deleted_at: null })),
  })
  afficher('/eleves/supprimes')
  await reintegrer(user)
  expect(await screen.findByRole('status')).toHaveTextContent('Tshimanga Kalala Léa a été réintégrée. Cette élève n’a plus de classe')
  await user.click(screen.getByRole('button', { name: 'Choisir une classe' }))
  expect(screen.getByText('Formulaire de l’élève')).toBeInTheDocument()
})

test('la liste des supprimés signale un élève sans classe', async () => {
  serveur([eleve({ classe_id: null, classe: null })])
  afficher('/eleves/supprimes')
  expect(await screen.findByText(/Sans classe · Supprimée le/)).toBeInTheDocument()
})

test.each([['F', 'réintégrée'], ['M', 'réintégré']])('restaurer un élève (%s) : « %s » et sa classe', async (sexe, mot) => {
  const user = userEvent.setup()
  serveur([eleve({ sexe })], { 'POST /students/5/restore': () => ok(eleve({ sexe, deleted_at: null })) })
  afficher('/eleves/supprimes')
  await reintegrer(user)
  expect(await screen.findByRole('status')).toHaveTextContent(`Tshimanga Kalala Léa a été ${mot} dans la classe 6ème A.`)
  expect(screen.getByRole('button', { name: 'Voir la fiche' })).toBeInTheDocument()
})

test.each([['F', 'retirée', 'la réintégrer'], ['M', 'retiré', 'le réintégrer']])(
  'supprimer un élève sans classe (%s) : la suppression est confirmée sur la page des classes', async (sexe, mot, pronom) => {
    const user = userEvent.setup()
    serveur([], {
      'GET /students/5': () => ok(eleve({ sexe, classe_id: null, classe: null, deleted_at: null })),
      'DELETE /students/5': () => ok(eleve({ sexe })),
    })
    afficher('/eleves/eleve/5')
    await user.click(await screen.findByRole('button', { name: 'Supprimer' }))
    const dialogue = await screen.findByRole('dialog')
    expect(dialogue).toHaveTextContent(`sera ${mot} de la liste`)
    expect(dialogue).toHaveTextContent(`Vous pourrez ${pronom}`)
    await user.click(within(dialogue).getByRole('button', { name: 'Supprimer' }))
    expect(await screen.findByRole('status')).toHaveTextContent(`Tshimanga Kalala Léa a été ${mot} de la liste des élèves.`)
    await user.click(screen.getByRole('button', { name: 'Voir les élèves supprimés' }))
    expect(await screen.findByRole('heading', { name: 'Élèves supprimés' })).toBeInTheDocument()
  },
)

test.each([
  [409, 'Cet élève est déjà actif.'],
  [410, 'La période de réintégration de cet élève est expirée.'],
  [404, 'Élève non trouvé.'],
])('refus %i : l’élève quitte la liste et le message reste', async (status, message) => {
  const user = userEvent.setup()
  const supprimes = [eleve()]
  serveur(supprimes, { 'POST /students/5/restore': () => { supprimes.length = 0; return refus(status, message) } })
  afficher('/eleves/supprimes')
  await reintegrer(user)
  expect(await screen.findByText('Aucun élève supprimé')).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent(message)
})

test('refus à cause d’un homonyme : l’élève est toujours supprimé, il reste dans la liste', async () => {
  const user = userEvent.setup()
  const message = 'Un élève avec le même nom et la même date de naissance a été ajouté depuis.'
  const requests = serveur([eleve()], { 'POST /students/5/restore': () => refus(409, message) })
  afficher('/eleves/supprimes')
  await reintegrer(user)
  expect(await screen.findByRole('alert')).toHaveTextContent(message)
  await waitFor(() => expect(requests.filter((r) => r.route === 'GET /students/deleted')).toHaveLength(2))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Réintégrer' })).toBeEnabled())
})

test('panne pendant la mise à jour de la liste : elle reste affichée', async () => {
  const user = userEvent.setup()
  let lectures = 0
  serveur([], {
    'GET /students/deleted': (_b, c) => (++lectures === 1 ? paginated([eleve()], c.params) : null),
    'POST /students/5/restore': () => refus(409, 'Cet élève est déjà actif.'),
  })
  afficher('/eleves/supprimes')
  await reintegrer(user)
  await waitFor(() => expect(lectures).toBe(2))
  await waitFor(() => expect(screen.getByRole('button', { name: 'Réintégrer' })).toBeEnabled())
  expect(screen.getByRole('alert')).toHaveTextContent('Cet élève est déjà actif.')
})

test.each([
  ['2026-12-28T09:00:00Z', '(dans 2 jours)'],
  ['2026-12-29T09:00:00Z', '(dans 1 jour)'],
  ['2026-12-30T09:00:00Z', '(aujourd’hui)'],
  ['2026-12-30T15:00:00Z', 'suppression définitive imminente'],
])('échéance le 30/12 à 14 h, vue le %s : %s', async (maintenant, texte) => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(maintenant) })
  serveur([eleve({ deleted_at: '2026-11-30T14:00:00Z' })])
  afficher('/eleves/supprimes')
  await waitFor(() => expect(screen.getByRole('listitem')).toHaveTextContent(texte))
})

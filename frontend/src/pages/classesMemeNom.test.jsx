import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { expect, test, vi } from 'vitest'

import ClassesPointageChart from '../components/charts/ClassesPointageChart'
import StudentForm from '../components/forms/StudentForm'
import { fakeServer, paginated } from '../test/fakeServer'
import ClassesList from './ClassesList'
import PointagePage from './PointagePage'
import PresencesList from './PresencesList'

// jsdom ne sait pas dessiner le graphique : on garde seulement ses réglages.
const graphique = vi.hoisted(() => ({ options: null }))
vi.mock('react-apexcharts', () => ({ default: ({ options }) => { graphique.options = options; return null } }))

// Le même nom est permis d'une année scolaire à l'autre.
const classe = (id_classe, nom_classe, annee_scolaire) => ({
  id_classe, code_classe: `C${id_classe}`, nom_classe, niveau: '6ème', annee_scolaire, id_enseignant: 1, statut: 'active',
})
const ANCIENNE = classe(1, '6ème A', '2025-2026')
const NOUVELLE = classe(2, '6ème A', '2026-2027')
const AUTRE = classe(3, '5ème A', '2026-2027')
const CLASSES = [ANCIENNE, NOUVELLE, AUTRE]
const eleve = (id_eleve, prenom, c) => ({
  id_eleve, nom: 'Test', postnom: 'Eleve', prenom, statut: 'actif', classe_id: c.id_classe, classe: c,
})
const ELEVES = [eleve(1, 'Awa', ANCIENNE), eleve(2, 'Ben', ANCIENNE), eleve(3, 'Cleo', NOUVELLE)]
const pointage = (e, statut_presence) => ({
  id_presence: e.id_eleve, id_eleve: e.id_eleve, statut_presence, date_heure: new Date().toISOString(),
  nom_eleve_snapshot: `Test Eleve ${e.prenom}`, classe_id: e.classe_id, classe_snapshot: e.classe.nom_classe, source_pointage: 'nfc',
})

/** Comme le vrai back : filtre les élèves par `classe_id`, les pointages par `class_id` ou par nom. */
function serveur(presences = []) {
  return fakeServer({
    'GET /classes': () => paginated(CLASSES),
    'GET /personnels': () => paginated([]),
    'GET /students': (_b, { params }) => paginated(
      ELEVES.filter((e) => !params.classe_id || String(e.classe_id) === String(params.classe_id)), params,
    ),
    'GET /attendances': (_b, { params }) => paginated(presences.filter((p) => (
      (!params.class_id || String(p.classe_id) === String(params.class_id)) && (!params.classe || p.classe_snapshot === params.classe)
    )), params),
  })
}
function Adresse() {
  const { pathname, search } = useLocation()
  return <output data-testid="adresse">{pathname + search}</output>
}
const afficher = (depart, element) => render(
  <MemoryRouter initialEntries={[depart]}>
    <Adresse />
    <Routes>
      <Route path="/classes" element={<ClassesList />} />
      <Route path="/presences/pointage" element={<PointagePage />} />
      <Route path="*" element={element ?? null} />
    </Routes>
  </MemoryRouter>,
)
const cellules = (nom) => within(screen.getByRole('cell', { name: nom }).closest('tr')).getAllByRole('cell').map((c) => c.textContent)

test('« Pointer » ouvre la bonne classe : seulement ses élèves et ses pointages', async () => {
  const user = userEvent.setup()
  const requests = serveur([pointage(ELEVES[0], 'retard')])
  afficher('/classes')
  const ligne = (await screen.findByRole('cell', { name: 'C2' })).closest('tr')
  await user.click(within(ligne).getByRole('button', { name: 'Pointer' }))

  expect(await screen.findByText('Cleo')).toBeInTheDocument()
  expect(screen.queryByText('Awa')).not.toBeInTheDocument()
  expect(screen.getByLabelText('Classe')).toHaveDisplayValue('6ème A (2026-2027)')
  expect(requests.filter((r) => r.route === 'GET /attendances').at(-1).params).toMatchObject({ class_id: '2' })
})

test('pointage : changer pour l’autre classe du même nom change la liste', async () => {
  const user = userEvent.setup()
  serveur()
  afficher('/presences/pointage?classe=2')
  await screen.findByText('Cleo')
  await user.selectOptions(screen.getByLabelText('Classe'), '6ème A (2025-2026)')
  expect(await screen.findByText('Awa')).toBeInTheDocument()
  expect(screen.getByText('Ben')).toBeInTheDocument()
  expect(screen.queryByText('Cleo')).not.toBeInTheDocument()
})

test('graphique : un pointage compte dans une seule des deux classes', async () => {
  const user = userEvent.setup()
  serveur([pointage(ELEVES[0], 'retard')])
  afficher('/x', <ClassesPointageChart classes={CLASSES} />)
  await user.click(screen.getByRole('button', { name: 'Données' }))
  await screen.findByRole('table')
  // Classe, présents, retards, absents, non pointés, effectif, pointés
  expect(cellules('6ème A (2025-2026)')).toEqual(['6ème A (2025-2026)', '0', '1', '0', '1', '2', '50%'])
  expect(cellules('6ème A (2026-2027)')).toEqual(['6ème A (2026-2027)', '0', '0', '0', '1', '1', '0%'])
  expect(cellules('5ème A')[0]).toBe('5ème A')
})

test('graphique : un élève supprimé définitivement compte encore si le nom de sa classe est unique', async () => {
  const user = userEvent.setup()
  const purge = { ...pointage(ELEVES[0], 'present'), id_eleve: null, classe_id: null }
  serveur([{ ...purge, classe_snapshot: '5ème A' }, { ...purge, id_presence: 9, nom_eleve_snapshot: 'Autre' }])
  afficher('/x', <ClassesPointageChart classes={CLASSES} />)
  await user.click(screen.getByRole('button', { name: 'Données' }))
  await screen.findByRole('table')
  expect(cellules('5ème A')[1]).toBe('1')
  expect(cellules('6ème A (2025-2026)')[1]).toBe('0')
  expect(cellules('6ème A (2026-2027)')[1]).toBe('0')
})

test('graphique : un clic ouvre le pointage de la classe choisie', async () => {
  serveur()
  afficher('/x', <ClassesPointageChart classes={CLASSES} />)
  await waitFor(() => expect(graphique.options?.xaxis.categories).toHaveLength(3))
  act(() => graphique.options.chart.events.click(null, null, { dataPointIndex: 1 }))
  expect(screen.getByTestId('adresse')).toHaveTextContent('/presences/pointage?classe=2')
})

test('historique : deux classes du même nom sont filtrées par leur numéro, les autres par leur nom', async () => {
  const user = userEvent.setup()
  const requests = serveur([pointage(ELEVES[0], 'retard'), pointage(ELEVES[2], 'present')])
  afficher('/x', <PresencesList />)
  await screen.findByText('Test Eleve Awa')
  await user.selectOptions(screen.getByLabelText('Classe'), '6ème A (2026-2027)')
  await waitFor(() => expect(screen.queryByText('Test Eleve Awa')).not.toBeInTheDocument())
  expect(await screen.findByText('Test Eleve Cleo')).toBeInTheDocument()

  // Par nom, le back garde aussi les pointages des élèves supprimés définitivement.
  await user.selectOptions(screen.getByLabelText('Classe'), '5ème A (2026-2027)')
  await waitFor(() => expect(requests.at(-1).params).toMatchObject({ classe: '5ème A' }))
  expect(requests.at(-1).params).not.toHaveProperty('class_id')
})

test('formulaire élève : l’année distingue les deux classes', () => {
  render(<StudentForm form={{}} fieldErrors={{}} classes={CLASSES} onChange={() => {}} onSubmit={() => {}} />)
  expect(screen.getByRole('option', { name: /6ème A.*2025-2026/ })).toHaveValue('1')
  expect(screen.getByRole('option', { name: /6ème A.*2026-2027/ })).toHaveValue('2')
})

import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, test } from 'vitest'

import { fakeServer } from '../test/fakeServer'
import ClasseEleves from './ClasseEleves'
import EleveDetail from './EleveDetail'

const attribution = (uid, statut) => ({ statut, carte: { uid } })
const eleve = (id_eleve, prenom, attributions_cartes) => ({
  id_eleve, nom: 'Test', postnom: 'Eleve', prenom, sexe: 'F', date_naissance: '2013-08-03', classe_id: 1, attributions_cartes,
})
const ok = (data) => () => ({ status: 200, data: { success: true, data } })
const classes = ok([{ id_classe: 1, nom_classe: '6ème A', niveau: '6ème', annee_scolaire: '2025-2026' }])

test('liste de la classe : indique qui a une carte active et qui n’en a pas', async () => {
  fakeServer({
    'GET /classes': classes,
    'GET /students': ok([
      eleve(1, 'Avec', [attribution('04AABBCCDDEE01', 'actif')]),
      eleve(2, 'Sans', []),
      eleve(3, 'Perdue', [attribution('04112233445501', 'inactif')]),
    ]),
  })
  render(
    <MemoryRouter initialEntries={['/eleves/classe/1']}>
      <Routes><Route path="/eleves/classe/:classeId" element={<ClasseEleves />} /></Routes>
    </MemoryRouter>,
  )
  const ligne = async (prenom) => (await screen.findByText(new RegExp(`Eleve ${prenom}`))).closest('li')
  expect(within(await ligne('Avec')).getByText('Carte')).toBeInTheDocument()
  expect(within(await ligne('Sans')).getByText('Sans carte')).toBeInTheDocument()
  expect(within(await ligne('Perdue')).getByText('Sans carte')).toBeInTheDocument()
})

test('fiche élève : l’attribution met la fiche à jour sans la recharger', async () => {
  const user = userEvent.setup()
  const requests = fakeServer({
    'GET /students/2': ok(eleve(2, 'Sans', [])),
    'GET /classes': classes,
    'GET /attendances': ok([]),
    'GET /settings': ok({}),
    'POST /nfc/assign': () => ({ status: 201, data: { success: true, data: { replaced: false } } }),
  })
  render(
    <MemoryRouter initialEntries={['/eleves/eleve/2']}>
      <Routes><Route path="/eleves/eleve/:id" element={<EleveDetail />} /></Routes>
    </MemoryRouter>,
  )
  await user.click(await screen.findByRole('button', { name: 'Attribuer une carte' }))
  await waitFor(() => expect(screen.getByLabelText(/identifiant de la carte/i)).toHaveFocus())
  await user.keyboard('04AABBCCDDEE01{Enter}')

  expect(await screen.findByText('Carte attribuée')).toBeInTheDocument()
  expect(screen.getByText('04AABBCCDDEE01')).toBeInTheDocument()
  expect(screen.getByRole('button', { name: 'Remplacer la carte' })).toBeInTheDocument()
  expect(requests.filter((r) => r.route === 'GET /students/2')).toHaveLength(1)
})

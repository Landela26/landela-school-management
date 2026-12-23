import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, test } from 'vitest'

import { fakeServer, paginated } from '../test/fakeServer'
import CreateStudent from './CreateStudent'
import EditStudent from './EditStudent'
import EleveDetail from './EleveDetail'

const ok = (data) => ({ status: 200, data: { success: true, data } })
const classe = { id_classe: 1, nom_classe: '6ème A', niveau: '6ème' }
const LEA = {
  id_eleve: 5, nom: 'Tshimanga', postnom: 'Kalala', prenom: 'Léa', sexe: 'F', adresse: 'Avenue du Test',
  // Minuit à l'heure locale : la veille en UTC si le serveur est réglé sur l'heure de l'école.
  date_naissance: new Date(2014, 2, 2).toISOString(), classe_id: 1, classe, attributions_cartes: [],
}

function serveur(routes = {}) {
  return fakeServer({
    'GET /classes': () => ok([classe]),
    'GET /settings': () => ok({}),
    'GET /attendances': () => paginated([]),
    'GET /students': (_b, c) => paginated(c.params.dateNaissance === '2014-03-02' ? [LEA] : [], c.params),
    'GET /students/5': () => ok(LEA),
    ...routes,
  })
}
const ouvrir = (chemin, path, element) => render(
  <MemoryRouter initialEntries={[chemin]}><Routes><Route path={path} element={element} /></Routes></MemoryRouter>,
)
const creation = () => ouvrir('/eleves/nouveau?classe_id=1', '/eleves/nouveau', <CreateStudent />)
const enregistrer = (user) => user.click(screen.getByRole('button', { name: /enregistrer/i }))
const posts = (requests) => requests.filter((r) => r.route.startsWith('POST'))

async function remplir(user, valeurs = {}) {
  await screen.findByRole('option', { name: /6ème A/ })
  const v = { Nom: 'Mukendi', Postnom: 'Ilunga', Prénom: 'Grace', Adresse: 'Avenue du Test', naissance: '2013-05-04', ...valeurs }
  for (const champ of ['Nom', 'Postnom', 'Prénom', 'Adresse']) await user.type(screen.getByLabelText(new RegExp(`^${champ}`)), v[champ])
  await user.selectOptions(screen.getByLabelText(/^Sexe/), 'F')
  fireEvent.change(screen.getByLabelText(/^Date de naissance/), { target: { value: v.naissance } })
}

test('création : un élève identique (nom, postnom, prénom, naissance) est refusé', async () => {
  const user = userEvent.setup()
  const requests = serveur()
  creation()
  await remplir(user, { Nom: 'TSHIMANGA', Postnom: ' kalala', Prénom: 'Lea', naissance: '2014-03-02' })
  await enregistrer(user)
  expect(await screen.findByText(/existe déjà.*6ème A/i)).toBeInTheDocument()
  expect(posts(requests)).toEqual([])
})

test('création : même date de naissance mais autre prénom, l’élève est créé', async () => {
  const user = userEvent.setup()
  const requests = serveur({ 'POST /students': () => ({ status: 201, data: { success: true, message: 'Élève créé avec succès.' } }) })
  creation()
  await remplir(user, { Nom: 'Tshimanga', Postnom: 'Kalala', Prénom: 'Noé', naissance: '2014-03-02' })
  await enregistrer(user)
  expect(await screen.findByText('Élève créé avec succès.')).toBeInTheDocument()
  expect(posts(requests)[0].body).toMatchObject({ prenom: 'Noé', dateNaissance: '2014-03-02', classe_id: '1' })
})

test('création : un fichier qui n’est pas une image est refusé avant l’envoi', async () => {
  const requests = serveur()
  const user = userEvent.setup({ applyAccept: false })
  creation()
  await remplir(user)
  await user.upload(document.getElementById('photo'), new File(['x'], 'document.pdf', { type: 'application/pdf' }))
  await enregistrer(user)
  expect(await screen.findByText(/JPG, PNG ou WEBP\.$/)).toBeInTheDocument()
  expect(posts(requests)).toEqual([])
})

test('création : si les classes ne chargent pas, on le dit', async () => {
  serveur({ 'GET /classes': () => null })
  creation()
  expect(await screen.findByText(/serveur injoignable/i)).toBeInTheDocument()
})

test('modification : la date de naissance n’est pas décalée d’un jour', async () => {
  const user = userEvent.setup()
  const requests = serveur({ 'POST /students/5': () => ok(LEA) })
  ouvrir('/eleves/5/modifier', '/eleves/:id/modifier', <EditStudent />)
  await waitFor(() => expect(screen.getByLabelText(/^Date de naissance/)).toHaveValue('2014-03-02'))
  await enregistrer(user)
  await waitFor(() => expect(posts(requests)).toHaveLength(1))
  expect(posts(requests)[0].body).toMatchObject({ _method: 'PUT', dateNaissance: '2014-03-02' })
})

test('fiche : la photo est demandée au serveur, et les initiales la remplacent si elle ne charge pas', async () => {
  serveur({ 'GET /students/5': () => ok({ ...LEA, photo: 'eleves/abc.png' }) })
  const { container } = ouvrir('/eleves/eleve/5', '/eleves/eleve/:id', <EleveDetail />)
  await screen.findByText(/Tshimanga Kalala/)
  const img = container.querySelector('img')
  expect(img.src).toBe('http://localhost:8000/storage/eleves/abc.png')
  fireEvent.error(img)
  expect(container.querySelector('img')).toBeNull()
  expect(screen.getByText('TL')).toBeInTheDocument()
})

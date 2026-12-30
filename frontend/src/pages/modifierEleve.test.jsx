import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom'
import { expect, test } from 'vitest'

import { fakeServer, paginated } from '../test/fakeServer'
import EditStudent from './EditStudent'

const ok = (data) => ({ status: 200, data: { success: true, message: 'Élève modifié avec succès.', data } })
const CLASSE = { id_classe: 1, nom_classe: '6ème A', niveau: '6ème' }
const LEA = {
  id_eleve: 5, nom: 'Tshimanga', postnom: 'Kalala', prenom: 'Léa', sexe: 'F', adresse: 'Avenue du Test',
  date_naissance: '2014-03-02', classe_id: 1, classe: CLASSE, photo: 'eleves/ancienne.png',
}

function serveur(routes = {}) {
  return fakeServer({
    'GET /classes': () => paginated([CLASSE]),
    'GET /students/5': () => ok(LEA),
    'POST /students/5': () => ok({ ...LEA, photo: 'eleves/nouvelle.png' }),
    ...routes,
  })
}
const afficher = (...chemins) => render(
  <MemoryRouter initialEntries={chemins}>
    <Routes>
      <Route path="/eleves" element={<p>Page des classes</p>} />
      <Route path="/avant" element={<><p>Page d’avant</p><Link to="/eleves/5/modifier">Modifier</Link></>} />
      <Route path="/eleves/eleve/:id" element={<p>Fiche de l’élève</p>} />
      <Route path="/eleves/:id/modifier" element={<EditStudent />} />
    </Routes>
  </MemoryRouter>,
)
const pret = () => waitFor(() => expect(screen.getByLabelText(/^Nom/)).toHaveValue('Tshimanga'))
const enregistrer = (user) => user.click(screen.getByRole('button', { name: /enregistrer/i }))
const envois = (requests) => requests.filter((r) => r.route === 'POST /students/5')
const photoActuelle = () => screen.queryByAltText('Photo actuelle')

test('panne au chargement : pas de formulaire vide à enregistrer, et on peut réessayer', async () => {
  const user = userEvent.setup()
  let essais = 0
  serveur({ 'GET /students/5': () => (++essais === 1 ? null : ok(LEA)) })
  afficher('/eleves/5/modifier')
  expect(await screen.findByText(/serveur injoignable/i)).toBeInTheDocument()
  expect(screen.queryByLabelText(/^Nom/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /enregistrer/i })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Réessayer' }))
  await pret()
})

test('élève inconnu : ni formulaire ni « Réessayer », mais un retour aux classes', async () => {
  const user = userEvent.setup()
  serveur({ 'GET /students/5': () => ({ status: 404, data: { success: false, message: 'Élève non trouvé.' } }) })
  afficher('/eleves/5/modifier')
  expect(await screen.findByText('Élève non trouvé.')).toBeInTheDocument()
  expect(screen.queryByLabelText(/^Nom/)).not.toBeInTheDocument()
  expect(screen.queryByRole('button', { name: 'Réessayer' })).not.toBeInTheDocument()
  await user.click(screen.getByRole('button', { name: 'Retour aux classes' }))
  expect(screen.getByText('Page des classes')).toBeInTheDocument()
})

test('si les classes ne chargent pas, on le dit sans cacher l’élève', async () => {
  serveur({ 'GET /classes': () => null })
  afficher('/eleves/5/modifier')
  await pret()
  expect(await screen.findByText(/serveur injoignable/i)).toBeInTheDocument()
})

test.each(['Annuler', 'Retour à la fiche'])('« %s » : page ouverte par un lien direct, on va sur la fiche', async (name) => {
  const user = userEvent.setup()
  serveur()
  afficher('/eleves/5/modifier')
  await pret()
  await user.click(screen.getByRole('button', { name }))
  expect(screen.getByText('Fiche de l’élève')).toBeInTheDocument()
})

test('« Annuler » : sinon, on revient à la page d’avant', async () => {
  const user = userEvent.setup()
  serveur()
  afficher('/avant')
  await user.click(screen.getByRole('link', { name: 'Modifier' }))
  await pret()
  await user.click(screen.getByRole('button', { name: 'Annuler' }))
  expect(await screen.findByText('Page d’avant')).toBeInTheDocument()
})

test('photo : l’actuelle est montrée, puis la nouvelle après l’envoi, et elle n’est envoyée qu’une fois', async () => {
  const user = userEvent.setup()
  const requests = serveur()
  afficher('/eleves/5/modifier')
  await pret()
  expect(photoActuelle().src).toMatch(/storage\/eleves\/ancienne\.png$/)
  expect(screen.getByText('Changer la photo')).toBeInTheDocument()

  await user.upload(document.getElementById('photo'), new File(['x'], 'lea.png', { type: 'image/png' }))
  expect(screen.getByText('lea.png')).toBeInTheDocument()
  expect(photoActuelle()).toBeNull() // le nom du nouveau fichier n'est pas celui de l'ancienne photo
  await enregistrer(user)
  await screen.findByText('Élève modifié avec succès.')
  expect(photoActuelle().src).toMatch(/storage\/eleves\/nouvelle\.png$/)
  expect(screen.queryByText('lea.png')).not.toBeInTheDocument()

  await enregistrer(user)
  await waitFor(() => expect(envois(requests)).toHaveLength(2))
  expect(envois(requests)[0].body.photo).toBeInstanceOf(File)
  expect(envois(requests)[1].body).not.toHaveProperty('photo')
})

test('photo : un envoi raté garde le fichier choisi pour le prochain essai', async () => {
  const user = userEvent.setup()
  serveur({ 'POST /students/5': () => null })
  afficher('/eleves/5/modifier')
  await pret()
  await user.upload(document.getElementById('photo'), new File(['x'], 'lea.png', { type: 'image/png' }))
  await enregistrer(user)
  await screen.findByText(/serveur injoignable/i)
  expect(screen.getByText('lea.png')).toBeInTheDocument()
})

test.each([
  ['élève sans photo', { ...LEA, photo: null }],
  ['photo introuvable sur le serveur', LEA],
])('photo : %s, on propose d’en sélectionner une', async (_nom, eleve) => {
  serveur({ 'GET /students/5': () => ok(eleve) })
  afficher('/eleves/5/modifier')
  await pret()
  if (eleve.photo) fireEvent.error(photoActuelle())
  expect(photoActuelle()).toBeNull()
  expect(screen.getByText('Sélectionner une photo')).toBeInTheDocument()
})

import { useState } from 'react'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test } from 'vitest'

import { fakeServer } from '../../test/fakeServer'
import { withActiveCard } from '../../utils/nfc'
import CarteNfcSection from './CarteNfcSection'

const LEA = { id_eleve: 5, nom: 'Tshimanga', postnom: 'Ilunga', prenom: 'Lea', attributions_cartes: [] }
const ANCIENNE = '04112233445501'
const NOUVELLE = '04AABBCCDDEE01'

// La fiche garde l'élève en mémoire comme le fait EleveDetail.
function Fiche({ eleve: initial }) {
  const [eleve, setEleve] = useState(initial)
  return <CarteNfcSection eleve={eleve} onAssigned={(uid) => setEleve((e) => withActiveCard(e, uid))} />
}

const succes = (replaced) => () => ({ status: replaced ? 200 : 201, data: { success: true, data: { replaced } } })
const conflit = () => ({ status: 409, data: { success: false, message: 'Cette carte NFC est déjà attribuée à un autre élève.' } })

/** Ouvre la fenêtre et attend que le curseur soit dans le champ, prêt pour un scan. */
async function ouvrir(user, bouton) {
  await user.click(screen.getByRole('button', { name: bouton }))
  const champ = await screen.findByLabelText(/identifiant de la carte/i)
  await waitFor(() => expect(champ).toHaveFocus())
  return champ
}
/** Un lecteur en mode clavier tape l'UID dans l'élément actif, puis Entrée. */
const scanner = (user, uid) => user.keyboard(`${uid}{Enter}`)

test('attribue la carte scannée et affiche « Carte attribuée »', async () => {
  const user = userEvent.setup()
  const requests = fakeServer({ 'POST /nfc/assign': succes(false) })
  render(<Fiche eleve={LEA} />)
  expect(screen.getByText('Aucune carte attribuée')).toBeInTheDocument()

  await ouvrir(user, 'Attribuer une carte')
  await scanner(user, NOUVELLE)

  expect(await screen.findByText('Carte attribuée')).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent(/peut maintenant pointer/)
  expect(requests).toEqual([{ route: 'POST /nfc/assign', body: { student_id: 5, nfc_uid: NOUVELLE } }])
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
})

test('remplace une carte perdue et prévient que l’ancienne ne marche plus', async () => {
  const user = userEvent.setup()
  fakeServer({ 'POST /nfc/assign': succes(true) })
  render(<Fiche eleve={withActiveCard(LEA, ANCIENNE)} />)

  await ouvrir(user, 'Remplacer la carte')
  expect(screen.getByRole('dialog')).toHaveTextContent(`L’ancienne carte ${ANCIENNE} ne permettra plus de pointer`)
  await scanner(user, NOUVELLE)

  expect(await screen.findByRole('status')).toHaveTextContent(/l’ancienne ne permet plus de pointer/i)
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByText(NOUVELLE)).toBeInTheDocument()
  expect(screen.queryByText(ANCIENNE)).not.toBeInTheDocument()
})

test('carte déjà prise : message affiché, puis on peut scanner une autre carte sans recliquer', async () => {
  const user = userEvent.setup()
  const requests = fakeServer({ 'POST /nfc/assign': (b) => (b.nfc_uid === ANCIENNE ? conflit() : succes(false)()) })
  render(<Fiche eleve={LEA} />)

  await ouvrir(user, 'Attribuer une carte')
  await scanner(user, ANCIENNE)
  expect(await screen.findByRole('alert')).toHaveTextContent(/déjà attribuée à un autre élève/)
  expect(screen.getByText('Aucune carte attribuée')).toBeInTheDocument()

  await scanner(user, NOUVELLE)
  expect(await screen.findByText('Carte attribuée')).toBeInTheDocument()
  expect(requests.map((r) => r.body.nfc_uid)).toEqual([ANCIENNE, NOUVELLE])
})

test('lecture incomplète : rien n’est envoyé, et le scan suivant remplace la mauvaise saisie', async () => {
  const user = userEvent.setup()
  const requests = fakeServer({ 'POST /nfc/assign': succes(false) })
  render(<Fiche eleve={LEA} />)

  await ouvrir(user, 'Attribuer une carte')
  await scanner(user, '04AA')
  expect(screen.getByRole('alert')).toBeInTheDocument()
  expect(requests).toEqual([])

  await scanner(user, NOUVELLE)
  await screen.findByText('Carte attribuée')
  expect(requests.map((r) => r.body.nfc_uid)).toEqual([NOUVELLE])
})

test('la fenêtre demande de saisir le numéro, et réserve le scan aux lecteurs de type clavier', async () => {
  const user = userEvent.setup()
  render(<Fiche eleve={LEA} />)
  const champ = await ouvrir(user, 'Attribuer une carte')
  expect(screen.getByRole('dialog')).toHaveTextContent('Saisissez le numéro de la carte de Tshimanga Ilunga Lea.')
  expect(champ).toHaveAccessibleDescription(/lecteur qui écrit comme un clavier/i)
})

test('carte changée dans un autre onglet : le serveur décide, et la page affiche la vraie carte', async () => {
  const user = userEvent.setup()
  // La page affiche encore ANCIENNE, mais l'élève a déjà une autre carte sur le serveur.
  const requests = fakeServer({ 'POST /nfc/assign': succes(true) })
  render(<Fiche eleve={withActiveCard(LEA, ANCIENNE)} />)

  await ouvrir(user, 'Remplacer la carte')
  await scanner(user, ANCIENNE)
  expect(await screen.findByRole('status')).toHaveTextContent(/nouvelle carte est attribuée/i)
  expect(requests.map((r) => r.body.nfc_uid)).toEqual([ANCIENNE])
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  expect(screen.getByText(ANCIENNE)).toBeInTheDocument()
})

test('carte déjà donnée à cet élève dans un autre onglet : la page se met à jour', async () => {
  const user = userEvent.setup()
  fakeServer({ 'POST /nfc/assign': succes(false) })
  render(<Fiche eleve={withActiveCard(LEA, ANCIENNE)} />)

  await ouvrir(user, 'Remplacer la carte')
  await scanner(user, NOUVELLE)
  expect(await screen.findByRole('status')).toHaveTextContent(/la carte est attribuée/i)
  expect(screen.getByText(NOUVELLE)).toBeInTheDocument()
})

test('saisir la carte actuelle de l’élève ne change rien, et la saisie suivante fonctionne', async () => {
  const user = userEvent.setup()
  const requests = fakeServer({ 'POST /nfc/assign': (b) => succes(b.nfc_uid !== ANCIENNE)() })
  render(<Fiche eleve={withActiveCard(LEA, ANCIENNE)} />)

  await ouvrir(user, 'Remplacer la carte')
  await scanner(user, ANCIENNE)
  expect(await screen.findByRole('alert')).toHaveTextContent(/déjà celle de l’élève/)
  expect(screen.getByRole('dialog')).toBeInTheDocument()

  await scanner(user, NOUVELLE)
  await screen.findByRole('status')
  expect(requests.map((r) => r.body.nfc_uid)).toEqual([ANCIENNE, NOUVELLE])
})

test('carte passée deux fois de suite : une seule demande part, et la fenêtre attend la réponse', async () => {
  const user = userEvent.setup()
  let repondre
  const requests = fakeServer({ 'POST /nfc/assign': () => new Promise((r) => { repondre = () => r(succes(false)()) }) })
  render(<Fiche eleve={LEA} />)

  const champ = await ouvrir(user, 'Attribuer une carte')
  await scanner(user, NOUVELLE)
  expect(await screen.findByRole('button', { name: /enregistrement/i })).toBeDisabled()
  // Chrome retire le curseur d'un champ désactivé (pas jsdom) : après un refus,
  // le scan suivant serait perdu. Le champ est donc en lecture seule.
  expect(champ).toBeEnabled()
  expect(champ).toHaveAttribute('readonly')
  await scanner(user, NOUVELLE)
  await user.keyboard('{Escape}')
  expect(screen.getByRole('dialog')).toBeInTheDocument()
  expect(requests).toHaveLength(1)

  repondre()
  expect(await screen.findByText('Carte attribuée')).toBeInTheDocument()
})

test('rouvrir la fenêtre après une erreur repart d’un champ vide', async () => {
  const user = userEvent.setup()
  fakeServer({ 'POST /nfc/assign': conflit })
  render(<Fiche eleve={LEA} />)

  await ouvrir(user, 'Attribuer une carte')
  await scanner(user, ANCIENNE)
  await screen.findByRole('alert')
  await user.click(screen.getByRole('button', { name: 'Annuler' }))

  const champ = await ouvrir(user, 'Attribuer une carte')
  expect(champ).toHaveValue('')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

import { describe, expect, test } from 'vitest'

import { fakeServer } from '../test/fakeServer'
import { assignCard } from './nfcCardService'

const attribuer = () => assignCard({ studentId: 5, uid: '04AABBCCDDEE01' })
const repond = (reponse) => fakeServer({ 'POST /nfc/assign': () => reponse })

test('envoie exactement le contrat du ticket : student_id et nfc_uid', async () => {
  const requests = repond({ status: 201, data: { success: true, data: { replaced: false } } })
  const res = await attribuer()
  expect(requests).toEqual([{ route: 'POST /nfc/assign', body: { student_id: 5, nfc_uid: '04AABBCCDDEE01' } }])
  expect(res.data.replaced).toBe(false)
})

describe('traduit chaque refus du serveur en message clair', () => {
  test.each([
    ['409 carte déjà prise', { status: 409, data: { success: false, message: 'Cette carte NFC est déjà attribuée à un autre élève.' } }, /déjà attribuée à un autre élève/],
    ['422 validation', { status: 422, data: { message: 'The given data was invalid.', errors: { nfc_uid: ['L’identifiant NFC est invalide.'] } } }, /^L’identifiant NFC est invalide\.$/],
    ['403 non administrateur', { status: 403, data: { success: false, message: 'Accès réservé aux administrateurs.' } }, /administrateur/],
    ['404 élève supprimé', { status: 404, data: { success: false, message: 'L’élève sélectionné n’existe pas ou a été supprimé.' } }, /a été supprimé/],
    ['404 route absente', { status: 404, data: { message: 'The route api/nfc/assign could not be found.' } }, /pas encore disponible/],
    ['401 session expirée', { status: 401, data: { success: false, message: 'Utilisateur non authentifié.' } }, /session a expiré/],
    ['419 jeton CSRF expiré', { status: 419, data: { message: 'CSRF token mismatch.' } }, /session a expiré/],
    ['500 panne du serveur', { status: 500, data: { message: 'SQLSTATE[HY000]: General error' } }, /^Le serveur a rencontré une erreur/],
    ['serveur injoignable', null, /^Serveur injoignable/],
  ])('%s', async (_cas, reponse, message) => {
    repond(reponse)
    await expect(attribuer()).rejects.toThrow(message)
  })
})

import { describe, expect, test } from 'vitest'

import { normalizeUid, studentCardUid, validateUid, withActiveCard } from './nfc'

const attribution = (uid, statut) => ({ statut, carte: { uid } })

describe('studentCardUid', () => {
  test('ignore les anciennes cartes et retient la carte active', () => {
    const eleve = { attributions_cartes: [attribution('04112233445501', 'inactif'), attribution('04AABBCCDDEE01', 'actif')] }
    expect(studentCardUid(eleve)).toBe('04AABBCCDDEE01')
  })

  test('un élève dont la seule carte est désactivée est « sans carte »', () => {
    expect(studentCardUid({ attributions_cartes: [attribution('04112233445501', 'inactif')] })).toBeNull()
  })

  test.each([[null], [{}], [{ attributions_cartes: null }], [{ attributions_cartes: [{ statut: 'actif', carte: null }] }]])(
    'supporte une réponse incomplète : %j', (eleve) => {
      expect(studentCardUid(eleve)).toBeNull()
    })
})

test('withActiveCard : la nouvelle carte remplace l’ancienne, qui reste dans l’historique', () => {
  const avant = { nom: 'Ngoy', attributions_cartes: [attribution('04112233445501', 'actif')] }
  const apres = withActiveCard(avant, '04AABBCCDDEE01')
  expect(apres.nom).toBe('Ngoy')
  expect(apres.attributions_cartes).toEqual([attribution('04AABBCCDDEE01', 'actif'), attribution('04112233445501', 'inactif')])
})

test.each([
  ['04aabbccddee01', '04AABBCCDDEE01'],
  ['04:AA:BB:CC:DD:EE:01', '04AABBCCDDEE01'],
  [' 04-AA BB-CC DD EE 01\n', '04AABBCCDDEE01'],
  ['04.AA.BB.CC.DD.EE.01', '04AABBCCDDEE01'],
  [null, ''],
])('normalizeUid(%j) donne %j', (saisie, attendu) => {
  expect(normalizeUid(saisie)).toBe(attendu)
})

describe('validateUid', () => {
  test.each([['04AABBCC'], ['04AABBCCDDEE01'], ['04AABBCCDDEE01112233'], ['AB'.repeat(18)]])('accepte %s', (uid) => {
    expect(validateUid(uid)).toBeNull()
  })

  test.each([
    ['vide', '', /saisissez/i],
    ['hors hexadécimal', '04AABBCCDDEEZZ', /chiffres et des lettres/i],
    ['trop court', '04AABB', /au moins 8/i],
    ['trop long', 'AB'.repeat(19), /36/],
    ['un caractère oublié', '04AABBCCDDEE0', /incomplet/i],
  ])('refuse un identifiant %s', (_cas, uid, message) => {
    expect(validateUid(uid)).toMatch(message)
  })
})

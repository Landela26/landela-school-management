import api from './api'

// F15 — Attribution d'une carte NFC à un élève.
// Contrat : POST /api/nfc/assign { student_id, nfc_uid }
//   201 : première attribution ; 200 : remplacement (data.replaced = true) ou même carte.
//   Si l'élève a déjà une autre carte, le back la remplace : l'ancienne attribution
//   est clôturée et cesse d'être valide au pointage.
// Mock via VITE_NFC_MOCKS tant que la route back n'est pas dans dev.
// Avec false (valeur commitée), appelle la vraie API.
const USE_MOCKS = import.meta.env.VITE_NFC_MOCKS === 'true'

const delay = (ms) => new Promise((r) => setTimeout(r, ms))

const UNAVAILABLE = 'L’attribution des cartes n’est pas encore disponible sur le serveur.'

/**
 * Erreur claire pour l'écran (sans `response` attachée quand on remplace le
 * message technique) :
 * - 405, ou 404 sans clé `success` : la route n'existe pas encore ;
 * - 422 : premier message de validation (identifiant invalide, élève inexistant…) ;
 * - 409 : carte déjà attribuée à un autre élève — message du back ;
 * - 403 : action réservée aux administrateurs ;
 * - 401 / 419 : session expirée ;
 * - 5xx ou aucune réponse : panne ou serveur injoignable (jamais le détail technique).
 */
function assignError(err) {
  const status = err.response?.status
  const data = err.response?.data || {}
  if (!status) return new Error('Serveur injoignable. Vérifiez la connexion, puis réessayez.')
  if (status === 401 || status === 419) return new Error('Votre session a expiré. Reconnectez-vous, puis réessayez.')
  if (status >= 500) return new Error('Le serveur a rencontré une erreur. Réessayez dans un instant.')
  if (status === 405 || (status === 404 && !('success' in data))) return new Error(UNAVAILABLE)
  if (status === 422) {
    const first = Object.values(data.errors || {})[0]
    return new Error((Array.isArray(first) ? first[0] : first) || data.message || 'L’identifiant de la carte est invalide.')
  }
  if (status === 409) return new Error(data.message || 'Cette carte est déjà attribuée à un autre élève.')
  if (status === 403) return new Error('Seul un administrateur peut attribuer une carte.')
  if (data.message) return new Error(data.message)
  return err
}

// --- Mock (dormant en production) ----------------------------------------
const MOCK_BY_UID = {} // nfc_uid -> student_id

function mockAssign(studentId, uid) {
  const owner = MOCK_BY_UID[uid]
  if (owner && owner !== studentId) {
    const e = new Error(); e.response = { status: 409, data: { success: false, message: 'Cette carte est déjà attribuée à un autre élève.' } }
    throw e
  }
  const current = Object.keys(MOCK_BY_UID).find((u) => MOCK_BY_UID[u] === studentId)
  if (current) delete MOCK_BY_UID[current]
  MOCK_BY_UID[uid] = studentId
  return Boolean(current && current !== uid)
}

/**
 * Attribue (ou remplace) la carte d'un élève. POST /api/nfc/assign
 * @param {Object} p - { studentId, uid }
 * @returns {Promise<Object>} { success, message, data:{ student_id, nfc_uid, replaced, attribution } }
 */
export async function assignCard({ studentId, uid }) {
  if (USE_MOCKS) {
    await delay(400)
    let replaced
    try {
      replaced = mockAssign(studentId, uid)
    } catch (err) {
      throw assignError(err)
    }
    return {
      success: true,
      message: replaced ? 'Carte NFC remplacée avec succès.' : 'Carte NFC attribuée avec succès.',
      data: { student_id: studentId, nfc_uid: uid, replaced },
    }
  }
  try {
    const { data } = await api.post('/nfc/assign', { student_id: studentId, nfc_uid: uid })
    return data
  } catch (err) {
    throw assignError(err)
  }
}

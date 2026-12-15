import api from './api'

// F15 — Attribution d'une carte NFC à un élève.
// Contrat : POST /api/nfc/assign { student_id, nfc_uid } → { success, message }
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
 * - 409 : conflit (carte déjà attribuée, élève qui a déjà une carte) — message du back ;
 * - 403 : action réservée aux administrateurs.
 */
function assignError(err) {
  const status = err.response?.status
  const data = err.response?.data || {}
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

function mockAssign(studentId, uid, replace) {
  const owner = MOCK_BY_UID[uid]
  if (owner && owner !== studentId) {
    const e = new Error(); e.response = { status: 409, data: { success: false, message: 'Cette carte est déjà attribuée à un autre élève.' } }
    throw e
  }
  const current = Object.keys(MOCK_BY_UID).find((u) => MOCK_BY_UID[u] === studentId)
  if (current && !replace) {
    const e = new Error(); e.response = { status: 409, data: { success: false, message: 'Cet élève a déjà une carte.' } }
    throw e
  }
  if (current) delete MOCK_BY_UID[current]
  MOCK_BY_UID[uid] = studentId
}

/**
 * Attribue une carte à un élève. POST /api/nfc/assign
 * @param {Object} p - { studentId, uid, replace }
 *   replace : l'élève a déjà une carte et l'admin la remplace (carte perdue) ;
 *   l'ancienne carte cesse d'être valide au pointage.
 *   Le nom exact du paramètre de remplacement reste à confirmer avec le back
 *   (règle de remplacement à définir, cf. ticket F15).
 * @returns {Promise<Object>} { success, message, data? }
 */
export async function assignCard({ studentId, uid, replace = false }) {
  if (USE_MOCKS) {
    await delay(400)
    try {
      mockAssign(studentId, uid, replace)
    } catch (err) {
      throw assignError(err)
    }
    return { success: true, message: 'Carte NFC attribuée avec succès.' }
  }
  try {
    const payload = { student_id: studentId, nfc_uid: uid }
    if (replace) payload.replace = true
    const { data } = await api.post('/nfc/assign', payload)
    return data
  } catch (err) {
    throw assignError(err)
  }
}

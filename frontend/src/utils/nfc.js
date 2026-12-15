// Identifiant (UID) d'une carte NFC : 4, 7 ou 10 octets, écrit en hexadécimal
// majuscule sans séparateur (ex. 04A5BE3AC31D90), comme le renvoie le lecteur.

/** UID de la carte attribuée à l'élève (champ `nfc_uid` du contrat F15), ou null. */
export function studentCardUid(eleve) {
  return eleve?.nfc_uid || null
}

/** Nettoie une saisie : retire espaces, « : » et « - », passe en majuscules. */
export function normalizeUid(value) {
  return String(value || '').replace(/[\s:-]/g, '').toUpperCase()
}

/**
 * Valide un UID déjà normalisé.
 * @returns {string|null} message d'erreur, ou null si valide.
 */
export function validateUid(uid) {
  if (!uid) return 'Saisissez l’identifiant de la carte.'
  if (!/^[0-9A-F]+$/.test(uid)) return 'L’identifiant ne contient que des chiffres et des lettres de A à F.'
  if (![8, 14, 20].includes(uid.length)) return 'L’identifiant doit compter 8, 14 ou 20 caractères.'
  return null
}

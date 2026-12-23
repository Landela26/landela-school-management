// Identifiant (UID) d'une carte NFC : 4, 7 ou 10 octets, écrit en hexadécimal
// majuscule sans séparateur (ex. 04AABBCCDDEE01), comme le renvoie le lecteur.

/**
 * UID de la carte active de l'élève, ou null.
 * GET /students et GET /students/{id} renvoient `attributions_cartes`
 * (historique complet) : seule l'attribution au statut « actif » compte.
 */
export function studentCardUid(eleve) {
  const active = (eleve?.attributions_cartes || []).find((a) => a.statut === 'actif' && a.carte?.uid)
  return active?.carte.uid || null
}

/**
 * Élève après attribution de `uid`, comme l'enregistre le back : la nouvelle
 * attribution est active, les précédentes passent à « inactif ».
 */
export function withActiveCard(eleve, uid) {
  const previous = (eleve?.attributions_cartes || []).map((a) => ({ ...a, statut: 'inactif' }))
  return { ...eleve, attributions_cartes: [{ statut: 'actif', carte: { uid } }, ...previous] }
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
  // Même règle que le back (AssignNfcCardRequest) : 8 à 255 caractères hexadécimaux.
  // Un octet s'écrit sur 2 caractères : une longueur impaire est une faute de saisie,
  // que le back accepterait en créant une carte qui n'existe pas.
  if (uid.length < 8) return 'L’identifiant doit contenir au moins 8 caractères.'
  if (uid.length > 255) return 'L’identifiant ne peut pas dépasser 255 caractères.'
  if (uid.length % 2 !== 0) return 'L’identifiant est incomplet ou mal recopié : vérifiez chaque caractère.'
  return null
}

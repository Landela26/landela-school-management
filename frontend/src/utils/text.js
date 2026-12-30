/** Texte comparable : sans accents, majuscules ni espaces en trop. */
export const normalizeText = (s) =>
  String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().replace(/\s+/g, ' ').toLowerCase()

/** « 1 jour », « 45 jours ». */
export const nbJours = (n) => `${n} jour${n > 1 ? 's' : ''}`

/** « réintégré », ou « réintégrée » pour une fille. */
export const accorde = (mot, sexe) => (sexe === 'F' ? `${mot}e` : mot)

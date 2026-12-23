/** Texte comparable : sans accents, majuscules ni espaces en trop. */
export const normalizeText = (s) =>
  String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').trim().replace(/\s+/g, ' ').toLowerCase()

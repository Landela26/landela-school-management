import { normalizeText } from './text'

const nomComplet = (e) => [e.nom, e.postnom, e.prenom].filter(Boolean).join(' ')

/** Ordre alphabétique : nom, postnom, prénom. */
export const parNom = (a, b) => nomComplet(a).localeCompare(nomComplet(b), 'fr', { sensitivity: 'base' })

/** Vrai si chaque mot cherché est dans le nom complet, dans n'importe quel ordre et sans tenir compte des accents. */
export function correspond(eleve, recherche) {
  const nom = normalizeText(nomComplet(eleve))
  return normalizeText(recherche).split(' ').every((mot) => nom.includes(mot))
}

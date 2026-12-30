import { normalizeText } from './text'

/** Nom avec l'année : le même nom est permis d'une année scolaire à l'autre. */
export const libelleClasse = (c) => (c.annee_scolaire ? `${c.nom_classe} (${c.annee_scolaire})` : c.nom_classe)

/** Classes de la liste qui portent ce nom. */
export const classesNommees = (classes, nom) => classes.filter((c) => normalizeText(c.nom_classe) === normalizeText(nom))

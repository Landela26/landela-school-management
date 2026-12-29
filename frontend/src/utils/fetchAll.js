const PAR_PAGE = 100 // maximum accepté par le back

/**
 * Charge toutes les pages d'une liste paginée. Le back plafonne à 100 lignes
 * par page sans le signaler : demander `per_page: 1000` tronquait les listes.
 * Si une page échoue, tout échoue : jamais de liste incomplète sans le dire.
 * @param {Function} fetchPage - ({ page, per_page }) => { data, pagination }
 * @param {Object} options - { idKey, maxPages } ; idKey évite les doublons si
 *   une ligne est ajoutée pendant le chargement.
 * @returns {Promise<Object>} réponse de la page 1 avec toutes les lignes ;
 *   `complet` vaut false si `maxPages` a limité le chargement.
 */
export async function fetchAllPages(fetchPage, { idKey, maxPages = Infinity }) {
  const premiere = await fetchPage({ page: 1, per_page: PAR_PAGE })
  const total = premiere?.pagination?.derniere_page || 1
  const suivantes = await Promise.all(
    Array.from({ length: Math.min(total, maxPages) - 1 }, (_, i) => fetchPage({ page: i + 2, per_page: PAR_PAGE })),
  )
  const lignes = new Map()
  ;[premiere, ...suivantes].forEach((res) => (res?.data || []).forEach((l) => lignes.set(l[idKey], l)))
  return { ...premiere, data: [...lignes.values()], complet: total <= maxPages }
}

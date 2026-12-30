/** Erreur dont le message est écrit pour l'utilisateur (ex. service pas encore disponible). */
export class MessageError extends Error {}

/**
 * Message d'erreur affichable, en français, sans détail technique :
 * - aucune réponse : serveur injoignable ;
 * - 401 / 419 : session expirée ;
 * - 429 : trop de tentatives ;
 * - 5xx : panne du serveur ;
 * - 422 : premier message de validation du back ;
 * - sinon, message du back, ou `fallback`.
 */
export function apiErrorMessage(err, fallback) {
  if (err instanceof MessageError) return err.message
  if (err?.isAxiosError && !err.response) return 'Serveur injoignable. Vérifiez la connexion, puis réessayez.'
  const status = err?.response?.status
  const data = err?.response?.data || {}
  if (status === 401 || status === 419) return 'Votre session a expiré. Reconnectez-vous, puis réessayez.'
  if (status === 429) return 'Trop de tentatives. Patientez une minute, puis réessayez.'
  if (status >= 500) return 'Le serveur a rencontré une erreur. Réessayez dans un instant.'
  if (status === 422) {
    const first = Object.values(data.errors || {})[0]
    return (Array.isArray(first) ? first[0] : first) || data.message || fallback
  }
  return data.message || fallback
}

/**
 * Refus d'un formulaire. `champs` : message à afficher sous chaque champ (422).
 * `message` : à afficher en haut, vide si tout est déjà affiché sous un champ de `form`.
 */
export function formErrors(err, form, fallback) {
  const recus = (err?.response?.status === 422 && err.response.data?.errors) || {}
  const champs = Object.fromEntries(Object.entries(recus).map(([champ, m]) => [champ, [m].flat()[0]]))
  const noms = Object.keys(champs)
  if (noms.length === 0) return { champs, message: apiErrorMessage(err, fallback) }
  const absent = noms.find((champ) => !(champ in form))
  return { champs, message: absent ? champs[absent] : '' }
}

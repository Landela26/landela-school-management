const pad = (n) => String(n).padStart(2, '0')

/** Date locale yyyy-mm-dd (évite le décalage UTC autour de minuit). */
export const toLocalISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
/**
 * Date d'une valeur du back (yyyy-mm-dd ou date-heure ISO), lue à l'heure locale.
 * Lue en UTC, elle reculerait d'un jour si le serveur est réglé sur l'heure de l'école.
 */
export function toDateInput(value) {
  const d = new Date(value || NaN)
  return Number.isNaN(d.getTime()) ? '' : toLocalISO(d)
}
export const localToday = () => toLocalISO(new Date())

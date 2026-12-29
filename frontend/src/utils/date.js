const pad = (n) => String(n).padStart(2, '0')

/** Date locale yyyy-mm-dd (évite le décalage UTC autour de minuit). */
export const toLocalISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const localToday = () => toLocalISO(new Date())

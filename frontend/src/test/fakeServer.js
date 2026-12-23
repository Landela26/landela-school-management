import { AxiosError } from 'axios'

import api from '../services/api'

/**
 * Remplace uniquement le réseau : écrans, services et axios restent les vrais.
 * @param {Object} routes - { 'POST /nfc/assign': (body, config) => ({ status, data }) }
 *   `null` à la place de la réponse simule un serveur injoignable.
 * @returns {Array} requêtes reçues : { route, body, params }
 */
export function fakeServer(routes) {
  const requests = []
  api.defaults.adapter = async (config) => {
    const route = `${config.method.toUpperCase()} ${config.url}`
    const body = config.data instanceof FormData ? Object.fromEntries(config.data) : config.data && JSON.parse(config.data)
    requests.push({ route, body, params: config.params })
    const handler = routes[route]
    if (!handler) throw new Error(`Route non prévue par le test : ${route}`)
    const res = await handler(body, config)
    if (res === null) throw new AxiosError('Network Error', AxiosError.ERR_NETWORK, config)
    const response = { status: res.status, data: res.data, headers: {}, config }
    if (res.status >= 400) {
      throw new AxiosError(`Request failed with status code ${res.status}`, AxiosError.ERR_BAD_REQUEST, config, null, response)
    }
    return response
  }
  return requests
}

/** Liste paginée comme le vrai back : 20 lignes par défaut, 100 au maximum, page plafonnée. */
export function paginated(rows, params = {}) {
  const parPage = Math.min(Math.max(Number(params.per_page) || 20, 1), 100)
  const derniere = Math.max(1, Math.ceil(rows.length / parPage))
  const page = Math.min(Math.max(Number(params.page) || 1, 1), derniere)
  return {
    status: 200,
    data: {
      success: true,
      data: rows.slice((page - 1) * parPage, page * parPage),
      pagination: { page_courante: page, derniere_page: derniere, par_page: parPage, total: rows.length },
    },
  }
}

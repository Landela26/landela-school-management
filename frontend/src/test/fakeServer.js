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
    const body = config.data ? JSON.parse(config.data) : undefined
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

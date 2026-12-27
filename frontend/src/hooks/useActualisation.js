import { useEffect, useRef } from 'react'

const INTERVALLE = 5000 // entre la fin d'une vérification et la suivante
const PAUSE_SANS_ACTIVITE = 60 * 60 * 1000
const ACTIVITES = ['pointermove', 'pointerdown', 'keydown']

/**
 * Appelle `verifier` toutes les 5 secondes, pour afficher les pointages du
 * lecteur sans recharger la page. Un échec est ignoré : l'écran garde ce qu'il
 * affiche et on réessaie au tour suivant.
 *
 * En pause quand l'onglet est caché, ou après une heure sans activité : sinon,
 * un poste oublié garderait sa session ouverte sans fin.
 */
export default function useActualisation(verifier, actif = true) {
  const derniere = useRef(verifier)
  useEffect(() => { derniere.current = verifier })

  useEffect(() => {
    if (!actif) return undefined
    let minuteur
    let enCours = false
    let arrete = false
    let activite = Date.now()
    const enPause = () => document.hidden || Date.now() - activite > PAUSE_SANS_ACTIVITE

    const passer = async () => {
      clearTimeout(minuteur)
      if (arrete || enCours || enPause()) return
      enCours = true
      try { await derniere.current() } catch { /* nouvel essai au tour suivant */ }
      enCours = false
      if (!arrete) minuteur = setTimeout(passer, INTERVALLE)
    }
    const reprendre = () => {
      const etaitEnPause = enPause()
      activite = Date.now()
      if (etaitEnPause) passer()
    }
    const visibilite = () => {
      if (document.hidden) return
      activite = Date.now()
      passer()
    }

    minuteur = setTimeout(passer, INTERVALLE)
    document.addEventListener('visibilitychange', visibilite)
    ACTIVITES.forEach((nom) => window.addEventListener(nom, reprendre, { passive: true }))
    return () => {
      arrete = true
      clearTimeout(minuteur)
      document.removeEventListener('visibilitychange', visibilite)
      ACTIVITES.forEach((nom) => window.removeEventListener(nom, reprendre))
    }
  }, [actif])
}

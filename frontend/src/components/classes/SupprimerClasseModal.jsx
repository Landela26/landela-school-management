import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { AlertTriangle, Loader2, Trash2 } from 'lucide-react'

import Modal from '../ui/Modal'
import { deleteClasse } from '../../services/classeService'
import { getAllStudents } from '../../services/studentService'
import { apiErrorMessage } from '../../utils/apiError'

/**
 * Confirmation de suppression d'une classe. Le back accepte de supprimer une
 * classe qui a des élèves : ils ne sont alors plus dans aucune liste. On vérifie
 * donc d'abord qu'elle est vide ; dans le doute, la suppression reste bloquée.
 */
export default function SupprimerClasseModal({ classe, onClose, onDeleted }) {
  const navigate = useNavigate()
  const [effectif, setEffectif] = useState(null) // null : pas encore vérifié
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    let actif = true
    getAllStudents({ classe_id: classe.id_classe })
      .then((res) => {
        if (actif) setEffectif(res.data.filter((e) => String(e.classe_id) === String(classe.id_classe)).length)
      })
      .catch((err) => {
        console.error('Erreur vérification des élèves :', err)
        if (actif) setError(apiErrorMessage(err, 'Impossible de vérifier les élèves de cette classe.'))
      })
    return () => { actif = false }
  }, [classe.id_classe])

  const supprimer = async () => {
    setDeleting(true); setError('')
    try {
      const res = await deleteClasse(classe.id_classe)
      onDeleted(res?.message || 'Classe supprimée.')
    } catch (err) {
      console.error('Erreur suppression classe :', err)
      setError(apiErrorMessage(err, 'Impossible de supprimer la classe.'))
      setDeleting(false)
    }
  }

  const nom = <span className="font-semibold text-slate-900">{classe.nom_classe}</span>

  return (
    <Modal open onClose={() => { if (!deleting) onClose() }} title="Supprimer la classe" maxWidth="max-w-md">
      <div className="p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-rose-50 text-rose-600">
            <AlertTriangle size={20} />
          </div>
          <div className="text-sm text-slate-700">
            {effectif > 0 ? (
              <>
                <p>La classe {nom} a encore {effectif} élève{effectif > 1 ? 's' : ''}.</p>
                <p className="mt-2 text-slate-500">Changez-les de classe avant de la supprimer.</p>
              </>
            ) : (
              <p>Voulez-vous vraiment supprimer la classe {nom} ?</p>
            )}
            {effectif === null && !error && (
              <p className="mt-2 inline-flex items-center gap-1.5 text-slate-500">
                <Loader2 size={14} className="animate-spin" />Vérification des élèves…
              </p>
            )}
            {error && <p role="alert" className="mt-2 text-rose-600">{error}</p>}
          </div>
        </div>
      </div>
      <div className="flex flex-col-reverse gap-3 border-t border-slate-200 bg-slate-50 p-4 sm:flex-row sm:justify-end">
        <button type="button" onClick={onClose} disabled={deleting}
          className="rounded-md border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50">
          Annuler
        </button>
        {effectif > 0 && (
          <button type="button" onClick={() => navigate(`/eleves/classe/${classe.id_classe}`)}
            className="rounded-md bg-navy px-5 py-2.5 text-sm font-medium text-white transition hover:bg-navy-dark active:scale-[0.98]">
            Voir les élèves
          </button>
        )}
        {effectif === 0 && (
          <button type="button" onClick={supprimer} disabled={deleting}
            className="inline-flex items-center justify-center gap-2 rounded-md bg-rose-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-rose-700 active:scale-[0.98] disabled:opacity-60">
            {deleting ? <><Loader2 size={16} className="animate-spin" />Suppression…</> : <><Trash2 size={16} />Supprimer</>}
          </button>
        )}
      </div>
    </Modal>
  )
}

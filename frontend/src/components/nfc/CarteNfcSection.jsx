import { useEffect, useRef, useState } from 'react'
import { AlertCircle, CreditCard, Info, Loader2, Nfc, Replace } from 'lucide-react'

import Modal from '../ui/Modal'
import SuccessBanner from '../ui/SuccessBanner'
import { assignCard } from '../../services/nfcCardService'
import { normalizeUid, studentCardUid, validateUid } from '../../utils/nfc'

const inputCls = 'w-full rounded-md border border-slate-200 bg-white px-3 py-2.5 font-mono text-sm tracking-wide text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/10'

/**
 * Fenêtre d'attribution (ou de remplacement) d'une carte.
 * Montée à neuf à chaque ouverture (key) : l'état repart de zéro.
 */
function AttribuerModal({ open, onClose, eleve, currentUid: liveUid, onDone }) {
  // Figé à l'ouverture : le titre ne change pas pendant l'animation de fermeture.
  const [currentUid] = useState(liveUid)
  const [uid, setUid] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const uidRef = useRef(null)

  // Un lecteur USB en mode clavier « tape » l'UID dans le champ actif, puis Entrée.
  useEffect(() => {
    if (!open) return undefined
    const t = setTimeout(() => uidRef.current?.focus(), 50)
    return () => clearTimeout(t)
  }, [open])

  // Sélectionne le contenu du champ : le prochain scan le remplace au lieu de s'y ajouter.
  const refuser = (message) => { setError(message); uidRef.current?.select() }

  const submit = async (e) => {
    e.preventDefault()
    const clean = normalizeUid(uid)
    const msg = validateUid(clean)
    if (msg) { refuser(msg); return }
    setSaving(true); setError('')
    try {
      const res = await assignCard({ studentId: eleve.id_eleve, uid: clean })
      // C'est le serveur qui le dit : la carte a pu changer dans un autre onglet.
      if (clean === currentUid && !res?.data?.replaced) {
        setSaving(false)
        refuser('Cette carte est déjà celle de l’élève.')
        return
      }
      onDone(clean, res)
    } catch (err) {
      setSaving(false)
      refuser(err.message || 'L’attribution a échoué.')
    }
  }

  const nom = [eleve.nom, eleve.postnom, eleve.prenom].filter(Boolean).join(' ')

  return (
    <Modal open={open} onClose={() => !saving && onClose()} title={currentUid ? 'Remplacer la carte' : 'Attribuer une carte'} maxWidth="max-w-md">
      <form onSubmit={submit} className="space-y-4 px-5 py-5" noValidate>
        <p className="text-sm leading-6 text-slate-600">
          Saisissez le numéro de la carte de <span className="font-semibold text-slate-900">{nom}</span>.
        </p>

        <div className="space-y-1.5">
          <label htmlFor="nfc-uid" className="text-sm font-medium text-slate-700">Identifiant de la carte (UID)</label>
          <input id="nfc-uid" ref={uidRef} value={uid} autoComplete="off" spellCheck={false} readOnly={saving}
            onChange={(e) => { setUid(e.target.value.toUpperCase()); setError('') }}
            placeholder="Ex. 04AABBCCDDEE01" aria-invalid={Boolean(error)} aria-describedby={error ? 'nfc-uid-err nfc-uid-aide' : 'nfc-uid-aide'}
            className={inputCls} />
          <p id="nfc-uid-aide" className="text-xs leading-5 text-slate-500">
            Avec un lecteur qui écrit comme un clavier, passez simplement la carte : le numéro s’écrit tout seul.
          </p>
        </div>

        {currentUid && (
          <p className="flex items-start gap-2 rounded-md bg-slate-50 px-3 py-2.5 text-sm leading-6 text-slate-600">
            <Info size={16} className="mt-1 shrink-0 text-slate-400" />
            <span>L’ancienne carte <span className="font-mono text-slate-900">{currentUid}</span> ne permettra plus de pointer.</span>
          </p>
        )}

        {error && (
          <p id="nfc-uid-err" role="alert" className="flex items-start gap-2 rounded-md bg-rose-50 px-3 py-2.5 text-sm text-rose-700">
            <AlertCircle size={16} className="mt-0.5 shrink-0" />{error}
          </p>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} disabled={saving}
            className="rounded-md border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-50">
            Annuler
          </button>
          <button type="submit" disabled={saving}
            className="inline-flex items-center gap-2 rounded-md bg-navy px-4 py-2.5 text-sm font-medium text-white transition hover:bg-navy-dark active:scale-[0.97] disabled:opacity-60">
            {saving ? <Loader2 size={15} className="animate-spin" /> : <Nfc size={15} />}
            {saving ? 'Enregistrement…' : currentUid ? 'Remplacer' : 'Attribuer'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** Section « Carte NFC » de la fiche élève (F15). */
export default function CarteNfcSection({ eleve, onAssigned }) {
  const uid = studentCardUid(eleve)
  const [open, setOpen] = useState(false)
  const [modalKey, setModalKey] = useState(0)
  const [flash, setFlash] = useState('')

  const openModal = () => { setModalKey((k) => k + 1); setFlash(''); setOpen(true) }
  const done = (newUid, res) => {
    setOpen(false)
    setFlash(res?.data?.replaced
      ? 'La nouvelle carte est attribuée. L’ancienne ne permet plus de pointer.'
      : 'La carte est attribuée. L’élève peut maintenant pointer avec.')
    onAssigned(newUid)
  }

  return (
    <>
      <div className="mt-6 mb-3 flex items-center gap-2">
        <CreditCard size={18} className="text-slate-500" />
        <h2 className="font-display text-lg font-bold tracking-tight text-slate-900">Carte NFC</h2>
      </div>

      <SuccessBanner message={flash} onClose={() => setFlash('')} />

      <div className="flex flex-col gap-4 rounded-lg border border-slate-200 bg-white p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between md:px-8">
        {uid ? (
          <>
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy/10 text-navy"><Nfc size={20} /></div>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2">
                  <span className="break-all font-mono text-base font-semibold tracking-wide text-slate-900">{uid}</span>
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />Carte attribuée
                  </span>
                </p>
                <p className="mt-0.5 text-sm text-slate-500">L’élève pointe en passant cette carte sur le lecteur.</p>
              </div>
            </div>
            <button type="button" onClick={openModal}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50 active:scale-[0.97]">
              <Replace size={15} />Remplacer la carte
            </button>
          </>
        ) : (
          <>
            <div className="flex min-w-0 items-center gap-4">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-400"><Nfc size={20} /></div>
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900">Aucune carte attribuée</p>
                <p className="mt-0.5 text-sm text-slate-500">Sans carte, l’élève ne peut être pointé qu’à la main.</p>
              </div>
            </div>
            <button type="button" onClick={openModal}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-navy px-4 py-2.5 text-sm font-medium text-white transition hover:bg-navy-dark active:scale-[0.97]">
              <Nfc size={15} />Attribuer une carte
            </button>
          </>
        )}
      </div>

      <AttribuerModal key={modalKey} open={open} onClose={() => setOpen(false)} eleve={eleve} currentUid={uid} onDone={done} />
    </>
  )
}

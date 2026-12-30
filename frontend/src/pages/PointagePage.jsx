import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { AlertCircle, CheckCircle2, Clock, History, Info, Loader2, Users, XCircle } from 'lucide-react'

import { getClasses } from '../services/classeService'
import { createAttendance, getDayStatuses, getRoster } from '../services/attendanceService'
import useActualisation from '../hooks/useActualisation'
import { apiErrorMessage } from '../utils/apiError'
import { libelleClasse } from '../utils/classe'
import { localToday } from '../utils/date'

const fullName = (e) => [e.nom, e.postnom, e.prenom].filter(Boolean).join(' ')
const initials = (e) => ((e.nom?.[0] || '') + (e.prenom?.[0] || '')).toUpperCase() || '?'

const STATUTS = [
  { value: 'present', label: 'Présent', icon: CheckCircle2, on: 'bg-emerald-600 text-white border-emerald-600', off: 'text-emerald-700 hover:bg-emerald-50 border-slate-200' },
  { value: 'retard', label: 'Retard', icon: Clock, on: 'bg-amber-500 text-white border-amber-500', off: 'text-amber-700 hover:bg-amber-50 border-slate-200' },
  { value: 'absent', label: 'Absent', icon: XCircle, on: 'bg-rose-600 text-white border-rose-600', off: 'text-rose-700 hover:bg-rose-50 border-slate-200' },
]

export default function PointagePage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [classesList, setClassesList] = useState([])
  const [classesError, setClassesError] = useState('')
  // Numéro de la classe : deux classes peuvent porter le même nom.
  const [classe, setClasse] = useState(() => {
    const demandee = searchParams.get('classe') || ''
    return /^\d+$/.test(demandee) ? demandee : ''
  })
  const [date, setDate] = useState(localToday())

  // Résultat du dernier chargement, valable seulement pour la demande `cle` affichée.
  const [essai, setEssai] = useState(0)
  const cle = classe ? `${classe}|${date}|${essai}` : null
  const [charge, setCharge] = useState({ cle: null, eleves: [], error: '' })
  const loadingRoster = charge.cle !== cle
  const roster = classe && !loadingRoster ? charge.eleves : []
  const rosterError = loadingRoster ? '' : charge.error
  const erreur = classesError || rosterError
  // état par élève : { statut, status: 'idle'|'saving'|'saved'|'locked'|'error', note, error }
  // `statut` vient toujours du serveur une fois le pointage enregistré.
  const [rows, setRows] = useState({})
  // Demande en cours : une réponse arrivée après un changement de classe ou de date est ignorée.
  const cleCourante = useRef(null)

  // Le serveur enregistre toujours à la date du jour : les autres dates sont en lecture seule.
  const [aujourdhui, setAujourdhui] = useState(localToday())
  const lectureSeule = date !== aujourdhui

  useEffect(() => {
    let actif = true
    getClasses()
      .then((r) => { if (actif) setClassesList(r?.data || []) })
      .catch((err) => {
        if (!actif) return
        console.error('Erreur classes :', err)
        setClassesError(apiErrorMessage(err, 'Impossible de charger les classes.'))
      })
    return () => { actif = false }
  }, [essai])

  // Recharge les classes et les élèves.
  const reessayer = () => { setClassesError(''); setEssai((n) => n + 1) }

  useEffect(() => {
    cleCourante.current = cle
    if (!cle) return
    const terminer = (eleves, error) => {
      if (cleCourante.current !== cle) return
      setRows(Object.fromEntries(eleves.map((e) => [
        e.id_eleve,
        e.statut_actuel ? { statut: e.statut_actuel, status: 'locked' } : { statut: null, status: 'idle' },
      ])))
      setCharge({ cle, eleves, error })
    }
    getRoster({ classeId: classe, date })
      .then((res) => terminer(res?.data || [], ''))
      .catch((err) => {
        console.error('Erreur roster :', err)
        terminer([], apiErrorMessage(err, 'Impossible de charger la liste des élèves.'))
      })
  }, [cle, classe, date])

  // Cartes posées sur le lecteur pendant que la page est ouverte. Une ligne en cours
  // d'enregistrement, ou enregistrée ici, n'est pas modifiée.
  useActualisation(async () => {
    const statuts = await getDayStatuses({ classeId: classe, date })
    if (cleCourante.current !== cle) return
    setRows((p) => {
      const nouveaux = Object.entries(statuts).filter(([id, statut]) => (
        ['idle', 'error'].includes(p[id]?.status) || (p[id]?.status === 'locked' && p[id].statut !== statut)
      ))
      if (nouveaux.length === 0) return p
      return { ...p, ...Object.fromEntries(nouveaux.map(([id, statut]) => [id, { statut, status: 'locked' }])) }
    })
  }, !lectureSeule && roster.length > 0)

  const mark = async (eleve, statut) => {
    const id = eleve.id_eleve
    if (['locked', 'saving', 'saved'].includes(rows[id]?.status)) return
    // Page restée ouverte après minuit : ne rien enregistrer sur le mauvais jour.
    if (date !== localToday()) { setAujourdhui(localToday()); return }

    const setRow = (row) => {
      if (cleCourante.current === cle) setRows((p) => ({ ...p, [id]: row }))
    }
    setRow({ statut, status: 'saving' })
    try {
      const res = await createAttendance({
        id_eleve: id,
        statut,
        date,
        nom_eleve_snapshot: fullName(eleve),
        classe_snapshot: classesList.find((c) => String(c.id_classe) === classe)?.nom_classe,
      })
      // Après l'heure limite, le serveur transforme « présent » en « retard ».
      const enregistre = res?.data?.statut_presence || statut
      const note = statut === 'present' && enregistre === 'retard' ? 'Enregistré en retard' : 'Enregistré'
      setRow({ statut: enregistre, status: 'saved', note })
    } catch (err) {
      if (err.response?.status === 409) {
        // Déjà pointé (ex. par le lecteur) : on affiche ce qui est enregistré, pas ce qui a été cliqué.
        const statuts = await getDayStatuses({ classeId: classe, date }).catch(() => ({}))
        setRow({ statut: statuts[id] || null, status: 'locked' })
      } else {
        setRow({ statut: null, status: 'error', error: apiErrorMessage(err, 'Échec de l’enregistrement.') })
      }
    }
  }

  const pointesCount = Object.values(rows).filter((r) => r.status === 'saved' || r.status === 'locked').length

  return (
    <div className="mx-auto max-w-4xl p-6 md:p-8">
      {/* En-tête */}
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">Suivi des présences</p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">Faire le pointage</h1>
        </div>
        <button type="button" onClick={() => navigate('/presences')}
          className="inline-flex items-center gap-2 rounded-md border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-600 transition hover:bg-slate-50">
          <History size={16} />Voir l'historique
        </button>
      </div>

      {/* Sélection classe + date */}
      <div className="mb-5 flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end">
        <div className="flex flex-1 flex-col gap-1.5">
          <label htmlFor="p-classe" className="text-xs font-medium text-slate-500">Classe</label>
          <select id="p-classe" value={classe} onChange={(e) => setClasse(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/10">
            <option value="">Sélectionner une classe</option>
            {classesList.map((c) => <option key={c.id_classe} value={c.id_classe}>{libelleClasse(c)}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="p-date" className="text-xs font-medium text-slate-500">Date</label>
          <input id="p-date" type="date" value={date} max={aujourdhui} onChange={(e) => e.target.value && setDate(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 outline-none transition focus:border-navy focus:ring-2 focus:ring-navy/10" />
        </div>
        {!erreur && roster.length > 0 && (
          <div className="rounded-md bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
            <span className="font-semibold text-slate-900 tabular-nums">{pointesCount}</span> / {roster.length} pointé{pointesCount > 1 ? 's' : ''}
          </div>
        )}
      </div>

      {lectureSeule && (
        <p role="status" className="mb-5 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-600">
          <Info size={16} className="mt-0.5 shrink-0 text-navy" />
          Consultation seule : le pointage se fait uniquement pour la date du jour.
        </p>
      )}

      {/* Roster */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white shadow-sm">
        {erreur ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center px-6 text-center">
            <AlertCircle className="mb-4 h-11 w-11 text-rose-500" />
            <p className="mb-6 max-w-sm text-sm leading-6 text-slate-500">{erreur}</p>
            <button onClick={reessayer} className="rounded-md bg-navy px-4 py-2.5 text-sm font-medium text-white transition hover:bg-navy-dark">Réessayer</button>
          </div>
        ) : !classe ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center px-6 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400"><Users size={26} strokeWidth={1.6} /></div>
            <h2 className="mb-1 text-base font-semibold text-slate-900">Sélectionnez une classe</h2>
            <p className="max-w-sm text-sm leading-6 text-slate-500">Choisissez une classe ci-dessus pour afficher la liste des élèves à pointer.</p>
          </div>
        ) : loadingRoster ? (
          <div className="divide-y divide-slate-100">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 px-5 py-4">
                <div className="h-10 w-10 animate-pulse rounded-full bg-slate-100" />
                <div className="h-3 w-40 animate-pulse rounded bg-slate-100" />
                <div className="ml-auto h-8 w-52 animate-pulse rounded-md bg-slate-100" />
              </div>
            ))}
          </div>
        ) : roster.length === 0 ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center px-6 text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-slate-400"><Users size={26} strokeWidth={1.6} /></div>
            <h2 className="mb-1 text-base font-semibold text-slate-900">Aucun élève</h2>
            <p className="max-w-sm text-sm leading-6 text-slate-500">Cette classe n'a pas encore d'élèves assignés.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {roster.map((e) => {
              const st = rows[e.id_eleve] || { statut: null, status: 'idle' }
              return (
                <li key={e.id_eleve} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-navy/10 text-sm font-semibold text-navy">{initials(e)}</div>
                    <div className="min-w-0 [overflow-wrap:anywhere]">
                      <p className="text-sm font-semibold text-slate-900">{e.nom} {e.postnom}</p>
                      <p className="text-xs text-slate-500">{e.prenom}</p>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
                    {/* Feedback immédiat */}
                    <div className="text-xs empty:hidden sm:min-w-[92px] sm:max-w-[220px] sm:text-right sm:empty:block" aria-live="polite">
                      {st.status === 'idle' && lectureSeule && <span className="text-slate-500">Non pointé</span>}
                      {st.status === 'saving' && <span className="inline-flex items-center gap-1 text-slate-500"><Loader2 size={13} className="animate-spin" />Enreg.…</span>}
                      {st.status === 'saved' && <span className="inline-flex items-center gap-1 font-medium text-emerald-600"><CheckCircle2 size={14} />{st.note}</span>}
                      {st.status === 'locked' && <span className="inline-flex items-center gap-1 font-medium text-slate-500"><CheckCircle2 size={14} />Déjà pointé</span>}
                      {st.status === 'error' && <span className="inline-flex items-center gap-1 font-medium text-rose-600"><AlertCircle size={14} className="shrink-0" />{st.error}</span>}
                    </div>

                    {/* Boutons statut */}
                    <div className="flex items-center gap-1.5">
                      {STATUTS.map((s) => {
                        const active = st.statut === s.value
                        const disabled = lectureSeule || ['saving', 'saved', 'locked'].includes(st.status)
                        const Icon = s.icon
                        return (
                          <button key={s.value} type="button" onClick={() => mark(e, s.value)} disabled={disabled}
                            aria-pressed={active}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium transition active:scale-[0.97] disabled:cursor-not-allowed ${active ? s.on : `bg-white ${s.off}`} ${disabled && !active ? 'opacity-40' : ''}`}>
                            <Icon size={13} />{s.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}

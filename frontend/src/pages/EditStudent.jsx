import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Loader2 } from 'lucide-react'

import { getStudent, updateStudent } from '../services/studentService'
import { getClasses } from '../services/classeService'
import StudentForm from '../components/forms/StudentForm'
import { apiErrorMessage } from '../utils/apiError'
import { toDateInput } from '../utils/date'
import { validateBirthDate, validatePhoto } from '../utils/studentValidation'

const emptyForm = {
  nom: '', postnom: '', prenom: '',
  sexe: '', dateNaissance: '', adresse: '', photo: null, classe_id: '',
}

export default function EditStudent() {
  const navigate = useNavigate()
  const { id } = useParams()

  const [form, setForm] = useState(emptyForm)
  const [fieldErrors, setFieldErrors] = useState({})
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  const [loading, setLoading] = useState(false)
  const [initialLoading, setInitialLoading] = useState(true)
  const [classes, setClasses] = useState([])

  useEffect(() => {
    getClasses()
      .then((res) => setClasses(res?.data || []))
      .catch((err) => setError(apiErrorMessage(err, 'Impossible de charger les classes.')))
  }, [])

  useEffect(() => {
    const loadStudent = async () => {
      try {
        setInitialLoading(true)
        setError('')
        const response = await getStudent(id)
        const student = response?.data || response
        if (!student) throw new Error('Élève introuvable.')
        setForm({
          nom: student.nom || '',
          postnom: student.postnom || '',
          prenom: student.prenom || '',
          sexe: student.sexe || '',
          dateNaissance: toDateInput(student.date_naissance),
          adresse: student.adresse || '',
          photo: null,
          classe_id: student.classe_id ? String(student.classe_id) : '',
        })
      } catch (err) {
        console.error('Erreur chargement élève :', err)
        setError(apiErrorMessage(err, 'Impossible de charger les informations de l’élève.'))
      } finally {
        setInitialLoading(false)
      }
    }
    if (id) loadStudent()
  }, [id])

  const handleChange = (event) => {
    const { name, value, type, files } = event.target
    setForm((prev) => ({ ...prev, [name]: type === 'file' ? files?.[0] ?? null : value }))
    setFieldErrors((prev) => ({ ...prev, [name]: '' }))
    setError('')
  }

  const validateForm = () => {
    const errors = {}
    if (!form.nom.trim()) errors.nom = 'Le nom est obligatoire.'
    if (!form.postnom.trim()) errors.postnom = 'Le postnom est obligatoire.'
    if (!form.prenom.trim()) errors.prenom = 'Le prénom est obligatoire.'
    if (!form.sexe) errors.sexe = 'Veuillez sélectionner le sexe.'
    const dateError = validateBirthDate(form.dateNaissance)
    if (dateError) errors.dateNaissance = dateError
    if (!form.classe_id) errors.classe_id = 'Veuillez sélectionner la classe de l’élève.'
    if (!form.adresse.trim()) errors.adresse = "L'adresse est obligatoire."
    const photoError = validatePhoto(form.photo)
    if (photoError) errors.photo = photoError
    setFieldErrors(errors)
    return Object.keys(errors).length === 0
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError(''); setSuccess('')
    if (!validateForm()) return
    setLoading(true)
    try {
      const formData = new FormData()
      formData.append('_method', 'PUT')
      formData.append('nom', form.nom.trim())
      formData.append('postnom', form.postnom.trim())
      formData.append('prenom', form.prenom.trim())
      formData.append('sexe', form.sexe)
      formData.append('dateNaissance', form.dateNaissance)
      formData.append('adresse', form.adresse.trim())
      if (form.classe_id) formData.append('classe_id', form.classe_id)
      if (form.photo) formData.append('photo', form.photo)

      const response = await updateStudent(id, formData)
      setSuccess(response?.message || 'Les informations de l’élève ont été mises à jour.')
    } catch (err) {
      console.error('Erreur modification élève :', err)
      if (err.response?.status === 422) {
        const backendErrors = err.response?.data?.errors || {}
        setFieldErrors(Object.fromEntries(
          Object.entries(backendErrors).map(([field, messages]) => [field, [messages].flat()[0]]),
        ))
      }
      setError(apiErrorMessage(err, 'Impossible de modifier l’élève.'))
    } finally {
      setLoading(false)
    }
  }

  const handleCancel = () => navigate('/eleves')

  if (initialLoading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="text-center">
          <Loader2 className="mx-auto mb-3 h-8 w-8 animate-spin text-navy" />
          <p className="text-sm text-slate-500">Chargement des informations de l’élève...</p>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-3xl p-6 md:p-8">
      <div className="mb-6 flex items-center gap-3">
        <button type="button" onClick={handleCancel} aria-label="Retour à la liste"
          className="flex h-9 w-9 items-center justify-center rounded-md border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 hover:text-slate-800">
          <ArrowLeft size={18} />
        </button>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-slate-500">Gestion des élèves</p>
          <h1 className="font-display text-2xl font-bold tracking-tight text-slate-900">Modifier un élève</h1>
        </div>
      </div>

      <StudentForm
        form={form}
        fieldErrors={fieldErrors}
        loading={loading}
        success={success}
        error={error}
        onChange={handleChange}
        onSubmit={handleSubmit}
        onCancel={handleCancel}
        onDismissSuccess={() => setSuccess('')}
        classes={classes}
        successTitle="Élève mis à jour"
        errorTitle="Impossible de modifier l’élève"
        submitLabel="Enregistrer les modifications"
        submittingLabel="Mise à jour..."
      />
    </div>
  )
}

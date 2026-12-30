<?php

namespace App\Http\Requests;

use Carbon\Carbon;
use Carbon\Exceptions\InvalidFormatException;
use Closure;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreAttendanceRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $this->merge([
            'student_id' => $this->input('student_id', $this->input('eleve_id', $this->input('id_eleve'))),
            'status' => $this->input('status', $this->input('statut', $this->input('statut_presence'))),
            'heure' => $this->input('heure', $this->input('time', $this->input('heure_pointage'))),
        ]);
    }

    public function rules(): array
    {
        return [
            'student_id' => ['required', 'integer', Rule::exists('eleves', 'id_eleve')->whereNull('deleted_at')],
            'status' => ['required', 'string', Rule::in(['present', 'absent', 'retard'])],
            'heure' => ['bail', 'nullable', 'string', $this->heureDuJour(...)],
            // Envoyée par l'écran : évite d'enregistrer aujourd'hui une page restée sur hier.
            'date' => ['sometimes', 'nullable', 'date_format:Y-m-d', Rule::in([now()->toDateString()])],
            'remarque' => ['nullable', 'string', 'max:255'],
        ];
    }

    /** Heure facultative : aujourd'hui seulement, et pas plus tard que maintenant. */
    private function heureDuJour(string $attribute, mixed $value, Closure $fail): void
    {
        try {
            $heure = Carbon::parse($value)->setTimezone(config('app.timezone'));
        } catch (InvalidFormatException) {
            $fail('L’heure est illisible (format attendu : AAAA-MM-JJ HH:MM:SS).');

            return;
        }

        if (!$heure->isToday()) {
            $fail('Le pointage se fait uniquement pour la date du jour.');
        } elseif ($heure->gt(now()->addMinutes(5))) {
            $fail('L’heure du pointage ne peut pas être dans le futur.');
        }
    }

    public function messages(): array
    {
        return [
            'student_id.required' => 'L’identifiant de l’élève est obligatoire.',
            'student_id.exists' => 'L’élève sélectionné n’existe pas ou a été supprimé.',
            'date.date_format' => 'La date doit respecter le format AAAA-MM-JJ.',
            'date.in' => 'Le pointage se fait uniquement pour la date du jour.',
            'student_id.integer' => 'L’identifiant de l’élève doit être un nombre entier.',
            'status.required' => 'Le statut de présence est obligatoire.',
            'status.in' => 'Le statut doit être présent, absent ou retard.',
            'heure.string' => 'L’heure doit être une chaîne de caractères valide.',
            'remarque.string' => 'La remarque doit être une chaîne de caractères.',
            'remarque.max' => 'La remarque ne peut pas dépasser 255 caractères.',
        ];
    }
}

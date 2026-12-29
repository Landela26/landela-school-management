<?php

namespace App\Http\Requests;

use App\Models\CarteNfc;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class AssignNfcCardRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $uid = $this->input('nfc_uid', $this->input('uid'));

        if (is_string($uid)) {
            $uid = preg_replace('/[^A-Za-z0-9]/', '', trim($uid)) ?? '';
            $uid = strtoupper($uid);
            $this->merge(['nfc_uid' => $uid]);
        }
    }

    public function rules(): array
    {
        return [
            'student_id' => [
                'required',
                'integer',
                Rule::exists('eleves', 'id_eleve')->where(fn ($query) => $query->whereNull('deleted_at')),
            ],
            'nfc_uid' => [
                'required',
                'string',
                'min:8',
                'max:' . CarteNfc::UID_MAX_LENGTH,
                'regex:/\A[A-F0-9]+\z/',
            ],
        ];
    }

    public function messages(): array
    {
        return [
            'student_id.required' => 'L’identifiant de l’élève est obligatoire.',
            'student_id.integer' => 'L’identifiant de l’élève doit être un entier.',
            'student_id.exists' => 'L’élève sélectionné n’existe pas ou a été supprimé.',
            'nfc_uid.required' => 'L’identifiant NFC est obligatoire.',
            'nfc_uid.string' => 'L’identifiant NFC doit être une chaîne de caractères.',
            'nfc_uid.min' => 'L’identifiant NFC doit contenir au moins 8 caractères hexadécimaux.',
            'nfc_uid.max' => 'L’identifiant NFC ne peut pas dépasser 36 caractères.',
            'nfc_uid.regex' => 'L’identifiant NFC est invalide. Utilisez uniquement des caractères hexadécimaux.',
        ];
    }
}

<?php

namespace App\Http\Requests;

use App\Models\CarteNfc;
use Illuminate\Foundation\Http\FormRequest;

class StoreNfcScanRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $uid = $this->input('uid', $this->input('badge_uid'));

        $this->merge([
            'uid' => is_string($uid) ? CarteNfc::normaliserUid($uid) : $uid,
        ]);
    }

    public function rules(): array
    {
        return [
            'uid' => ['required', 'string', 'max:255'],
            'remarque' => ['nullable', 'string', 'max:255'],
        ];
    }

    public function messages(): array
    {
        return [
            'uid.required' => 'Le UID du badge est obligatoire.',
            'uid.string' => 'Le UID du badge doit être une chaîne de caractères.',
            'uid.max' => 'Le UID du badge ne peut pas dépasser 255 caractères.',
            'remarque.string' => 'La remarque doit être une chaîne de caractères.',
            'remarque.max' => 'La remarque ne peut pas dépasser 255 caractères.',
        ];
    }
}

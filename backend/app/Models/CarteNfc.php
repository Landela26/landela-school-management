<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class CarteNfc extends Model
{
    use HasFactory;

    /** Longueur de la colonne `uid` (char(36)). */
    public const UID_MAX_LENGTH = 36;

    /** Des paires de chiffres hexadécimaux : un UID est une suite d'octets. */
    public const UID_PATTERN = '/\A(?:[A-F0-9]{2})+\z/';

    /** Retire les seuls séparateurs habituels : une faute de frappe doit rester visible. */
    public static function normaliserUid(string $uid): string
    {
        return strtoupper(preg_replace('/[\s:.\-]/', '', $uid) ?? '');
    }

    protected $table = 'cartes_nfc';

    public $timestamps = false;

    protected $fillable = [
        'uid',
        'numero_carte',
        'statut',
        'date_creation',
    ];

    protected $casts = [
        'date_creation' => 'datetime',
    ];

    /**
     * Historique des attributions.
     */
    public function attributions(): HasMany
    {
        return $this->hasMany(
            AttributionCarte::class,
            'id_carte',
            'id'
        );
    }
}

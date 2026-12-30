<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use App\Support\Texte;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Eleve extends Model
{
    use HasFactory, SoftDeletes;

    /** Âge accepté : de la maternelle à 100 ans (mêmes bornes que le front). */
    public const AGE_MINIMUM = 4;

    public const AGE_MAXIMUM = 100;

    protected $table = 'eleves';

    protected $primaryKey = 'id_eleve';

    public $timestamps = false;

    protected $fillable = [
        'matricule',
        'classe_id',
        'nom',
        'postnom',
        'prenom',
        'sexe',
        'date_naissance',
        'adresse',
        'photo',
        'statut',
        'date_creation',
    ];

    public function classe(): BelongsTo
    {
        return $this->belongsTo(
            Classe::class,
            'classe_id',
            'id_classe'
        );
    }

    protected $casts = [
        'date_naissance' => 'date:Y-m-d',
        'date_creation' => 'datetime',
        'deleted_at' => 'datetime',
    ];

    /**
     * Inscriptions.
     */
    public function inscriptions(): HasMany
    {
        return $this->hasMany(
            Inscription::class,
            'id_eleve',
            'id_eleve'
        );
    }

    /**
     * Tuteurs légaux.
     */
    public function tuteurs(): BelongsToMany
    {
        return $this->belongsToMany(
            TuteurLegal::class,
            'eleve_tuteur',
            'id_eleve',
            'id_tuteur',
            'id_eleve',
            'id_tuteur'
        )->withPivot([
            'relation',
            'contact_urgence',
        ]);
    }

    /**
     * Attributions de cartes.
     */
    public function attributionsCartes(): HasMany
    {
        return $this->hasMany(
            AttributionCarte::class,
            'id_eleve',
            'id_eleve'
        );
    }

    /** Identité comparable : sans accents, casse ni espaces en trop. */
    public static function cleIdentite(?string $nom, ?string $postnom, ?string $prenom): string
    {
        return implode('|', array_map(Texte::normaliser(...), [$nom, $postnom, $prenom]));
    }

    /** Élève (hors corbeille) de même nom, postnom, prénom et date de naissance. */
    public static function homonyme(
        ?string $nom,
        ?string $postnom,
        ?string $prenom,
        string $dateNaissance,
        ?int $saufId = null
    ): ?self {
        $identite = self::cleIdentite($nom, $postnom, $prenom);

        return self::with('classe')
            ->whereDate('date_naissance', $dateNaissance)
            ->when($saufId, fn($requete) => $requete->whereKeyNot($saufId))
            ->get()
            ->first(fn(self $eleve) => self::cleIdentite($eleve->nom, $eleve->postnom, $eleve->prenom) === $identite);
    }
}

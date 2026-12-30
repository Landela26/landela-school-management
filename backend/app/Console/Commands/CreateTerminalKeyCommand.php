<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Models\Utilisateur;
use App\Support\TerminalKeys;
use Illuminate\Console\Command;

class CreateTerminalKeyCommand extends Command
{
    private const MAX_NAME_LENGTH = 100;

    protected $signature = 'terminals:create-key
        {nom : Nom du terminal, par exemple "portail"}
        {--compte=admin : Nom d’utilisateur ou e-mail du compte qui porte la clé}';

    protected $description = 'Crée la clé d’accès d’un terminal de pointage, limitée au pointage.';

    public function handle(): int
    {
        $nom = trim((string) $this->argument('nom'));

        if ($nom === '' || mb_strlen($nom) > self::MAX_NAME_LENGTH) {
            $this->error(sprintf('Le nom du terminal doit contenir de 1 à %d caractères.', self::MAX_NAME_LENGTH));

            return self::FAILURE;
        }

        if (TerminalKeys::for($nom)->isNotEmpty()) {
            $this->error('Ce terminal a déjà une clé. Pour la remplacer, révoquez-la d’abord : terminals:revoke-key');

            return self::FAILURE;
        }

        $compte = (string) $this->option('compte');
        $utilisateur = Utilisateur::query()
            ->where('username', $compte)
            ->orWhere('email', $compte)
            ->first();

        if (!$utilisateur?->actif) {
            $this->error(sprintf(
                'Compte « %s » introuvable ou désactivé. Indiquez un compte actif avec --compte.',
                $compte
            ));

            return self::FAILURE;
        }

        $cle = TerminalKeys::create($utilisateur, $nom);

        $this->info(sprintf('Clé du terminal « %s », à copier maintenant (elle ne sera plus affichée) :', $nom));
        $this->line($cle);

        return self::SUCCESS;
    }
}

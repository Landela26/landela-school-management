<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Support\TerminalKeys;
use Illuminate\Console\Command;

class RevokeTerminalKeyCommand extends Command
{
    protected $signature = 'terminals:revoke-key
        {nom : Nom du terminal dont la clé est à révoquer}';

    protected $description = 'Révoque la clé d’accès d’un terminal de pointage.';

    public function handle(): int
    {
        $nom = trim((string) $this->argument('nom'));

        $cles = TerminalKeys::for($nom);

        if ($cles->isEmpty()) {
            $noms = TerminalKeys::names();

            $this->error(sprintf('Aucune clé pour le terminal « %s ».', $nom));
            $this->line($noms === []
                ? 'Aucun terminal n’a de clé.'
                : 'Terminaux enregistrés : ' . implode(', ', $noms));

            return self::FAILURE;
        }

        $cles->each->delete();

        $this->info(sprintf('Clé du terminal « %s » révoquée.', $nom));

        return self::SUCCESS;
    }
}

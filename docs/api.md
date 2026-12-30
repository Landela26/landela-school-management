# Documentation de l’API Landela

Cette documentation décrit les routes présentes dans `backend/routes/api.php`, les champs acceptés par leurs validations et les structures de réponse produites par les contrôleurs. Les exemples sont illustratifs : les identifiants, dates et valeurs dépendent des données de la base.

Le guide détaillé de suppression et de réintégration des élèves est dans [student-deletion-api.md](./student-deletion-api.md).

## 1. Informations générales

- Base locale par défaut : `http://localhost:8000/api`
- Le préfixe `/api` est ajouté par Laravel.
- Les réponses sont en JSON. Envoyer `Accept: application/json` pour demander explicitement ce format.
- Les requêtes JSON doivent envoyer `Content-Type: application/json`.
- L’authentification passe par les cookies de session Laravel/Sanctum.
- Les routes protégées requièrent un utilisateur authentifié. Certaines routes exigent aussi un rôle administrateur, précisé dans leur section.

### Contrat commun d’erreur

Les erreurs de validation Laravel renvoient `422 Unprocessable Entity` :

```json
{
  "success": false,
  "message": "Les données fournies sont invalides.",
  "errors": {
    "email": [
      "L’adresse email n’est pas valide."
    ]
  }
}
```

`errors` est un objet indexé par nom de champ. Une propriété peut contenir un ou plusieurs messages. L’endpoint de connexion est une exception : il renvoie la première erreur de chaque champ sous forme de chaîne.

Une session absente ou invalide sur une route protégée renvoie `401` :

```json
{
  "success": false,
  "message": "Utilisateur non authentifié."
}
```

Les erreurs métier produites par les contrôleurs ont généralement `success: false` et `message`. Elles peuvent ne pas avoir de clé `data` ou `errors`.

### Pagination

Les réponses paginées ont cette structure :

```json
{
  "success": true,
  "message": "…",
  "data": [],
  "pagination": {
    "page_courante": 1,
    "derniere_page": 1,
    "par_page": 20,
    "total": 0,
    "de": null,
    "a": null
  }
}
```

`de` et `a` sont `null` lorsque la liste est vide. Les valeurs renvoyées et le traitement d’une page hors limites sont décrits avec chaque endpoint, car ils ne sont pas entièrement uniformes.

## 2. Authentification et session

### Initialiser la session web (SPA)

Avant la connexion depuis le frontend, demander le cookie CSRF :

```http
GET http://localhost:8000/sanctum/csrf-cookie
```

Conserver les cookies de session et CSRF, puis envoyer le cookie et l’en-tête `X-XSRF-TOKEN` pour les requêtes mutatives, notamment depuis une SPA sur un autre port/origine. Le frontend utilise `withCredentials` et `withXSRFToken`.

#### Protection CSRF

Une requête est traitée comme venant du frontend lorsque son en-tête `Origin` ou `Referer` correspond à un domaine de `SANCTUM_STATEFUL_DOMAINS`. Elle utilise alors la session, et toute requête mutative (`POST`, `PUT`, `DELETE`) sans jeton CSRF valide reçoit `419`. En production, ajouter le domaine du frontend à `SANCTUM_STATEFUL_DOMAINS`.

Les autres clients (terminal de pointage, scripts) s’authentifient avec un jeton `Authorization: Bearer <jeton>`, sans session ni CSRF. Sans origine autorisée, aucune session n’est ouverte : `POST /auth/login` répond `403`.

Pour tester la session avec Postman, ajouter l’en-tête `Origin: http://localhost:5173` et recopier le cookie `XSRF-TOKEN` (décodé) dans `X-XSRF-TOKEN`.

#### Comptes désactivés

Un compte avec `actif = false` ne peut pas se connecter (`403`). Une session ou un jeton déjà ouvert est refusé sur toutes les routes protégées (`401`). Message : `"Ce compte est désactivé. Contactez l’administrateur."`.

#### Clé d’un terminal de pointage

Un terminal a sa propre clé, un jeton Sanctum limité à la capacité `nfc:scan`. Elle ouvre seulement :

- `POST /nfc/scan` ;
- `GET /nfc/cards`.

Toutes les autres routes protégées lui répondent `403` :

```json
{
  "success": false,
  "message": "Cette clé d’accès est limitée au pointage."
}
```

Les sessions du front et les jetons sans restriction ne sont pas concernés. La clé se crée et se révoque sur le serveur, depuis `backend` :

```bash
php artisan terminals:create-key portail
php artisan terminals:revoke-key portail
```

`portail` est le nom du terminal (100 caractères au plus, majuscules et minuscules confondues), et un terminal n’a qu’une clé à la fois. Elle est rattachée au compte `admin`, ou à celui donné par `--compte=` (nom d’utilisateur ou e-mail), sans en recevoir les droits. Elle n’expire pas et n’est affichée qu’à la création. Une clé révoquée, ou rattachée à un compte désactivé, reçoit `401`.

### `POST /auth/login`

Requête :

```json
{
  "email": "admin@example.test",
  "password": "mot-de-passe"
}
```

| Champ | Type | Obligatoire | Règles |
| --- | --- | --- | --- |
| `email` | string | oui | Adresse e-mail valide |
| `password` | string | oui | Chaîne |

Réponse `200` :

```json
{
  "success": true,
  "message": "Connexion réussie.",
  "data": {
    "user": {
      "id_utilisateur": 1,
      "username": "admin",
      "email": "admin@example.test",
      "role": "admin"
    }
  }
}
```

Identifiants incorrects : `401`, `{"success":false,"message":"Email ou mot de passe incorrect."}`. Une validation incorrecte renvoie `422` et des erreurs indexées par champ en chaînes, par exemple `"email": "L’adresse email est obligatoire."`.

Autres refus :

- `403` : compte désactivé (indiqué seulement si le mot de passe est correct), ou requête sans origine autorisée.
- `419` : jeton CSRF absent ou expiré.
- `429` : trop de tentatives. Au maximum 5 essais ratés par minute pour un même e-mail et une même adresse IP, et 20 par adresse IP. L’en-tête `Retry-After` donne le délai en secondes.

### `GET /auth/me`

Retourne l’utilisateur connecté. Réponse `200` :

```json
{
  "success": true,
  "message": "Informations de l’utilisateur récupérées avec succès.",
  "data": {
    "id_utilisateur": 1,
    "username": "admin",
    "email": "admin@example.test",
    "role": "admin",
    "actif": true
  }
}
```

### `POST /auth/logout`

Aucun corps requis. Invalide la session et renouvelle le jeton CSRF. Réponse `200` :

```json
{
  "success": true,
  "message": "Déconnexion réussie."
}
```

## 3. Tableau de bord

### `GET /dashboard`

Authentification requise. Aucun paramètre ni corps.

Réponse `200` :

```json
{
  "success": true,
  "message": "Données du tableau de bord récupérées avec succès.",
  "data": {
    "indicateurs_generaux": {
      "total_eleves": 120,
      "eleves_actifs": 115,
      "taux_assiduite": 82
    },
    "pointage_du_jour": {
      "presents": 90,
      "retards": 5,
      "absents": 2
    },
    "pointage_par_classe": [
      {
        "id_classe": 3,
        "nom_classe": "6ème A",
        "total_eleves": 35,
        "eleves_pointes": 30
      }
    ]
  }
}
```

`taux_assiduite` est un entier arrondi : élèves actifs pointés `present` ou `retard` aujourd’hui, sur le nombre d’élèves actifs. `pointage_par_classe` compte les élèves actifs de chaque classe (champ `classe_id`) et ceux d’entre eux qui sont pointés aujourd’hui. Les élèves supprimés ne sont pas comptés. « Aujourd’hui » suit le fuseau de l’école (`APP_TIMEZONE`). Une erreur interne renvoie `500` avec `success: false`, un message générique et `data: null`.

## 4. Élèves

`GET /students` accepte `classe_id` pour ne renvoyer que les élèves d’une classe, en plus des autres filtres.

`photo` est un chemin relatif (`eleves/…`), servi sous `/storage/`. Sur chaque installation, lancer une fois `php artisan storage:link` dans `backend`, sinon les photos renvoient `404`.

L’ajout et la modification sont réservés aux rôles `admin` et `super_admin`, comme la création, la modification et la suppression des classes (`403` sinon).

Un élève avec le même `nom`, `postnom`, `prenom` et la même date de naissance est refusé (`422` sur `nom`), sans tenir compte de la casse, des accents ni des espaces. La modification applique les mêmes contrôles ; le doublon n’y est vérifié que si le nom ou la date de naissance change. Une photo remplacée est supprimée du disque.

Toutes les routes élèves exigent une authentification. Les opérations F12 de suppression, liste des supprimés et restauration sont en plus réservées aux rôles `admin` et `super_admin`.

### Champs d’un élève

Les noms de champs du corps d’écriture et ceux du modèle en réponse diffèrent pour la date :

| Champ de requête | Type | Règles |
| --- | --- | --- |
| `matricule` | string ou `null` | Facultatif, maximum 50 caractères, unique (élèves de la corbeille compris) |
| `classe_id` | entier ou `null` | Facultatif; la classe doit exister et ne pas être supprimée |
| `nom` | string | Obligatoire, maximum 255 caractères |
| `postnom` | string | Obligatoire, maximum 255 caractères |
| `prenom` | string | Obligatoire, maximum 50 caractères |
| `sexe` | string | Obligatoire, `M` ou `F` |
| `dateNaissance` | date | Obligatoire, `AAAA-MM-JJ`, âge de 4 à 100 ans |
| `adresse` | string | Obligatoire, maximum 255 caractères |
| `photo` | fichier image | Facultatif, JPG/JPEG/PNG/WEBP, maximum 2 Mo |

La réponse sérialisée du modèle utilise notamment `id_eleve`, `classe_id`, `date_naissance`, `date_creation`, `deleted_at` et `photo`. La photo est stockée sur le disque public sous `eleves/…`. Une valeur `classe_id` vide peut être envoyée comme `null`.

### `GET /students`

Paramètres query disponibles :

| Paramètre | Règle de recherche |
| --- | --- |
| `search` | Recherche partielle sur nom, postnom, prénom et matricule |
| `nom` | Alias de secours de `search` si `search` n’est pas fourni |
| `postnom` | Recherche partielle |
| `prenom` | Recherche partielle |
| `matricule` | Recherche partielle |
| `sexe` | Correspondance exacte |
| `dateNaissance` | Correspondance sur la date de naissance |
| `adresse` | Recherche partielle |
| `statut` | Correspondance exacte |
| `page` | Page demandée, minimum effectif `1` |
| `per_page` | Nombre par page, défaut `20`, borné de `1` à `100` |

`search` découpe le texte en termes : chaque terme doit correspondre à au moins un des quatre champs de recherche. L’ordre est `id_eleve` décroissant. Les élèves supprimés logiquement sont omis. Une page demandée au-delà de la dernière page est ramenée à la dernière page. Les paramètres de filtre ne font pas l’objet d’une validation dédiée.

Réponse `200` : enveloppe paginée `success`, `message`, `data` (élèves avec la relation `classe`) et `pagination`. Une liste vide reste `200`, avec `data: []`, `total: 0`, et `de`/`a` à `null`.

### `POST /students`

Crée un élève actif. Envoyer les mêmes champs requis que le tableau ci-dessus.

Avec photo, utiliser `multipart/form-data`. Sans photo, JSON est possible. Exemple JSON :

```json
{
  "matricule": "ELV00042",
  "classe_id": 3,
  "nom": "Exemple",
  "postnom": "Test",
  "prenom": "Amina",
  "sexe": "F",
  "dateNaissance": "2014-05-12",
  "adresse": "Kinshasa"
}
```

Le champ facultatif `nfc_uid` permet d’attribuer une carte pendant la création :

| Champ | Type | Obligatoire | Règles |
| --- | --- | --- | --- |
| `nfc_uid` | string ou `null` | non | 8 à 36 caractères hexadécimaux après normalisation |

Les séparateurs (espaces, `:`, `-`, `.`) sont supprimés, puis les lettres sont converties en majuscules. Le résultat doit contenir uniquement des caractères hexadécimaux, en nombre pair ; tout autre caractère est refusé. La carte et l’attribution sont créées dans la même opération que l’élève. Si l’UID est déjà attribué à un autre élève, la réponse est `409` et la création de l’élève est annulée. Une valeur invalide renvoie `422`.

Exemple de valeur à ajouter au corps JSON ci-dessus :

```json
{
  "nfc_uid": "04a1-b2c3-d4e5"
}
```

Réponse `201` :

```json
{
  "success": true,
  "message": "Élève créé avec succès.",
  "data": {
    "id_eleve": 42,
    "matricule": "ELV00042",
    "classe_id": 3,
    "nom": "Exemple",
    "postnom": "Test",
    "prenom": "Amina",
    "sexe": "F",
    "date_naissance": "2014-05-12",
    "adresse": "Kinshasa",
    "photo": null,
    "statut": "actif",
    "date_creation": "2026-10-14T12:00:00.000000Z",
    "deleted_at": null,
    "attributions_cartes": []
  }
}
```

Quand `nfc_uid` est fourni, `attributions_cartes` contient l’attribution créée, avec la relation `carte` et ses champs `id`, `uid`, `numero_carte`, `statut` et `date_creation`. Les autres champs de l’élève restent identiques à la réponse précédente.

### `GET /students/{id}`

Retourne l’élève actif correspondant à `id_eleve`. Réponse `200` : `{"success":true,"message":"Élève récupéré avec succès.","data":{…élève…}}`. Élève inexistant ou supprimé : `404`, `{"success":false,"message":"Élève non trouvé."}`.

### `PUT /students/{id}` — mettre à jour

Les règles de champs sont les mêmes que pour la création, sauf `matricule` peut conserver le matricule de cet élève. Dans la validation, les champs principaux (`nom`, `postnom`, `prenom`, `sexe`, `dateNaissance`, `adresse`) restent obligatoires : ce n’est donc pas une mise à jour partielle de ces propriétés. `classe_id` et `matricule` peuvent être omis ou mis à `null`.

Pour un corps JSON, envoyer `PUT /students/{id}`. Pour une photo `multipart/form-data`, PHP ne parse pas toujours le corps d’un PUT : utiliser `POST /students/{id}` avec `_method=PUT` dans le formulaire multipart. Exemple :

```text
_method=PUT
nom=Exemple
postnom=Test
prenom=Amina
sexe=F
dateNaissance=2014-05-12
adresse=Kinshasa
classe_id=3
```

Réponse `200` : `{"success":true,"message":"Élève modifié avec succès.","data":{…élève…}}`. ID inexistant/supprimé : `404`.

### F12 : suppression logique, liste et restauration

| Méthode | Route | Description |
| --- | --- | --- |
| `DELETE` | `/students/{id}` | Soft-delete d’un élève |
| `GET` | `/students/deleted` | Liste des élèves supprimés encore réintégrables |
| `POST` | `/students/{id}/restore` | Restaure l’élève; corps vide |

Les réponses complètes, les codes `404`, `409`, `410`, la pagination et le délai de grâce configurable sont décrits dans [student-deletion-api.md](./student-deletion-api.md). Les trois opérations sont limitées à `admin` et `super_admin`.

**Carte NFC d’un élève supprimé.** Elle ne permet plus de pointer. Elle lui reste réservée : la réintégration la lui rend. Si un administrateur l’attribue entre-temps à un autre élève, l’ancienne attribution est close et l’élève reviendra sans carte. La suppression définitive (purge) libère la carte et efface la photo.

La réintégration est refusée (`409`) si un élève avec le même nom et la même date de naissance a été ajouté depuis.

## 5. Classes

### Règles des classes

- `code_classe` doit être unique, sans tenir compte de la casse, des accents ni des espaces. Le couple `nom_classe` + `annee_scolaire` aussi. Doublon : `422` avec l’erreur sur le champ.
- `annee_scolaire` : deux années qui se suivent (`2025-2026`).
- Les classes supprimées sont ignorées : leur code peut être réutilisé.
- `DELETE /classes/{id}` d’une classe qui a des élèves : `409`, `"Cette classe a encore N élève(s). Changez-les de classe avant de la supprimer."`. Les élèves de la corbeille ne bloquent pas ; ils sont retirés de la classe.

Toutes les routes exigent une authentification. Aucun contrôle de rôle particulier n’est fait dans ces contrôleurs.

### Champs de création

| Champ | Type | Règles |
| --- | --- | --- |
| `code_classe` | string | Obligatoire, maximum 255 caractères |
| `id_enseignant` | entier | Obligatoire; doit référencer un personnel avec `estEnseignant=true` |
| `nom_classe` | string | Obligatoire, maximum 255 caractères |
| `niveau` | string | Obligatoire, maximum 50 caractères |
| `annee_scolaire` | string | Obligatoire, format `YYYY-YYYY` (ex. `2026-2027`) |
| `id_classe_parent` | entier ou `null` | Facultatif; si fourni, la classe parent doit exister |

### `GET /classes`

Retourne toutes les classes non supprimées, avec la relation `enseignant`. Réponse `200` :

```json
{
  "success": true,
  "data": [
    {
      "id_classe": 3,
      "code_classe": "6A-2026",
      "id_enseignant": 5,
      "nom_classe": "6ème A",
      "niveau": "6ème",
      "annee_scolaire": "2026-2027",
      "id_classe_parent": null,
      "statut": "active",
      "enseignant": {
        "id_personnel": 5,
        "nom": "Exemple"
      }
    }
  ]
}
```

La liste n’est pas paginée.

### `GET /classes/{id}`

Réponse `200` : `{"success":true,"data":{…classe avec enseignant…}}`. Classe inconnue ou supprimée : `404`, `{"success":false,"message":"Classe non trouvée."}`.

### `POST /classes`

Corps : les champs de création ci-dessus. `statut` est créé à `active` et `date_creation` est généré par le serveur; ne pas les fournir.

Réponse `201` :

```json
{
  "success": true,
  "message": "Classe créée avec succès.",
  "data": {
    "id_classe": 3,
    "code_classe": "6A-2026",
    "id_enseignant": 5,
    "nom_classe": "6ème A",
    "niveau": "6ème",
    "annee_scolaire": "2026-2027",
    "id_classe_parent": null,
    "statut": "active"
  }
}
```

### `PUT /classes/{id}`

Mise à jour partielle permise. Chaque propriété fournie devient obligatoire et doit respecter les règles de création. Champs supplémentaires acceptés en mise à jour :

- `statut` : `active`, `fusionnee` ou `supprimee`.
- `id_classe_parent` peut être `null`, mais ne peut pas désigner la classe elle-même.

Réponse `200` : `{"success":true,"message":"Classe modifiée avec succès.","data":{…classe…}}`. Classe inconnue : `404`.

### `DELETE /classes/{id}`

Effectue une suppression logique (le modèle utilise `SoftDeletes`). Réponse `200` :

```json
{
  "success": true,
  "message": "Classe supprimée avec succès."
}
```

Classe inconnue ou déjà supprimée : `404`.

## 6. Présences et pointages NFC

Toutes les routes exigent une authentification. Les statuts possibles sont `present`, `absent`, `retard`.

### `GET /attendances`

Paramètres query :

| Paramètre | Type | Validation |
| --- | --- | --- |
| `date` | date | `YYYY-MM-DD` |
| `class_id` | entier | ID existant dans `classes` |
| `classe` | string | Nom exact d’une classe existante |
| `statut` | string | `present`, `absent` ou `retard` |
| `id_eleve` | entier | historique d’un seul élève |
| `page` | entier | minimum `1`, défaut `1` |
| `per_page` | entier | de `1` à `100`, défaut `20` |

`class_id` est préférable à `classe`. Si les deux sont fournis, le filtre par ID est utilisé. Le résultat est trié par date/heure puis ID décroissants. Une page au-delà de la dernière renvoie la dernière.

Les filtres de classe portent sur la classe **actuelle** de l’élève (élèves supprimés compris), alors que `classe_snapshot` est celle du jour du pointage. `date`, `heure` et `date_heure` sont à l’heure de l’école (`APP_TIMEZONE`).

Réponse `200` :

```json
{
  "success": true,
  "message": "Historique des présences récupéré avec succès.",
  "data": [
    {
      "id_presence": 8,
      "id_eleve": 42,
      "nom_eleve_snapshot": "Exemple Test Amina",
      "classe_snapshot": "6ème A",
      "statut_presence": "present",
      "date_heure": "2026-10-14T07:45:00+00:00",
      "source_pointage": "manuel",
      "id": 8,
      "eleve_id": 42,
      "eleve": "Exemple Test Amina",
      "date": "2026-10-14",
      "heure": "07:45:00",
      "statut": "present",
      "classe_id": 3,
      "classe": "6ème A",
      "source": "manuel",
      "remarque": null
    }
  ],
  "pagination": {
    "page_courante": 1,
    "derniere_page": 1,
    "par_page": 20,
    "total": 1,
    "de": 1,
    "a": 1
  }
}
```

Les clés doublées (`id`/`id_presence`, `statut`/`statut_presence`, etc.) sont présentes dans la réponse actuelle pour compatibilité. Une liste vide renvoie `200`, `data: []` et une pagination avec `total: 0`, `de: null`, `a: null`.

### `POST /attendances` — pointage manuel

Corps JSON :

```json
{
  "student_id": 42,
  "status": "present",
  "heure": "2026-10-14 07:45:00",
  "remarque": "Arrivé à l'entrée principale"
}
```

| Champ canonique | Type | Obligatoire | Aliases acceptés |
| --- | --- | --- | --- |
| `student_id` | entier d’élève existant | oui | `eleve_id`, `id_eleve` |
| `status` | string | oui | `statut`, `statut_presence` |
| `heure` | string | non | `time`, `heure_pointage` |
| `date` | `AAAA-MM-JJ` | non | — |
| `remarque` | string ou `null` | non | — |

`remarque` ne peut dépasser 255 caractères. Si `heure` est omise, la date/heure du serveur est utilisée. Le format recommandé est `YYYY-MM-DD HH:mm:ss`. Un seul pointage par élève et par jour est permis.

Le pointage ne se fait que pour la date du jour (fuseau de l’école) : `date`, si elle est envoyée, doit être celle d’aujourd’hui ; `heure` doit être d’aujourd’hui et pas plus de 5 minutes dans le futur. Sinon : `422`.

Si `status` est `present`, l’heure de seuil `late_after` des paramètres d’établissement s’applique : à partir de cette heure incluse, le statut enregistré devient `retard`. `absent` et `retard` restent inchangés.

Réponse `201` : `{"success":true,"message":"Présence enregistrée avec succès.","data":{…présence…,"attribution":{…}|null}}`. Le modèle de présence comporte notamment `id_presence`, `id_attribution`, `id_eleve`, `date_heure`, `statut_presence`, `nom_eleve_snapshot`, `classe_snapshot`, `source_pointage`, `snapshot` et `remarque`.

Erreurs : `422` si l’élève n’existe pas ou a été supprimé, ou si la date ou l’heure est refusée; `409` si l’élève a déjà un pointage ce jour-là.

### `GET /nfc/cards`

Renvoie toutes les cartes NFC enregistrées, quel que soit leur statut. La liste est triée par `id` croissant et n’est pas paginée. Aucun paramètre ni corps n’est requis.

Réponse `200` :

```json
{
  "success": true,
  "message": "Liste des cartes NFC récupérée avec succès.",
  "data": [
    {
      "id": 9,
      "uid": "04A1B2C3",
      "numero": "CARD-009",
      "statut": "actif"
    }
  ]
}
```

Chaque élément expose `id` (identifiant de la carte), `uid` (UID enregistré), `numero` (numéro de carte) et `statut` (`actif` ou `inactif`). Si aucune carte n’existe, l’API renvoie `200` avec `data: []`. Cette route requiert une session authentifiée ou un jeton (y compris la clé d’un terminal) ; elle n’est pas réservée aux administrateurs.

### `GET /nfc/cards/{uid}/verify`

Vérifie si l’UID identifie une carte utilisable. Encodez le `uid` dans l’URL si nécessaire. Aucun corps n’est attendu.

Réponse `200` :

```json
{
  "success": true,
  "message": "Vérification de la carte NFC effectuée.",
  "data": true
}
```

`data` vaut `true` uniquement si la carte existe, a le statut `actif` et possède une attribution active liée à un élève actif et non supprimé. Pour un UID inconnu, une carte inactive ou une attribution non valide, la réponse reste `200` avec `data: false` (pas de `404`). Cette route requiert une session authentifiée; elle n’est pas réservée aux administrateurs.

Exemple pour une carte invalide ou inactive :

```json
{
  "success": true,
  "message": "Vérification de la carte NFC effectuée.",
  "data": false
}
```

### `POST /nfc/assign`

Attribue une carte à un élève ou remplace sa carte actuelle. Réservée aux rôles `admin` et `super_admin`. La requête utilise `Content-Type: application/json`.

Corps JSON :

```json
{
  "student_id": 42,
  "nfc_uid": "04A1B2C3D4E5"
}
```

| Champ | Type | Obligatoire | Règles |
| --- | --- | --- | --- |
| `student_id` | entier | oui | Identifiant d’un élève existant et non supprimé logiquement |
| `nfc_uid` | string | oui | 8 à 36 caractères hexadécimaux après normalisation; alias accepté : `uid` |

Avant validation, les séparateurs (espaces, `-`, `:`, `.`) sont supprimés et les lettres sont converties en majuscules. L’UID normalisé doit contenir uniquement les caractères `0–9` et `A–F`, en nombre pair ; tout autre caractère est refusé. `/nfc/scan` et `/nfc/cards/{uid}/verify` appliquent la même normalisation. Une carte attribuée à un membre du personnel est refusée (`409`). Exemple : `04a1-b2c3-d4e5` devient `04A1B2C3D4E5`.

#### Première attribution — réponse `201`

```json
{
  "success": true,
  "message": "Carte NFC attribuée avec succès.",
  "data": {
    "student_id": 42,
    "nfc_uid": "04A1B2C3D4E5",
    "replaced": false,
    "attribution": {
      "id": 23,
      "id_carte": 9,
      "id_eleve": 42,
      "id_personnel": null,
      "date_attribution": "2026-10-14T12:00:00.000000Z",
      "statut": "actif",
      "date_fin": null,
      "motif_fin": null,
      "carte": {
        "id": 9,
        "uid": "04A1B2C3D4E5",
        "numero_carte": "NFC-04A1B2C3D4E5",
        "statut": "actif",
        "date_creation": "2026-10-14T12:00:00.000000Z"
      },
      "eleve": {
        "id_eleve": 42,
        "matricule": "ELV00042",
        "classe_id": 3,
        "nom": "Exemple",
        "postnom": "Test",
        "prenom": "Amina",
        "sexe": "F",
        "date_naissance": "2014-05-12",
        "adresse": "Kinshasa",
        "photo": null,
        "statut": "actif",
        "date_creation": "2026-10-14T12:00:00.000000Z",
        "deleted_at": null
      }
    }
  }
}
```

`data.attribution` contient l’attribution créée et les objets liés `carte` et `eleve`. Les valeurs ci-dessus sont illustratives.

#### Réattribution et répétition

- Si l’élève possède déjà une attribution active pour une autre carte, l’ancienne attribution passe à `statut: inactif`, reçoit `date_fin` et `motif_fin: "Remplacement de carte NFC"`. La nouvelle attribution est créée et l’API répond `200` avec `replaced: true`.
- Renvoyer le même UID pour le même élève est idempotent : réponse `200`, `replaced: false`, et aucune attribution supplémentaire.
- Si l’UID est déjà attribué à un autre élève, aucune modification n’est faite et l’API répond `409` avec `{"success":false,"message":"Cette carte NFC est déjà attribuée à un autre élève."}`.

Dans les deux cas de succès `200`, la réponse conserve la même structure que `201`; seul le message et la valeur de `data.replaced` changent (`true` pour un remplacement, `false` pour une répétition idempotente).

#### Erreurs

- `401` : session absente ou invalide.
- `403` : utilisateur authentifié dont le rôle n’est pas `admin` ou `super_admin`.
- `404` : l’élève a été supprimé entre la validation et l’opération d’attribution; message : `"L’élève sélectionné n’existe pas ou a été supprimé."`.
- `409` : la carte demandée est déjà attribuée à un autre élève.
- `422` : champ absent/invalide, UID non hexadécimal, ou élève inexistant/déjà supprimé lors de la validation. Le détail est renvoyé dans `errors`, indexé par nom de champ.

Pour obtenir un `409`, envoyez un UID valide qui appartient à une carte déjà attribuée à un autre élève. Un UID manquant, non défini côté client ou invalide échoue d’abord à la validation et renvoie `422`.

### `POST /nfc/scan`

Enregistre un pointage à partir d’un UID NFC. Cette route requiert une session authentifiée ou un jeton (y compris la clé d’un terminal), mais pas un rôle administrateur. Le corps est JSON :

```json
{
  "uid": "04A1B2C3",
  "remarque": null
}
```

| Champ | Type | Obligatoire | Règles |
| --- | --- | --- | --- |
| `uid` | string | oui | UID de la carte; maximum 255 caractères; alias : `badge_uid` |
| `remarque` | string ou `null` | non | Maximum 255 caractères |

**L’heure et le statut sont calculés par le serveur** : l’heure est celle de la réception, le statut `present` ou `retard` selon `late_after`. Les champs `status`, `statut` et `heure` envoyés par un lecteur sont ignorés. L’UID est normalisé comme pour `/nfc/assign` (séparateurs retirés, majuscules). Une carte inconnue, désactivée ou sans élève actif renvoie `404`. Un seul pointage par élève et par jour est permis, même si le premier pointage a été fait avec une autre carte ou manuellement.

Réponse `201` :

```json
{
  "success": true,
  "message": "Pointage NFC enregistré avec succès.",
  "data": {
    "id_presence": 8,
    "id_attribution": 23,
    "id_eleve": 42,
    "date_heure": "2026-10-14T07:45:00.000000Z",
    "statut_presence": "present",
    "nom_eleve_snapshot": "Exemple Test Amina",
    "classe_snapshot": "6ème A",
    "source_pointage": "nfc",
    "snapshot": {
      "nom_eleve": "Exemple Test Amina",
      "classe": "6ème A"
    },
    "remarque": null,
    "attribution": {
      "id": 23,
      "id_carte": 9,
      "id_eleve": 42,
      "id_personnel": null,
      "date_attribution": "2026-10-14T07:40:00.000000Z",
      "statut": "actif",
      "date_fin": null,
      "motif_fin": null
    }
  }
}
```

Le champ `data.attribution` contient l’attribution liée au pointage. Le pointage conserve le statut calculé, l’heure, le nom et la classe au moment du scan.

Erreurs :

- `401` : session absente ou invalide.
- `404` : UID inconnu, carte inactive, ou carte sans attribution active à un élève actif; réponse `{"success":false,"message":"Carte NFC invalide ou inactive."}`.
- `409` : l’élève possède déjà un pointage à la date du pointage; message : `"Cet élève a déjà été pointé aujourd’hui."`.
- `422` : `uid`/`status` manquant ou invalide, ou `remarque` non conforme. Les erreurs sont indexées dans `errors`.

## 7. Paramètres de l’établissement

Les deux routes sont réservées à `admin` et `super_admin`. Un autre rôle reçoit `403` :

```json
{
  "success": false,
  "message": "Accès réservé aux administrateurs."
}
```

### `GET /settings`

Réponse `200` :

```json
{
  "success": true,
  "message": "Paramètres récupérés avec succès.",
  "data": {
    "late_after": "08:00",
    "student_deletion_delay_days": 30
  }
}
```

Valeurs par défaut : `late_after` depuis `ATTENDANCE_LATE_AFTER` (défaut `08:00`) et `student_deletion_delay_days` à `30`.

L’heure limite, la date du jour et les champs `date` et `heure` de l’historique suivent le fuseau de l’école : variable `APP_TIMEZONE`, par défaut `Africa/Kinshasa`. Les champs date-heure ISO indiquent leur fuseau. `date_naissance` est une date simple (`AAAA-MM-JJ`). Le délai de suppression va de `1` à `3650` jours.

### `PUT /settings`

Corps JSON; au moins un des champs doit être renseigné :

```json
{
  "late_after": "08:30",
  "student_deletion_delay_days": 45
}
```

| Champ | Validation |
| --- | --- |
| `late_after` | Format strict `HH:MM` |
| `student_deletion_delay_days` | Entier supérieur ou égal à `1` |

Les deux champs peuvent être envoyés ensemble ou individuellement. Le service ne modifie que les champs validés reçus. Réponse `200` : même structure que `GET /settings`, avec le message `"Paramètres mis à jour avec succès."`.

## 8. Personnel

Toutes les routes de cette section exigent une authentification.

### `GET /personnels`

Sans filtre, retourne la liste non paginée. Avec `?role=enseignant`, ne retourne que les personnels avec `estEnseignant=true`. Les autres valeurs de `role` n’ajoutent pas de filtre.

```json
{
  "success": true,
  "message": "Liste des personnels récupérée avec succès.",
  "data": [
    {
      "id_personnel": 5,
      "matricule": "PERS0005",
      "nom": "Exemple",
      "prenom": "Jean",
      "estEnseignant": true
    }
  ]
}
```

### `GET /personnels/{id}`

Réponse `200` : `{"success":true,"message":"Détails du personnel récupérés avec succès.","data":{…personnel…}}`. Personnel inconnu : `404`, `{"success":false,"message":"Personnel non trouvé."}`.

### Routes non implémentées

`POST /personnels`, `PUT /personnels/{id}` et `DELETE /personnels/{id}` existent dans le fichier de routes, mais les méthodes correspondantes du contrôleur ne contiennent encore aucune logique. Aucun format de payload/réponse CRUD n’est donc défini. Ne pas utiliser ces routes pour valider la création, la modification ou la suppression d’un personnel avant l’implémentation du backend.

## 9. Scénarios de test recommandés

1. Lancer le backend : `cd backend` puis `php artisan serve`.
2. Dans les tests d’intégration, utiliser `Accept: application/json` et les helpers Laravel `actingAs(...)` / `postJson(...)` afin d’éviter la gestion navigateur des cookies.
3. Connexion réelle SPA : appeler `/sanctum/csrf-cookie`, conserver les cookies, puis appeler `/api/auth/login`; conserver ensuite la session pour les autres routes.
4. Pour chaque route protégée, tester au minimum `401` non authentifié. Pour `/settings` et les routes F12, tester également un utilisateur authentifié non administrateur (`403`).
5. Pour les payloads validés, vérifier un cas valide, un champ obligatoire absent (`422`) et chaque règle métier importante (unicité, ID inexistant, statut invalide, date future).
6. Pour tester les changements de date/délai, utiliser le voyage temporel Laravel (`travelTo`) et réinitialiser les paramètres de test après le scénario.

Exécuter les tests backend :

```bash
cd backend
php artisan test
```

Les tests feature existants les plus proches couvrent la suppression/restauration des élèves, les autorisations et le classement des retards.

## 10. Inventaire des routes

La clé d’un terminal de pointage n’ouvre que `POST /nfc/scan` et `GET /nfc/cards` (voir la section 2).

| Méthode | Route | Authentification | Fonction |
| --- | --- | --- | --- |
| `POST` | `/auth/login` | Non | Connexion |
| `GET` | `/auth/me` | Oui | Utilisateur courant |
| `POST` | `/auth/logout` | Oui | Déconnexion |
| `GET` | `/dashboard` | Oui | Statistiques |
| `GET`, `POST` | `/students` | Oui | Liste et création d’élèves |
| `GET` | `/students/deleted` | Oui + admin | Élèves supprimés récupérables |
| `GET`, `PUT`, `DELETE` | `/students/{id}` | Oui | Détail, modification et suppression |
| `POST` | `/students/{id}/restore` | Oui + admin | Réintégration |
| `GET`, `POST` | `/attendances` | Oui | Historique et pointage manuel |
| `GET` | `/nfc/cards` | Oui | Liste des cartes |
| `GET` | `/nfc/cards/{uid}/verify` | Oui | Vérification d’un badge |
| `POST` | `/nfc/assign` | Oui + admin | Attribution ou remplacement d’une carte |
| `POST` | `/nfc/scan` | Oui | Pointage NFC |
| `GET`, `POST` | `/classes` | Oui | Liste et création de classes |
| `GET`, `PUT`, `DELETE` | `/classes/{id}` | Oui | Détail, modification et suppression |
| `GET`, `POST` | `/personnels` | Oui | Liste; création non implémentée |
| `GET`, `PUT`, `DELETE` | `/personnels/{id}` | Oui | Détail; modification/suppression non implémentées |
| `GET`, `PUT` | `/settings` | Oui + admin | Lecture et mise à jour des paramètres |

`/api` est le préfixe de déploiement Laravel; il ne fait pas partie de la valeur de route dans le tableau.

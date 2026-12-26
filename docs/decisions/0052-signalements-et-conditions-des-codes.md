# ADR-0052 : Signalements et conditions des codes

## Statut
Acceptée

## Date
2026-12-26

## Contexte
Merkod promet des codes vérifiés, mais un visiteur qui tombe sur un code refusé, périmé ou mal attribué n'a aucun moyen de le dire, et un code ne dit pas à qui il s'adresse (nouveaux clients, achat minimum, pays). Les votes « ça marche / ça ne marche pas » existent déjà, mais seulement en totaux sur le code : on ne peut pas les suivre jour par jour.

## Décision
Une seule migration (0036) prépare tout ce dont les prochains lots ont besoin, sans rien changer à l'affichage :

- **Table `code_reports`** : un signalement par ligne (`code_id`, `reason`, `note` de 1 à 500 caractères, `ip_hash`, `status`, `created_at`, `handled_at`). Motifs : `refused_at_checkout`, `expired`, `broken_link`, `wrong_creator`, `wrong_conditions`, `other`. Statuts : `new` (par défaut), `accepted`, `dismissed`. L'IP hachée sert seulement à limiter les abus : elle est obligatoire, jamais affichée ni exportée. Index sur `(code_id, created_at desc)` et `(status, created_at desc)`. On n'y supprime rien.
- **Conditions facultatives sur `codes`** : `new_customers_only` (booléen), `min_purchase` (texte court, 40 caractères au plus), `countries` (tableau JSON de codes pays ISO à 2 lettres), `discount_kind` (`percent`, `amount`, `free_trial`, `free_shipping`, `other`). Toutes sont nulles par défaut, et nul veut dire « inconnu », jamais « non » : les codes existants ne sont pas modifiés et rien ne s'affiche pour eux.
- **`daily_counters`** : deux mesures de plus, `vote_up` et `vote_down`, pour compter les votes par jour. La route publique `/api/events` n'accepte toujours que `copy` et `open`.
- **Suppression d’un créateur (ADR-0048)** : la clé étrangère `code_reports.code_id` n’a pas de `on delete cascade` (comme `code_logs`). `lib/creator-delete.ts` supprime donc lui-même les signalements des codes avant les codes, et un test le vérifie. C’est le seul endroit qui supprime des codes.
- La validation vit dans des fonctions pures testées : `lib/code-conditions.ts` et `lib/code-reports.ts`. Les contraintes check de la base les doublent.

## Alternatives envisagées
- **Une colonne `conditions` en JSON** : un seul champ à ajouter, mais pas de contraintes en base ni de requêtes simples (filtrer par pays, par type de remise).
- **Faire un changement de schéma par fonctionnalité** : plus petit à chaque fois, mais autant de migrations à relire et des lots qui se marchent dessus. Une migration unique, relue une fois, évite cela.
- **Compter les votes d'après `codes.votes_up` seulement** : déjà en place, mais sans historique par jour.

## Conséquences
- Aucun écran ne change dans cette étape : les colonnes et la table restent vides tant que les lots suivants n'écrivent pas dedans.
- La migration ajoute des colonnes nulles et une table vide : elle s'applique sans réécrire les codes existants.
- Les lots suivants (formulaire de signalement, traitement dans l'admin, affichage des conditions) s'appuient sur ce schéma sans y toucher.

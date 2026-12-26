# ADR-0053 : API publique v1 en lecture seule

## Statut
Proposée

## Date
2026-12-26

## Contexte
Des créateurs, des agences et des développeurs veulent lire les codes de Merkod sans passer par les pages du site : les afficher chez eux, les comparer, les brancher sur un outil. Aujourd’hui il n’existe que `/api/search`, qui sert la barre de recherche du site (huit suggestions d’outils, format non garanti).

Contraintes :
- ne montrer que ce que le site public montre déjà (ADR-0046 : univers cachés ; seuls les codes vérifiés ou à tester sont visibles) ;
- ne pas réveiller la base à chaque appel (ADR-0051) : un robot qui interroge l’API toutes les minutes avait déjà épuisé le quota de Neon ;
- ne pas dupliquer les règles du site (recherche, badges, dates de fin) ;
- pas de nouveau service, pas de nouvelle dépendance, pas de changement de schéma.

## Décision
- Routes en lecture seule sous `/api/v1/` : `GET /search`, `/coupons/{id}`, `/tools`, `/tools/{slug}`, `/creators`, `/creators/{slug}` et `/openapi.json`. Les adresses sont versionnées : un changement cassant ira dans `/api/v2/`.
- Une couche `lib/api-v1/` transforme le catalogue public (`getCatalog()`, donc `publicCatalog`) en objets stables. Chaque champ est écrit un par un dans `format.ts` : un nouveau champ du catalogue n’apparaît jamais dans l’API sans qu’on l’ajoute exprès. La recherche réutilise `searchTools`, `searchCodes`, `searchCreators` (`lib/data.ts`, `lib/fuzzy-search.ts`) et le libellé du badge vient de `codeBadge` (`lib/code-badge.ts`) : aucune règle métier n’est copiée.
- Un coupon renvoie le code (ou `null` pour une offre par lien), le lien de l’offre tel que le créateur l’a donné, la réduction, l’outil, le créateur (`null` pour un code trouvé par Merkod), le statut public et son libellé, `sourceVerifiedAt` (la date du dernier contrôle de la source par Merkod, `null` quand elle est inconnue ; c’est `codes.lastTestedAt`, aussi mise à jour par les re-tests), la date du test au paiement, la date de fin, la source (lien, titre, plateforme), l’origine (`creator` ou `merkod`) et l’adresse de la page Merkod. Jamais d’e-mail, d’IP hachée, de note interne, de coût d’IA, de vote ou de statistique privée, de code en attente, rejeté ou archivé.
- `conditions` vaut toujours `null` pour l’instant, et `null` veut dire « inconnu », jamais « sans condition » (documenté dans l’OpenAPI). Le champ existe déjà pour que les clients n’aient rien à changer le jour où les conditions seront publiées.
- Limite de débit : 60 requêtes par minute et par IP hachée (`lib/rate-limit.ts`, règle `API_RULE`, même hachage que les votes). Si le compteur est en panne, la lecture est servie quand même. Au-delà : 429 avec `Retry-After`.
- Cache : `Cache-Control: public, max-age=60, s-maxage=300, stale-while-revalidate=3600` sur les réponses 200, `no-store` sur les erreurs. Le catalogue en cache de Next reste à une heure (ADR-0051). Les réponses servies par le CDN n’atteignent pas la fonction et ne comptent pas dans la limite.
- CORS ouvert en lecture (`Access-Control-Allow-Origin: *`, `GET, HEAD, OPTIONS`), sans cookie ni identifiant : l’API n’accepte aucune écriture.
- Erreurs JSON uniques : `{ "error": { "code", "message" } }` avec les codes `invalid_parameter`, `not_found`, `rate_limited`, `maintenance`, `unavailable`, `internal_error`.
- Pagination par curseur opaque (`limit` de 1 à 50, 20 par défaut ; `cursor` = `nextCursor` de la page précédente).
- Spécification OpenAPI 3.1 écrite à la main (`lib/api-v1/openapi.ts`), servie à `/api/v1/openapi.json` sans toucher à la base. Un test compare ses chemins aux fichiers de `app/api/v1/` : une route non documentée, ou documentée sans exister, fait échouer la CI.
- Middleware : il ne touche pas la base pour ces routes (il lit l’état du site sur `/api/site-state`, ADR-0051). Les adresses `/api/v1/*` ne sont rattachées à aucune page coupable de l’admin, donc une page coupée ne les coupe pas. En mode maintenance, elles répondent 503 comme les autres routes d’API, mais au format d’erreur de l’API (`maintenance`) et avec CORS ; `/api/v1/openapi.json` passe, comme tout fichier avec extension.

## Alternatives envisagées
- **Réutiliser `/api/search`** : il est fait pour l’interface (huit suggestions) et son format peut changer avec elle. Une API publique demande un contrat stable.
- **Générer la spécification depuis le code (zod, décorateurs)** : une dépendance de plus pour un document de sept chemins. Le test qui compare la spécification aux routes donne la même garantie.
- **Clé d’API** : elle demande des comptes et du suivi. Les données sont déjà publiques sur le site ; la limite par IP suffit pour commencer.
- **Limite de débit en mémoire seulement** : elle n’écrit pas en base mais ne tient pas entre instances. Écartée pour rester sur le mécanisme du site.

## Conséquences
- Un tiers peut lire le catalogue visible de façon stable. Ce qui est exposé est exactement ce que le site montre, et la liste des champs se lit dans un seul fichier.
- Chaque appel qui n’est pas servi par le cache du CDN écrit un compteur en base (limite de débit) : c’est le même coût que les votes et il peut empêcher la base de dormir si l’API est interrogée en continu. Le cache de 5 minutes du CDN et la limite de 60 par minute bornent ce coût ; à surveiller dans l’onglet usage de Neon, et passer à un compteur en mémoire devant la base si besoin.
- Si le compteur de débit tombe en panne (base indisponible), l’API répond quand même, sans limite (fail-open). On l’accepte pour une lecture publique ; le risque est qu’un robot sans limite puisse alors solliciter les données. Le risque pour la veille de la base (ADR-0051) reste à surveiller.
- Les données de l’API ont jusqu’à une heure de retard sur l’admin, comme les pages du site.
- Pas de données privées : les copies et les votes ne sont pas exposés, même agrégés. On pourra les ajouter plus tard par décision explicite.
- Aucune écriture : les propositions de code, les votes et les signalements restent sur le site, protégés par Turnstile.

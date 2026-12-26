import type { Metadata } from 'next';
import Link from '@/components/site/site-pages';
import { PageHead } from '@/components/site/page-head';
import { routes } from '@/lib/routes';
import { siteUrl } from '@/lib/seo';
import { API_LIMITS, API_ROUTES, COUPON_FIELDS, NEVER_RETURNED, apiExamples } from '@/lib/ai-assistants';
import { AiSection, CodeBlock } from './sections';

export const metadata: Metadata = {
  title: 'Merkod pour les assistants IA · API publique',
  description: 'Une API publique en lecture seule : les codes promo donnés par les créateurs, avec leur source, leur statut et leurs dates. Exemples de requêtes, limites et ce qui n’est jamais renvoyé.',
  alternates: { canonical: routes.forAi },
};

function Intro() {
  return (
    <AiSection id="intro" title="À quoi sert l’API">
      <p>Un assistant, un script ou un site peut lire les codes de Merkod sans passer par les pages. Il reçoit ce que le site montre déjà : le code, la réduction, l’outil, le créateur qui l’a donné, la source (la vidéo, le post ou l’épisode), son statut et ses dates, avec le lien de la page Merkod.</p>
      <p>Chaque code reste crédité à son créateur. L’API est en lecture seule : elle ne crée, ne modifie et ne supprime rien, et elle n’ajoute aucun lien d’affiliation de Merkod.</p>
    </AiSection>
  );
}

function Routes({ base }: { base: string }) {
  return (
    <AiSection id="routes" title="Les routes">
      <p>Toutes les adresses commencent par <code>{base}</code> et répondent en JSON (sauf indication contraire).</p>
      <dl className="k-ai-table">
        {API_ROUTES.map(route => (
          <div key={route.path}><dt>{route.method} {route.path}</dt><dd>{route.what}</dd></div>
        ))}
      </dl>
    </AiSection>
  );
}

function Examples({ base }: { base: string }) {
  return (
    <AiSection id="examples" title="Exemples de requêtes">
      <p>Chaque commande a été exécutée sur une copie du site avant d’être écrite ici. Les réponses montrent la forme et les champs réels ; les valeurs (codes, dates, statuts) changent avec le catalogue, et certaines sont raccourcies.</p>
      {apiExamples(base).map(example => (
        <div className="k-ai-section" key={example.id}>
          <h3 id={`ai-ex-${example.id}`}>{example.title}</h3>
          <p>{example.text}</p>
          <CodeBlock label={`Commande : ${example.title}`}>{example.command}</CodeBlock>
          <span className="k-ai-label">Extrait de la réponse</span>
          <CodeBlock label={`Réponse : ${example.title}`}>{JSON.stringify(example.response, null, 2)}</CodeBlock>
        </div>
      ))}
    </AiSection>
  );
}

function Pagination() {
  return (
    <AiSection id="pagination" title="Pagination">
      <p>Les listes (recherche, outils, créateurs) renvoient <code>{'{ "data": [...], "nextCursor": "..." }'}</code>. Le paramètre <code>limit</code> va de 1 à {API_LIMITS.maxLimit} ({API_LIMITS.defaultLimit} par défaut). Pour la page suivante, redonne <code>nextCursor</code> dans <code>cursor</code>, sans le modifier. À la dernière page, <code>nextCursor</code> vaut <code>null</code>.</p>
    </AiSection>
  );
}

function Limits() {
  return (
    <AiSection id="limits" title="Limites">
      <ul>
        <li>{API_LIMITS.requestsPerMinute} requêtes par minute et par IP. Au-delà, l’API répond 429 avec un en-tête <code>Retry-After</code> (le nombre de secondes à attendre).</li>
        <li>Les réponses sont mises en cache jusqu’à {API_LIMITS.cacheMinutes} minutes ; une réponse servie par ce cache ne compte pas dans la limite.</li>
        <li>Les données peuvent avoir jusqu’à {API_LIMITS.maxDelayHours} h de retard sur ce que l’équipe voit dans son espace de gestion.</li>
        <li>Pas de clé d’API, pas de compte : l’accès est ouvert, en lecture seule.</li>
        <li>Les erreurs ont toujours la même forme : <code>{'{ "error": { "code": "...", "message": "..." } }'}</code>.</li>
      </ul>
    </AiSection>
  );
}

function Returned() {
  return (
    <AiSection id="returned" title="Ce que contient un coupon">
      <p>Seuls les codes visibles sur le site sont renvoyés : ceux dont la source est vérifiée ou qui restent à tester.</p>
      <dl className="k-ai-table">
        {COUPON_FIELDS.map(field => <div key={field.name}><dt>{field.name}</dt><dd>{field.meaning}</dd></div>)}
      </dl>
    </AiSection>
  );
}

function NeverReturned() {
  return (
    <AiSection id="never" title="Ce qui n’est jamais renvoyé">
      <ul>
        {NEVER_RETURNED.map(item => <li key={item}>{item}</li>)}
      </ul>
    </AiSection>
  );
}

function Honesty() {
  return (
    <AiSection id="honesty" title="À lire avant de s’y fier">
      <ul>
        <li><b>« Vérifié » ne garantit pas que le code marche.</b> Cela veut dire que Merkod a retrouvé le code dans la source publique, donné par le créateur. Seul <code>paymentTestedAt</code> dit qu’on l’a essayé jusqu’au paiement, et seulement à cette date.</li>
        <li><b>La date de source</b> (<code>sourceVerifiedAt</code>) est la date du dernier contrôle de la source par Merkod. Elle est <code>null</code> quand elle est inconnue.</li>
        <li><b>Les conditions</b> (<code>conditions</code>) valent <code>null</code> pour l’instant : elles sont inconnues, pas absentes. Ne dis jamais « sans condition » à partir de ce champ.</li>
        <li>Un code dont la date de fin est passée a <code>expired: true</code> : il est à revérifier avant de le proposer.</li>
        <li>Quand tu cites un code, cite aussi son créateur et sa source : ils sont dans la réponse.</li>
      </ul>
    </AiSection>
  );
}

export default function ForAi() {
  const base = siteUrl();
  return (
    <main className="k-page">
      <div className="k-wrap">
        <PageHead
          eyebrow="Pour les assistants IA"
          title="Les codes des créateurs, lisibles par une machine."
          lead="Une API publique en lecture seule : le code, sa source, son statut et ses dates, toujours crédités au créateur."
          crumbs={[{ label: 'Pour les assistants IA' }]}
        />
        <div className="k-prose">
          <Intro />
          <Routes base={base} />
          <Examples base={base} />
          <Pagination />
          <Returned />
          <Limits />
          <NeverReturned />
          <Honesty />
          <p>La spécification complète est à <a href={`${base}/api/v1/openapi.json`}>{base}/api/v1/openapi.json</a>. Une erreur, un code à retirer ? Dis-le sur <Link href={routes.feedback}>la page Ton avis</Link>. Pour comprendre comment Merkod vérifie, lis la <Link href={routes.transparency}>page Transparence</Link>.</p>
        </div>
      </div>
    </main>
  );
}

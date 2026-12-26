import { routes } from '@/lib/routes';
import { CONTACT_EMAIL } from '@/lib/site-contact';
import { PageHead } from '@/components/site/page-head';

export const metadata = { title: 'Confidentialité · Merkod', alternates: { canonical: routes.privacy } };

export default function Privacy() {
  return (
    <main className="k-page">
      <div className="k-wrap">
        <PageHead eyebrow="Merkod" title="Confidentialité" />
        <div className="k-prose">
          <p>Merkod ne demande pas de compte aux visiteurs et n&apos;utilise pas de publicité personnalisée. Ton vote est gardé dans ton navigateur pour ne pas te reposer la question. Côté serveur, une adresse IP hachée (jamais l&apos;IP elle-même) limite les abus pendant 24 heures, puis elle est effacée.</p>
          <h2>Mesure d&apos;audience</h2>
          <p>Pour savoir quels codes servent, Merkod compte chaque jour combien de fois un code est copié, combien de fois le lien d&apos;un créateur est ouvert, et quelles recherches ne trouvent aucun outil. Quand tu votes, Merkod ajoute aussi 1 au total du jour du code : c’est ce qui permet d’écrire « a marché pour 3 personnes ces 30 derniers jours ». Ce sont de simples totaux par jour : pas de cookie, pas de service tiers, aucun identifiant qui permette de te reconnaître ou de suivre ta visite.</p>
          <p>Pour savoir si le site est rapide, ton navigateur envoie aussi, à chaque page, le temps d&apos;affichage et de réaction mesuré, avec le type de page et d&apos;appareil (téléphone ou ordinateur). Merkod n&apos;en garde qu&apos;un total par jour, rapide, moyen ou lent : ni l&apos;adresse exacte de la page, ni ton navigateur, ni ton IP.</p>
          <h2>Données envoyées</h2>
          <p>Proposer un code ne demande pas d&apos;adresse e-mail : Merkod garde seulement ce que tu envoies (outil, créateur, code, source, commentaire) pour le vérifier. Tu peux demander la suppression d&apos;une proposition à <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
          <h2>Espace créateur</h2>
          <p>Sur la page Ton avis, l&apos;e-mail est facultatif : il sert seulement à te répondre et n&apos;est jamais affiché. Merkod garde ton message, son type et la page d&apos;où tu venais. Tu peux demander sa suppression à <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
          <p>Un créateur qui se connecte à son espace donne son adresse e-mail. Elle sert à lui envoyer son lien de connexion et à le recontacter au sujet de sa page, rien d&apos;autre. Le lien marche une seule fois, pendant 20 minutes. Une fois connecté, un cookie de session (nécessaire au fonctionnement, sans pistage) le garde connecté 30 jours au plus. Les e-mails partent par Resend, notre prestataire d&apos;envoi.</p>
          <p>Pour prouver qu&apos;un compte est le sien, le créateur reçoit un code à coller dans sa bio. Merkod garde ce code et les dates d&apos;essai, et lit la description publique de la chaîne YouTube concernée, rien d&apos;autre. Les codes sont effacés dès que le compte est prouvé.</p>
          <p>L&apos;éditeur du site voit, pour chaque compte créateur, son e-mail, la page qu&apos;il gère et la date de sa dernière connexion, rien de plus. Il peut désactiver un compte (par exemple en cas d&apos;usurpation), lui retirer l&apos;accès à une page ou le supprimer. Sur demande, la suppression efface ton e-mail du compte, des liens de connexion, des revendications et du journal d&apos;administration ; ta page publique et ses codes restent, car ils viennent de tes contenus publics.</p>
          <p>Les pages des créateurs sont faites à partir de leurs contenus publics (codes donnés dans leurs vidéos ou leurs épisodes, nom et photo de leur chaîne). Un créateur qui ne veut pas y figurer peut le demander à <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> : sa page, sa page Black Friday, ses codes, sa photo et ses comptes reliés sont alors effacés. Merkod garde seulement son nom, l&apos;identifiant de sa chaîne et la date de sa demande, pour ne jamais recréer sa page sans son accord. S&apos;il change d&apos;avis, il lui suffit de s&apos;inscrire et de prouver sa chaîne.</p>
          <h2>Durées et droits</h2>
          <p>Les données sont conservées le temps nécessaire au fonctionnement du service. Le journal d&apos;administration, qui note les gestes de l&apos;éditeur (page coupée, compte désactivé…), est effacé au bout de 12 mois. Tu peux demander l&apos;accès, la correction ou la suppression de tes données à <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a> ; la réponse arrive sous un mois.</p>
        </div>
      </div>
    </main>
  );
}

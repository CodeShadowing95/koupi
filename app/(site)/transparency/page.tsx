import { routes } from '@/lib/routes';
import { CONTACT_EMAIL } from '@/lib/site-contact';
import { PageHead } from '@/components/site/page-head';
import { TrustPill } from '@/components/site/trust';
import { CreatorMark } from '@/components/site/creator-mark';

export const metadata = { title: 'Transparence · Merkod', alternates: { canonical: routes.transparency } };

export default function Transparency() {
  return (
    <main className="k-page">
      <div className="k-wrap">
        <PageHead eyebrow="Notre promesse" title="On préfère être clairs." lead="Merkod est construit pour que les créateurs gardent le crédit de leur travail." />
        <div className="k-prose">
          <div className="k-panel k-panel-glow">
            <h2>Comment on gagne de l&apos;argent</h2>
            <p>Aujourd&apos;hui, on ne gagne rien. Pas de publicité, pas de lien affilié à nous. Si cela change un jour, on l&apos;annoncera ici, et on ne prendra jamais la place des créateurs.</p>
          </div>
          <h2>Pourquoi on ne remplace jamais leur code</h2>
          <p>Le créateur touche sa commission : c&apos;est lui qui a fait le travail de recommandation. On affiche son code, sa source et son lien, sans ajouter de suivi caché.</p>
          <h2>Comment on vérifie</h2>
          <p>Chaque code vient d&apos;une vidéo, d&apos;un épisode ou d&apos;un post public. Avant de le publier, on vérifie qu&apos;il y figure bien, donné par le créateur : c&apos;est la <b>source vérifiée</b>, avec sa date. Ce n&apos;est pas la preuve qu&apos;il marche. Quand on a pu l&apos;essayer jusqu&apos;à la page de paiement, on le dit aussi. La date est affichée, puis les votes de la communauté indiquent s&apos;il fonctionne encore.</p>
          <p>On contrôle aussi les créateurs. Quand on a vérifié qu&apos;un compte est réel, actif et publie bien sous ce nom (avec au moins 1 000 abonnés, ou le badge certifié du réseau), le créateur porte la rosette claire <b>Contrôlé par Merkod</b>. Un créateur peut aussi prouver lui-même qu&apos;un compte est le sien : on lui donne un code, il l&apos;ajoute à la bio de ce compte, et on le retrouve. Lui seul peut modifier cette bio. Il devient alors <b>Créateur vérifié</b> (rosette bleue pleine), et ce compte porte une coche bleue sur sa page.</p>
          <p>Un outil d&apos;IA nous aide à lire les descriptions des vidéos pour y repérer les codes. Il ne reçoit que ces textes publics, jamais tes données, et la décision de publier reste humaine.</p>
          <div className="k-status-row">
            <TrustPill dark seal="paid" label={<>Testé au paiement : la réduction s&apos;appliquait</>} />
            <TrustPill dark seal="verified" label="Source vérifiée : le code vient bien du créateur" />
            <TrustPill dark seal="to_test" label="À tester : signalé ou pas encore testé" />
            <TrustPill dark seal="expired" label="Peut-être expiré : la date de fin est passée" />
          </div>
          <div className="k-status-row">
            <CreatorMark level="checked" dark />
            <CreatorMark level="verified" dark />
          </div>
          <h2>Ce qu&apos;on fait de tes données</h2>
          <p>Pas de compte, pas de cookie publicitaire. Ton vote reste dans ton navigateur. Les adresses IP ne sont jamais stockées en clair. Quand tu copies un code, on ajoute 1 au total du jour pour ce code, rien d&apos;autre : c&apos;est ce total qu&apos;affiche la page d&apos;un créateur (« copies ce mois-ci »). Même principe pour les retours : un vote « ça marche » ou « ça ne marche plus » ajoute 1 au total du jour du code, et le site n’affiche que les 30 derniers jours, en phrase, sans pourcentage. Un vote n’est pas une preuve : c’est un avis.</p>
          <h2>Les logos des outils</h2>
          <p>Les logos servent seulement à reconnaître chaque outil et restent la propriété de leurs marques. Ils viennent de <a href="https://logo.dev" target="_blank" rel="noopener">Logo.dev</a>, de Simple Icons (licence CC0) ou du site officiel de l&apos;outil. Ils sont téléchargés une fois, et sont servis par Merkod : ton navigateur ne contacte aucun service tiers pour les afficher.</p>
          <h2>Tu es créateur ?</h2>
          <p>Tu veux confirmer, corriger ou retirer un code ? Écris-nous à <a href={`mailto:${CONTACT_EMAIL}`}><strong>{CONTACT_EMAIL}</strong></a>.</p>
        </div>
      </div>
    </main>
  );
}

import Link from '@/components/site/site-pages';
import { isPublic } from '@/lib/data';
import { isExpired } from '@/lib/code-expiry';
import { getCatalog, getCreatorFacts } from '@/lib/catalog-server';
import { routes } from '@/lib/routes';
import { Hero } from '@/components/site/hero';
import { HowItWorks } from '@/components/site/how-it-works';
import { Counter } from '@/components/site/counter';
import { CreatorAvatar } from '@/components/site/creator-avatar';
import { CreatorsOrbit } from '@/components/site/creators-orbit';
import { compactCount } from '@/lib/codes-board';
import { featuredPool } from '@/lib/featured-codes';
import { CreatorRotator } from '@/components/site/creator-rotator';
import { rotationCreators } from '@/lib/creator-rotation';
import { CreatorStudio } from '@/components/site/creator-studio';
import type { AboutSectionId } from '@/lib/about-sections';
import { feedbackSentence } from '@/lib/recent-feedback';
import type { Metadata } from 'next';

// Présentation de Merkod (l'ancienne page d'accueil). La page principale est désormais la page Explorer (/),
// où le visiteur trouve son code tout de suite ; celle-ci explique pourquoi lui faire confiance, aux curieux et aux créateurs.
export const metadata: Metadata = {
  title: 'Présentation · Merkod',
  description: 'Merkod réunit les codes promo donnés par les créateurs, vérifiés à la main et toujours crédités. Pas de compte, pas de pub, et le code reste celui du créateur.',
  alternates: { canonical: routes.about },
};

// Les ancres de la barre du haut (lib/about-sections.ts) : un id mal tapé ici ne passe pas le typage.
const anchor = (id: AboutSectionId) => id;

export default async function About() {
  const [{ codes, tools }, facts] = await Promise.all([getCatalog(), getCreatorFacts()]);
  const live = codes.filter(code => isPublic(code) && !isExpired(code.expiresOn));
  const featured = featuredPool(live);
  const total = compactCount(live.length);
  const creators = new Set(live.filter(code => code.creatorSlug).map(code => code.creator));
  const toolOf = (name: string) => tools.find(tool => tool.name === name);
  // Un créateur par entrée : le vivier dans lequel l'orbite tire ses avatars.
  const orbit = [...new Map(live.filter(code => code.creatorSlug).map(code => [code.creatorSlug, { name: code.creator, slug: code.creatorSlug }])).values()];
  const best = [...live].sort((a, b) => b.success - a.success || b.votes - a.votes)[0];
  // L'exemple de la tuile « Testé, daté, voté » : le code qui a eu le plus de retours positifs ces 30 jours, s'il y en a.
  const recentBest = [...live].sort((a, b) => (b.feedback?.up ?? 0) - (a.feedback?.up ?? 0))[0];
  const recentLine = recentBest ? feedbackSentence(recentBest.feedback) : null;
  // L'exemple de la section créateurs : un code fiable dont la réduction tient sur le petit coupon.
  const studioExample = [...live].sort((a, b) => b.success - a.success || b.votes - a.votes).find(code => code.discount.length <= 10) ?? best;
  // Copies du mois, tous créateurs confondus : le vrai compteur, pas un chiffre d'exemple.
  const copies = Object.values(facts).reduce((sum, fact) => sum + (fact.copies ?? 0), 0);

  return (
    <main>
      <Hero codes={live} tools={tools} />

      <HowItWorks id={anchor('principe')} example={featured[0] && { tool: featured[0].tool, code: featured[0].code, discount: featured[0].discount, creator: featured[0].creator }} />

      <CreatorsOrbit id={anchor('createurs-credites')} creators={orbit} total={creators.size} />

      <section className="k-section" id={anchor('regle')}>
        <div className="k-wrap">
          <div className="k-section-head" data-reveal>
            <span className="k-eyebrow">La règle Merkod</span>
            <h2>L&apos;inverse d&apos;un site<br />de coupons.</h2>
          </div>
          <div className="k-bento">
            <article className="k-tile k-tile-a" data-reveal>
              <span className="k-eyebrow">100 % pro-créateurs</span>
              <h3 className="k-tile-title">Le code reste celui du créateur. Toujours.</h3>
              <p>On ne remplace jamais son code par un code à nous. Son lien est ouvert tel quel, sans suivi ajouté : sa commission lui revient.</p>
              <div className="k-flow" aria-hidden="true">
                <span className="k-flow-node"><span className="k-av k-av-3">TU</span>Toi</span>
                <span className="k-flow-line" />
                <span className="k-flow-node"><span className="k-tool-logo">K</span>Merkod</span>
                <span className="k-flow-line" />
                <span className="k-flow-node"><CreatorAvatar name={best.creator} />{best.creator}</span>
              </div>
            </article>
            <article className="k-tile k-tile-b" data-reveal>
              <span className="k-big-num"><Counter value={tools.length} /></span>
              <h3>outils suivis</h3>
              <p>Hébergement, VPN, IA, formation…</p>
            </article>
            <article className="k-tile k-tile-c" data-reveal>
              <span className="k-big-num"><Counter value={creators.size} /></span>
              <h3>créateurs crédités</h3>
              <p>Chaque code renvoie vers sa vidéo.</p>
            </article>
            <article className="k-tile k-tile-d" data-reveal>
              <h3>Testé, daté, voté</h3>
              {recentLine && recentBest.feedback?.up
                ? <p>{recentBest.creator} pour {recentBest.tool} : {recentLine.charAt(0).toLowerCase()}{recentLine.slice(1)}.</p>
                : <p>Chaque visiteur peut dire en un pouce si un code a marché. Seuls les retours des 30 derniers jours s&apos;affichent.</p>}
            </article>
            <article className="k-tile k-tile-e" data-reveal>
              <h3>Zéro pub, zéro faux bouton</h3>
              <p>Et on t&apos;explique comment on gagne de l&apos;argent. <Link className="k-link" href={routes.transparency}>Lire la page transparence</Link></p>
              <div className="k-no-ads" aria-hidden="true"><span>Bannière pub</span><span>Faux « Voir le code »</span><span>Pop-up</span><span>Code mort</span></div>
            </article>
          </div>
        </div>
      </section>

      {studioExample && <CreatorStudio id={anchor('espace-createurs')} example={studioExample} copies={copies} creators={creators.size} />}

      <section className="k-section is-tight" id={anchor('contribuer')}>
        <div className="k-wrap">
          <div className="k-cta" data-reveal>
            <div>
              <span className="k-eyebrow">Contribuer</span>
              <h2>Tu as vu passer un code dans une vidéo&nbsp;?</h2>
              <p>Envoie-le avec le lien de la vidéo. On le vérifie, on crédite le créateur, et il aide les suivants.</p>
            </div>
            <div className="k-cta-actions">
              <Link className="k-nav-coupon is-large" href={routes.submit()}>
                <span className="k-nav-coupon-main k-paper">Proposer un code</span>
                <span className="k-nav-coupon-stub" aria-hidden="true">%</span>
              </Link>
              <CreatorRotator creators={rotationCreators(live, best.creatorSlug)} />
            </div>
          </div>
        </div>
      </section>


      <section className="k-section is-tight">
        <div className="k-wrap">
          <div className="k-more" data-reveal>
            <Link className="k-more-ticket" href={routes.home} aria-label={`Voir tous les codes : ${total} codes de créateurs, avec filtres et recherche`}>
              <span className="k-more-body" aria-hidden="true">
                <span className="k-more-main">
                  <small>Merkod</small>
                  <strong>Voir tous</strong>
                  <strong>les codes</strong>
                  <em>{total} codes de créateurs</em>
                </span>
                <span className="k-more-stub">
                  <small>Ouvrir</small>
                  <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
                </span>
              </span>
            </Link>
            <span className="k-more-shadow" aria-hidden="true" />
          </div>
        </div>
      </section>
    </main>
  );
}

import type { Metadata } from 'next';
import Link from '@/components/site/site-pages';
import { notFound } from 'next/navigation';
import { isPublic, type Code } from '@/lib/data';
import { getCatalog } from '@/lib/catalog-server';
import { routes } from '@/lib/routes';
import { isTrusted, splitToolCodes, toolEmptyState, toolPageDescription, toolPageTitle } from '@/lib/tool-page';
import { ConditionTags } from '@/components/site/condition-tags';
import { CodeTrust } from '@/components/site/code-trust';
import { feedbackSentence } from '@/lib/recent-feedback';
import { TearTicket } from '@/components/site/coupon';
import { BoardingCoupon } from '@/components/site/boarding-coupon';
import { ToolSeal } from '@/components/site/tool-logo';
import { CreatorAvatar } from '@/components/site/creator-avatar';
import { VoteButtons } from '@/components/site/vote-buttons';
import { CodeBadge } from '@/components/site/code-badge';
import { CreatorMark } from '@/components/site/creator-mark';
import { Crumbs } from '@/components/site/page-head';
import { BackButton } from '@/components/site/back-button';
import { episodeNumber } from '@/lib/source-label';
import { VoteInvite } from '@/components/site/vote-invite';
import { seoMonth } from '@/lib/seo';

/** « GDIY, épisode #574 » pour un podcast suivi, « « titre de la vidéo » » sinon. */
function ticketSource(code: Code): string {
  const number = episodeNumber(code.sourceTitle);
  if (code.podcast) return number ? `${code.podcast}, épisode #${number}` : `${code.podcast} (« ${code.sourceTitle} »)`;
  return `« ${code.sourceTitle} »`;
}

/** Retours des 30 derniers jours sur le code, ou rien : jamais de pourcentage ni de total depuis toujours. */
function recentFeedback(code: Code) {
  return feedbackSentence(code.feedback);
}

async function toolCodes(slug: string) {
  const { tools, codes, categories } = await getCatalog();
  const tool = tools.find(item => item.slug === slug);
  if (!tool) return null;
  const { active: sorted, expired } = splitToolCodes(codes.filter(code => code.toolSlug === tool.slug && isPublic(code)));
  return { tool, sorted, expired, category: categories.find(item => item.name === tool.category) };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const found = await toolCodes(slug);
  if (!found) return {};
  const title = toolPageTitle(found.tool.name, found.sorted[0], seoMonth());
  const description = toolPageDescription(found.tool.name, found.sorted[0], found.sorted.length, found.expired.length);
  return { title, description, alternates: { canonical: routes.tool(slug) }, openGraph: { title, description } };
}

// Fiche outil : la page où l'on arrive en cherchant « code promo <outil> ». L'essentiel d'abord (outil, réduction,
// le code à copier), la preuve ensuite (vidéo, votes), puis les autres codes.
export default async function ToolPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const found = await toolCodes(slug);
  if (!found) notFound();
  const { tool, sorted, expired, category } = found;
  const [best, ...others] = sorted;
  const empty = toolEmptyState(sorted.length, expired.length);

  return (
    <main className="k-page">
      <div className="k-wrap">
        {/* Page du code choisi : ni barre du haut ni fil d'Ariane affiché, juste « Retour » (le fil reste pour Google). */}
        <Crumbs hidden items={[{ label: tool.category, href: category ? routes.category(category.slug) : routes.home }, { label: tool.name }]} />
        <BackButton />
        <div className="k-tool-layout">
          <section>
            <div className="k-tool-head">
              <div className="k-tool-kicker">
                <ToolSeal tool={tool.slug} name={tool.name} />
                <span className="k-eyebrow">{sorted.length > 1 ? `${sorted.length} codes de créateurs` : best ? (best.code ? 'Le code d’un créateur' : 'L’offre d’un créateur') : tool.category}</span>
              </div>
              <h1>
                Code promo {tool.name}
                {best && <em className={isTrusted(best) ? undefined : 'is-warn'}>{best.discount}</em>}
              </h1>
              {best ? (
                <p className="k-tool-proof">
                  <CodeBadge code={best} dark />
                  {best.foundByMerkod
                    ? <span>trouvé par Merkod</span>
                    : <span>donné par <Link href={routes.creator(best.creatorSlug)}>{best.creator}</Link><CreatorMark level={best.creatorLevel} compact /></span>}
                </p>
              ) : (
                <p>{expired.length > 0 ? `Pas de code actif en ce moment pour ${tool.name}.` : `Pas encore de code donné par un créateur pour ${tool.name}.`}</p>
              )}
            </div>

            {best && !best.code ? (
              // Offre sans code (ADR-0040) : pas de talon à copier, le coupon ouvre le lien du créateur.
              <BoardingCoupon code={best} link={best.creatorLink || tool.website} linkTool={false} />
            ) : best ? (
              <TearTicket code={best.code} codeId={best.id} link={best.creatorLink || tool.website} creator={best.creator} discount={best.discount} tool={tool.name} seal={<ToolSeal tool={tool.slug} name={tool.name} size="lg" />}>
                <div className="k-ticket-who">
                  <CreatorAvatar name={best.creator} className="k-ticket-avatar" />
                  <span>
                    {best.foundByMerkod ? <>
                      <strong>Trouvé par Merkod</strong>
                      <span className="k-ticket-source">sans créateur à créditer</span>
                    </> : <>
                      <strong><Link href={routes.creator(best.creatorSlug)}>{best.creator}</Link><CreatorMark level={best.creatorLevel} compact /></strong>
                      <span className="k-ticket-source">l&apos;a donné dans {ticketSource(best)}</span>
                    </>}
                  </span>
                </div>
                <span className="k-ticket-discount">{best.discount}</span>
                <div className="k-ticket-meta"><span>Lien du créateur ouvert tel quel</span><ConditionTags code={best} /></div>
                <CodeTrust code={best} hideFeedback />
              </TearTicket>
            ) : empty && (
              <div className="k-empty">
                <h2>{empty.title}</h2>
                <p>{empty.text}</p>
                <Link className="k-btn k-btn-paper k-btn-ticket" href={routes.submit(tool.slug)}>Proposer un code</Link>
              </div>
            )}

            {best && (
              <div className="k-tool-check">
                <div className="k-tool-check-text">
                  {recentFeedback(best) && <strong>{recentFeedback(best)}.</strong>}
                  <a className="k-link" href={best.source} target="_blank" rel="noopener noreferrer">Voir la vidéo d&apos;où vient {best.code ? 'le code' : 'l’offre'} ↗</a>
                </div>
                <VoteButtons code={best} />
              </div>
            )}

            {others.length > 0 && (
              <div className="k-tool-others">
                <h2 data-reveal>Les autres codes {tool.name}</h2>
                <ul className="k-pass-rows">
                  {others.map(code => (
                    <li key={code.id} data-reveal>
                      <BoardingCoupon code={code} link={code.creatorLink || tool.website} linkTool={false} />
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {expired.length > 0 && (
              <details className="k-creator-expired k-tool-expired">
                <summary>Codes expirés ({expired.length})</summary>
                <p>Le créateur avait annoncé une date de fin. Ils marchent peut-être encore : essaie, et dis-nous si ça a marché.</p>
                <ul className="k-pass-rows">
                  {expired.map(code => (
                    <li key={code.id}>
                      <BoardingCoupon code={code} link={code.creatorLink || tool.website} linkTool={false} />
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </section>

          <aside className="k-aside">
            <div className="k-panel">
              <span className="k-eyebrow">{tool.category}</span>
              <h2>{tool.name}</h2>
              <p>{tool.description}</p>
              <a className="k-link" href={tool.website} target="_blank" rel="noopener noreferrer">Site officiel ↗</a>
            </div>
            <div className="k-panel">
              <span className="k-eyebrow">La règle Merkod</span>
              <p>Chaque code reste celui du créateur. Son lien est ouvert tel quel, sans suivi ajouté par Merkod : sa commission lui revient.</p>
              <Link className="k-link" href={routes.submit(tool.slug)}>Signaler un problème ou proposer un code →</Link>
            </div>
          </aside>
        </div>
      </div>
      <VoteInvite trigger="copy" />
    </main>
  );
}

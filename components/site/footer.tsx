import { SiteLinkItem } from '@/components/site/site-pages';
import { SiteLogo } from '@/components/site/site-logo';
import { routes } from '@/lib/routes';
import { usesLogoDev } from '@/lib/tool-logos';
import { PORTFOLIO_URL, PUBLISHER_NAME } from '@/lib/site-contact';

/** logoDev : au moins un logo stocké vient de Logo.dev, l'attribution reste donc due. */
export function SiteFooter({ logoDev = false }: { logoDev?: boolean }) {
  return (
    <footer className="k-footer">
      <div className="k-wrap">
        <div className="k-footer-in">
          <div>
            <SiteLogo />
            <p>Le code du créateur. Crédité, vérifié. On ne remplace jamais son code par le nôtre.</p>
          </div>
          <div>
            <h3>Explorer</h3>
            <ul>
              <SiteLinkItem href={routes.home}>Tous les codes</SiteLinkItem>
              <SiteLinkItem href={routes.blackFriday}>Codes Black Friday</SiteLinkItem>
              <SiteLinkItem href={routes.christmas}>Codes de Noël</SiteLinkItem>
              <SiteLinkItem href={routes.sales}>Codes des soldes</SiteLinkItem>
              <SiteLinkItem href={routes.submit()}>Proposer un code</SiteLinkItem>
              <SiteLinkItem href={routes.forCreators()}>Pour les créateurs</SiteLinkItem>
            </ul>
          </div>
          <div>
            <h3>Merkod</h3>
            <ul>
              <SiteLinkItem href={routes.about}>Présentation</SiteLinkItem>
              <SiteLinkItem href={routes.feedback}>Ton avis</SiteLinkItem>
              <SiteLinkItem href={routes.transparency}>Transparence</SiteLinkItem>
              <SiteLinkItem href={routes.forAi}>Pour les assistants IA</SiteLinkItem>
              <SiteLinkItem href={routes.legal}>Mentions légales</SiteLinkItem>
              <SiteLinkItem href={routes.privacy}>Confidentialité</SiteLinkItem>
            </ul>
          </div>
        </div>
        <div className="k-footer-bottom">
          <span>© {new Date().getFullYear()} Merkod · 100 % pro-créateurs · <a className="k-footer-credit" href={PORTFOLIO_URL} target="_blank" rel="noopener">Made by {PUBLISHER_NAME}</a></span>
          <span>
            Zéro pub · zéro cookie publicitaire
            {(usesLogoDev() || logoDev) && <> · <a href="https://logo.dev" target="_blank" rel="noopener">Logos provided by Logo.dev</a></>}
          </span>
        </div>
      </div>
    </footer>
  );
}

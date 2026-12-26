// Bloc « Qualité du catalogue » de Statistiques (onglet Catalogue et audience) : des comptes exacts, chacun mène à sa liste.
// Les tuiles sont une liste : une tuile de plus (ex. signalements en attente) s'ajoute dans `tiles`, sans toucher au reste.
import Link from 'next/link';
import type { Code } from '@/lib/data';
import { RETEST_DAYS } from '@/lib/admin-stats';
import { catalogQuality, percentOf, QUALITY_SEARCH_DAYS, topEmptySearches, type EmptySearch } from '@/lib/catalog-quality';

type Tile = { id: string; label: string; value: string; sub: string; href?: string };

const number = (value: number) => value.toLocaleString('fr-FR');
const plural = (count: number, one: string, many: string) => `${number(count)} ${count > 1 ? many : one}`;
const NO_DATA = 'aucune donnée';

export function QualityBlock({ codes, searches, nowIso }: { codes: Code[]; searches: EmptySearch[] | null; nowIso: string }) {
  const quality = catalogQuality(codes, new Date(nowIso));
  const { published } = quality;
  const of = (part: number) => {
    const pct = percentOf(part, published);
    return pct === null ? NO_DATA : `${pct} % des ${number(published)} codes publiés`;
  };
  const searchTotal = searches?.reduce((sum, item) => sum + item.count, 0) ?? 0;
  const top = searches ? topEmptySearches(searches) : [];

  const tiles: Tile[] = [
    { id: 'tested', label: `Testés depuis moins de ${RETEST_DAYS} jours`, value: published ? number(quality.freshlyTested) : '–', sub: of(quality.freshlyTested), href: '/admin/codes?status=retest' },
    { id: 'expired', label: 'Expirés encore publiés', value: published ? number(quality.expiredPublished) : '–', sub: of(quality.expiredPublished), href: '/admin/codes?status=expired' },
    { id: 'no-end', label: 'Sans date de fin', value: published ? number(quality.withoutEndDate) : '–', sub: of(quality.withoutEndDate) },
    { id: 'searches', label: 'Recherches sans résultat', value: searchTotal ? number(searchTotal) : '–', sub: !searches ? 'inconnue : lecture impossible' : searchTotal ? `sur ${QUALITY_SEARCH_DAYS} jours` : `${NO_DATA} sur ${QUALITY_SEARCH_DAYS} jours`, href: '#audience-searches' },
  ];

  return (
    <section className="adm-quality" aria-labelledby="quality-title">
      <div className="adm-panel-head">
        <div>
          <span className="eyebrow">Qualité</span>
          <h2 id="quality-title" style={{ fontSize: 26 }}>Qualité du catalogue</h2>
          <p>{published ? `${plural(published, 'code publié', 'codes publiés')} (vérifiés ou à tester, archivés exclus). Chaque tuile ouvre la liste correspondante.` : 'Aucun code publié pour l’instant : aucune donnée à mesurer.'}</p>
        </div>
      </div>
      <div className="adm-row adm-row-4" style={{ marginTop: 0 }}>
        {tiles.map(tile => {
          const inner = <><span>{tile.label}</span><strong>{tile.value}</strong><span>{tile.sub}</span></>;
          return tile.href
            ? <Link key={tile.id} href={tile.href} className="adm-stat-tile adm-stat-link">{inner}</Link>
            : <div key={tile.id} className="adm-stat-tile">{inner}</div>;
        })}
      </div>
      <section className="adm-panel" aria-labelledby="quality-searches">
        <div className="adm-panel-head"><h3 id="quality-searches" style={{ fontSize: 18 }}>Les recherches sans résultat les plus fréquentes</h3><span className="adm-panel-sub">{QUALITY_SEARCH_DAYS} derniers jours</span></div>
        {!searches ? <div className="adm-chart-empty">Inconnue : la lecture des recherches a échoué. Recharge la page.</div> : top.length ? (
          <div className="adm-table-wrap">
            <table className="adm-table">
              <thead><tr><th scope="col">Recherche</th><th scope="col">Fois</th><th scope="col"><span className="sr-only">Action</span></th></tr></thead>
              <tbody>{top.map(item => <tr key={item.query}><td>{item.query}</td><td>{number(item.count)}</td><td className="adm-cell-actions">{item.tool
                ? <Link className="adm-btn" href={`/admin/outils?q=${encodeURIComponent(item.tool)}`}>Déjà ajouté · voir l’outil</Link>
                : <Link className="adm-btn" href={`/admin/outils?new=${encodeURIComponent(item.query)}`}>Ajouter cet outil</Link>}</td></tr>)}</tbody>
            </table>
          </div>
        ) : <div className="adm-chart-empty">{NO_DATA[0].toUpperCase() + NO_DATA.slice(1)} : aucune recherche sans résultat n’a été comptée sur {QUALITY_SEARCH_DAYS} jours.</div>}
        <p className="adm-learn"><b>Ce que ça t’apprend :</b> le nombre exact de recherches des {QUALITY_SEARCH_DAYS} derniers jours qui n’ont rien trouvé. Les mêmes sont regroupées plus bas avec le détail par période.</p>
      </section>
    </section>
  );
}

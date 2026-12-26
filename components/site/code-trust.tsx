import type { Code } from '@/lib/data';
import { trustRows, TRUST_NOTE, TRUST_SUMMARY } from '@/lib/code-trust';

type Props = Parameters<typeof trustRows>[0];

/**
 * « Pourquoi on y croit » : volet dépliable sous le code, avec ce que Merkod sait (source, vérifications, retours, conditions).
 * Un <details> natif : clavier (Entrée ou Espace), lecteur d'écran et focus gérés par le navigateur, replié par défaut, sans JavaScript.
 * Le contenu fermé n'est ni lu ni atteignable. Aucune animation. Jamais sur les coupons compacts ou allégés.
 */
/** hideFeedback : la phrase des retours est déjà affichée juste au-dessus (ticket de la page outil), on ne la répète pas. */
export function CodeTrust({ code, hideFeedback = false }: { code: Props & Pick<Code, 'id'>; hideFeedback?: boolean }) {
  const rows = trustRows(code, { hideFeedback });
  return (
    <details className="k-trust" data-code-trust={code.id}>
      <summary>{TRUST_SUMMARY}</summary>
      <dl className="k-trust-list">
        {rows.map(row => (
          <div key={row.key} className="k-trust-row">
            <dt>{row.label}</dt>
            <dd>
              {row.text}
              {row.href && <> <a href={row.href} target="_blank" rel="noopener noreferrer">Voir la source<span className="k-sr"> (s’ouvre dans un nouvel onglet)</span> ↗</a></>}
            </dd>
          </div>
        ))}
      </dl>
      <p className="k-trust-note">{TRUST_NOTE}</p>
    </details>
  );
}

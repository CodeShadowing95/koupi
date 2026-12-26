import type { Code } from '@/lib/data';
import { conditionLabels } from '@/lib/code-conditions';

/**
 * Petites étiquettes des conditions CONNUES d'un code (« Nouveaux clients », « Dès 30 € », « France »…), posées sous la réduction.
 * Une condition inconnue n'a pas d'étiquette, et rien n'est écrit quand aucune n'est connue : le silence ne veut pas dire « sans condition ».
 * Des <span> : le composant se glisse dans le paragraphe de l'offre du coupon.
 */
export function ConditionTags({ code }: { code: Pick<Code, 'conditions'> }) {
  const labels = conditionLabels(code);
  if (labels.length === 0) return null;
  return (
    <span className="k-pass-conds" role="list" aria-label="Conditions du code">
      {labels.map(label => <span key={label} className="k-pass-cond" role="listitem">{label}</span>)}
    </span>
  );
}

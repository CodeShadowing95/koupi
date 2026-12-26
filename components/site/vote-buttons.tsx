'use client';
import type { Code } from '@/lib/data';
import { CodeThumbs } from '@/components/site/code-thumbs';
import { ReportButton } from '@/components/site/report-button';

/** « Ça a marché ? » suivi des pouces, sur le fond de la page (fiche outil). Mêmes pouces que sur les coupons. */
export function VoteButtons({ code }: { code: Pick<Code, 'id' | 'code' | 'votes' | 'success'> }) {
  return (
    <div className="k-vote">
      <span>Ça a marché ?</span>
      <CodeThumbs code={code} dark />
      <ReportButton codeId={code.id} dark />
    </div>
  );
}

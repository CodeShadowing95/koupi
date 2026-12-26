import type { ReactNode } from 'react';

/** Une section de la page : un titre de niveau 2 et son contenu. Chaque sujet de la page est une section à part,
 * pour qu'un nouveau sujet s'ajoute sans toucher aux autres. */
export function AiSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="k-ai-section" aria-labelledby={`ai-${id}`}>
      <h2 id={`ai-${id}`}>{title}</h2>
      {children}
    </section>
  );
}

/** Bloc de code qui défile en largeur sur téléphone ; le clavier peut y entrer (tabIndex) pour le faire défiler. */
export function CodeBlock({ label, children }: { label: string; children: string }) {
  return (
    <pre className="k-ai-code" tabIndex={0} aria-label={label}>
      <code>{children}</code>
    </pre>
  );
}

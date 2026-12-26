// Adresses des pages publiques (en anglais). Le texte affiché, lui, reste en français.
export const routes = {
  /** Page principale : la page Explorer (colonne de rayons, recherche, grille de coupons). */
  home: '/',
  /** Présentation de Merkod (l'ancienne page d'accueil) : la règle pro-créateurs, comment ça marche. */
  about: '/about',
  blackFriday: '/black-friday',
  christmas: '/noel',
  sales: '/soldes',
  categories: '/categories',
  category: (slug: string) => `/categories/${slug}`,
  tool: (slug: string) => `/tools/${slug}`,
  /** Page d'un créateur, à la façon des chaînes YouTube : /@son-nom. Servie par app/(explore)/creators/[slug] (réécriture). */
  creator: (slug: string) => `/@${slug}`,
  /** La page principale ouverte sur une famille, une recherche ou un créateur (mêmes paramètres que l'Explorer). */
  explore: (filter: { family?: string; q?: string; creator?: string } = {}) => {
    const query = new URLSearchParams(Object.entries(filter).filter((entry): entry is [string, string] => Boolean(entry[1]))).toString();
    return query ? `/?${query}` : '/';
  },
  search: (query: string) => `/search?q=${encodeURIComponent(query)}`,
  submit: (toolSlug?: string) => (toolSlug ? `/submit?tool=${encodeURIComponent(toolSlug)}` : '/submit'),
  /** Page d'accueil des créateurs, avec les chiffres de sa page quand il arrive depuis « C'est ta page ? ». */
  forCreators: (slug?: string) => (slug ? `/for-creators?c=${encodeURIComponent(slug)}` : '/for-creators'),
  /** Espace du créateur connecté. */
  creatorSpace: '/creator',
  /** Page « Ton avis » : remarques, idées et problèmes des visiteurs. */
  feedback: '/feedback',
  transparency: '/transparency',
  /** Page « Merkod pour les assistants IA » : l'API publique v1 expliquée, avec des exemples de requêtes. */
  forAi: '/for-ai',
  legal: '/legal',
  privacy: '/privacy',
} as const;

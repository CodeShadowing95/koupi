import { getDb } from '@/db';
import { listCodeReports } from '@/lib/code-reports-db';
import { ReportsView } from './reports-view';

export const metadata = { title: 'Signalements · Admin Merkod' };

export const dynamic = 'force-dynamic';

// Lecture directe : la file est toujours à jour. L'IP hachée des visiteurs n'est jamais lue ici.
export default async function Page() {
  return <ReportsView items={await listCodeReports(getDb())} />;
}

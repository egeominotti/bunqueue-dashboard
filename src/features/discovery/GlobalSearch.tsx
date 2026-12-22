import { useMemo } from 'react';
import { Button } from '@/components/ui/Button';
import { LoadingState } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/PageHeader';
import { usePageSearchParams } from '@/lib/usePageSearchParams';
import { DiscoveryFilters } from './DiscoveryFilters';
import { DiscoveryResults } from './DiscoveryResults';
import { SavedViews } from './SavedViewControls';
import { queryFromSearch, queryToSearch } from './savedViews';
import { useDiscovery } from './useDiscovery';

export function GlobalSearch() {
  const [params, setParams] = usePageSearchParams();
  const searchKey = params.toString();
  const query = useMemo(() => queryFromSearch(searchKey), [searchKey]);
  const { report, loading, reload } = useDiscovery(query);
  const change = (next: typeof query) => {
    const normalized =
      next.state && next.state !== 'failed' && next.state !== 'dlq'
        ? { ...next, includeDlq: undefined }
        : next;
    setParams(queryToSearch(normalized), { replace: true });
  };
  const loadView = (next: typeof query) => setParams(queryToSearch(next));
  return (
    <div className="space-y-4">
      <PageHeader
        title="Global search"
        description="Discover jobs across configured Bunqueue profiles. Scans are bounded live reads."
        actions={<Button onClick={reload}>Scan again</Button>}
      />
      <DiscoveryFilters query={query} onChange={change} />
      <SavedViews query={query} onLoad={loadView} />
      {loading && <LoadingState label="Scanning configured profiles…" />}
      {report && <DiscoveryResults report={report} />}
    </div>
  );
}

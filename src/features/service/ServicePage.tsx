import { useState } from 'react';
import { Segmented } from '../../components/ui';
import { useOps } from '../../app/store';
import { GalleyView } from './GalleyView';
import { RequestsView } from './RequestsView';

type View = 'requests' | 'galley';

export function ServicePage() {
  const { state } = useOps();
  const [view, setView] = useState<View>(() => (sessionStorage.getItem('aerocabin-service-view') as View) || 'requests');
  const openCount = state.requests.filter((r) => r.status !== 'resolved').length;
  const change = (v: View) => {
    setView(v);
    sessionStorage.setItem('aerocabin-service-view', v);
  };
  return (
    <div className="page">
      <div className="page-head">
        <h1>Service</h1>
        <Segmented
          label="Service view"
          value={view}
          onChange={change}
          options={[
            { id: 'requests', label: 'Requests', count: openCount },
            { id: 'galley', label: 'Meals & galley' },
          ]}
        />
      </div>
      {view === 'requests' ? <RequestsView /> : <GalleyView />}
    </div>
  );
}

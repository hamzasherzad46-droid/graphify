import { lazy, Suspense } from 'react';
import type { CampusMapProps } from './campus-map';

// The map engine is large, so the browser only downloads it when the Campus tab opens.
const CampusMap = lazy(() => import('./campus-map'));

export default function CampusMapView(props: CampusMapProps) {
  return (
    <Suspense fallback={null}>
      <CampusMap {...props} />
    </Suspense>
  );
}

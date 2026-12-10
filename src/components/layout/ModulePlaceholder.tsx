import type { ReactNode } from 'react';
import { Construction } from 'lucide-react';
import { Card, EmptyState } from '../ui';

/**
 * Honest placeholder for a section whose module has not been built yet.
 * It shows what the section will hold and offers no controls.
 */
export function ModulePlaceholder({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <EmptyState
        icon={<Construction size={20} aria-hidden="true" />}
        title={`${title} is not available yet`}
        description={children}
      />
    </Card>
  );
}

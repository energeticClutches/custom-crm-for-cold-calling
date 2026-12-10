import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/cn';

export function Spinner({ size = 16, className }: { size?: number; className?: string }) {
  return <Loader2 aria-hidden="true" size={size} className={cn('animate-spin', className)} />;
}

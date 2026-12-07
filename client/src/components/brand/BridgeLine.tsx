import type { CSSProperties } from 'react';
import { cn } from '@/lib/utils';

/**
 * The Bridge Line (brand section 04): a 2px deck with a pier every 44px (every 14px when dense).
 * It always spans the full width of its container, never carries text, and takes the brand metal:
 * Soft Gold on dark, Dark Grey on light. Decorative, so hidden from screen readers.
 *
 * Inside a revealed block (see useReveal) it draws itself from the start of the line.
 */
export function BridgeLine({ dense = false, className }: { dense?: boolean; className?: string }) {
  const span = dense ? 14 : 44;
  const style = {
    backgroundImage: `repeating-linear-gradient(to right, currentColor 0 2px, transparent 2px ${span}px)`,
    backgroundSize: '100% 9px',
    backgroundRepeat: 'no-repeat',
    backgroundPosition: 'left bottom',
  } satisfies CSSProperties;

  return (
    <div aria-hidden="true" className={cn('relative h-[11px] w-full text-metal', className)}>
      <div data-draw className="absolute inset-0">
        <div className="absolute inset-x-0 bottom-0 h-[2px] bg-current" />
        <div className="absolute inset-0 rtl:-scale-x-100" style={style} />
        <div className="absolute end-0 bottom-0 h-[11px] w-[2px] bg-current" />
      </div>
    </div>
  );
}

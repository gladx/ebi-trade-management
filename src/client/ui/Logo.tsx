import { useId } from 'react';

import { BRAND_LATIN } from '../../shared/copy';
import {
  LOGO_GLOBE_TRANSFORM,
  LOGO_GRID,
  LOGO_ORBIT,
  LOGO_PLANE,
  LOGO_PLANE_TRANSFORM,
  LOGO_VIEWBOX,
} from '../../shared/logo';
import { cn } from './cn';

/** Nasab Cargo's mark (geometry in src/shared/logo.ts). */
export function LogoMark({
  className,
  color = 'currentColor',
  title,
}: {
  className?: string;
  /** The ink; currentColor follows the text colour. */
  color?: string;
  /** Read out when the mark stands alone. */
  title?: string;
}) {
  const mask = `nasab-globe-${useId().replace(/[^a-zA-Z0-9-]/g, '')}`;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={LOGO_VIEWBOX}
      className={cn('block flex-none', className)}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <defs>
        <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="150">
          <rect width="200" height="150" fill="#fff" />
          <path d={LOGO_GRID} fill="none" stroke="#000" strokeWidth="3.4" strokeLinecap="round" />
        </mask>
      </defs>
      <path d={LOGO_ORBIT} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round" />
      <g transform={LOGO_GLOBE_TRANSFORM}>
        <circle cx="100" cy="72" r="25" fill={color} mask={`url(#${mask})`} />
      </g>
      <path d={LOGO_PLANE} fill={color} transform={LOGO_PLANE_TRANSFORM} />
    </svg>
  );
}

/** The mark above «Nasab Cargo», as on the brand's artwork. */
export function Logo({ className, color }: { className?: string; color?: string }) {
  return (
    <span
      className={cn('inline-flex flex-col items-center', className)}
      style={color ? { color } : undefined}
    >
      <LogoMark className="w-[78%]" />
      <span dir="ltr" className="-mt-[6%] text-[1em] font-semibold tracking-[.01em] italic">
        {BRAND_LATIN}
      </span>
    </span>
  );
}

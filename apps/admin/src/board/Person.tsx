import { cn } from '@barff/ui';
import { useState } from 'react';

function initials(name: string): string {
  const p = name.trim().split(/\s+/).filter(Boolean);
  return ((p[0]?.[0] ?? '') + (p[1]?.[0] ?? '')).toUpperCase() || '?';
}

/** Xodim rasmi (yoki bosh harflar). */
export function Person({
  name,
  avatarUrl,
  className,
}: {
  name: string;
  avatarUrl: string | null;
  className?: string;
}) {
  const [broken, setBroken] = useState(false);
  return (
    <span
      aria-hidden
      className={cn(
        'grid size-10 shrink-0 place-items-center overflow-hidden rounded-full bg-primary-soft text-sm font-bold text-primary',
        className,
      )}
    >
      {avatarUrl && !broken ? (
        <img
          src={avatarUrl}
          alt=""
          className="size-full object-cover"
          loading="lazy"
          onError={() => {
            setBroken(true);
          }}
        />
      ) : (
        initials(name)
      )}
    </span>
  );
}

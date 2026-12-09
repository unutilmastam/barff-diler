import type { StaffUser } from '@barff/shared';
import { cn } from '@barff/ui';
import { useState } from 'react';

/** Ism bosh harflari: "Aliyev Sardor" → "AS". */
function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '';
  const second = parts[1]?.[0] ?? '';
  return (first + second).toUpperCase() || '?';
}

const toneByRole: Record<StaffUser['role'], string> = {
  AGENT: 'bg-primary-soft text-primary',
  WAREHOUSE: 'bg-st-picking-bg text-st-picking',
  COURIER: 'bg-st-way-bg text-st-way',
  MANAGER: 'bg-info-soft text-info',
};

const sizes = {
  md: 'size-11 text-sm',
  lg: 'size-20 text-2xl',
} as const;

/** Xodim rasmi; rasm bo'lmasa (yoki yuklanmasa) — bosh harflar. */
export function StaffAvatar({
  user,
  size = 'md',
  className,
}: {
  user: Pick<StaffUser, 'fullName' | 'avatarUrl' | 'role'>;
  size?: keyof typeof sizes;
  className?: string;
}) {
  const [broken, setBroken] = useState<string | null>(null);
  const src = user.avatarUrl && broken !== user.avatarUrl ? user.avatarUrl : null;
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-semibold tracking-tight ring-1 ring-border',
        sizes[size],
        !src && toneByRole[user.role],
        className,
      )}
      aria-hidden
    >
      {src ? (
        <img
          src={src}
          alt=""
          className="size-full object-cover"
          loading="lazy"
          decoding="async"
          onError={() => {
            setBroken(src);
          }}
        />
      ) : (
        initialsOf(user.fullName)
      )}
    </span>
  );
}

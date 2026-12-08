import { Skeleton, SkeletonGroup } from '@barff/ui';
import { pageMessagesReady } from '../i18n';
import { lazy, Suspense, type ComponentType, type FunctionComponent } from 'react';

/** Sahifa chunki yuklanguncha — umumiy skeleton (docs/06: har ekran yuklanish holatiga ega). */
export function PageFallback() {
  return (
    <SkeletonGroup className="flex flex-col gap-3 p-4 md:p-6">
      <Skeleton className="h-8 w-1/3" />
      <Skeleton className="h-28" />
      <Skeleton className="h-28" />
    </SkeletonGroup>
  );
}

const preloaders: (() => Promise<unknown>)[] = [];

/**
 * Marshrut bo'yicha kod bo'lish (docs/15 §C.1): sahifa alohida chunk bo'ladi.
 * `lazyPage(() => import('./catalog/CatalogPage'), 'CatalogPage')`
 */
export function lazyPage<K extends string, M extends Record<K, ComponentType>>(
  load: () => Promise<M>,
  name: K,
): FunctionComponent {
  let pending: Promise<M> | null = null;
  const loadOnce = () => (pending ??= Promise.all([load(), pageMessagesReady()]).then(([m]) => m));
  preloaders.push(loadOnce);
  const Lazy = lazy(async (): Promise<{ default: ComponentType }> => ({
    default: (await loadOnce())[name],
  }));
  function LazyPage() {
    return (
      <Suspense fallback={<PageFallback />}>
        <Lazy />
      </Suspense>
    );
  }
  LazyPage.displayName = `Lazy(${name})`;
  return LazyPage;
}

/**
 * Ilova ochilib, brauzer bo'shaganda qolgan sahifalarni oldindan yuklaydi — keyingi o'tish
 * darhol bo'ladi (docs/15 §C.1 prefetch). Xatolar e'tiborsiz (offline — SW keshidan).
 */
export function preloadPagesWhenIdle(): void {
  if (typeof window === 'undefined') return;
  const run = () => {
    for (const p of preloaders) void p().catch(() => undefined);
  };
  if ('requestIdleCallback' in window) window.requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 2000);
}

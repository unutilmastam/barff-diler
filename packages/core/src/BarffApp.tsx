import { APPS } from '@barff/shared';
import { UIProvider } from '@barff/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from '@tanstack/react-router';
import type { i18n } from 'i18next';
import { useEffect } from 'react';
import { I18nextProvider } from 'react-i18next';
import { CoreProvider } from './auth/context';
import { AuthSession } from './auth/session';
import { initI18n } from './i18n';
import { createAppRouter, type AppRouter } from './router/createAppRouter';
import { preloadPagesWhenIdle } from './router/lazyPage';
import { DefinitionProvider, type AppDefinition } from './router/definition';

export interface BarffAppContext {
  def: AppDefinition;
  session: AuthSession;
  queryClient: QueryClient;
  i18n: i18n;
  router: AppRouter;
}

/** Ilova uchun barcha xizmatlarni yaratadi (main.tsx da bir marta). */
export function createBarffApp(def: AppDefinition, basepath: string): BarffAppContext {
  const session = new AuthSession();
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: true },
    },
  });
  const i18nInstance = initI18n();
  // Login'dan keyin server'dagi til tanlovi qo'llanadi.
  session.subscribe(() => {
    const locale = session.user?.locale;
    if (locale && locale !== i18nInstance.language) void i18nInstance.changeLanguage(locale);
  });
  // Sessiya o'zgarsa (kirish/chiqish) — marshrut himoyalari qayta tekshiriladi.
  let lastStatus = session.getState().status;
  const router = createAppRouter(def, { session, queryClient, basepath });
  session.subscribe(() => {
    const status = session.getState().status;
    if (status !== lastStatus) {
      lastStatus = status;
      if (status === 'anonymous') queryClient.clear();
      void router.invalidate();
    }
  });
  return { def, session, queryClient, i18n: i18nInstance, router };
}

export function BarffApp({ ctx }: { ctx: BarffAppContext }) {
  useEffect(() => {
    preloadPagesWhenIdle();
  }, []);
  return (
    <I18nextProvider i18n={ctx.i18n}>
      <UIProvider>
        <QueryClientProvider client={ctx.queryClient}>
          <CoreProvider session={ctx.session} app={APPS[ctx.def.id]}>
            <DefinitionProvider value={ctx.def}>
              <RouterProvider router={ctx.router} />
            </DefinitionProvider>
          </CoreProvider>
        </QueryClientProvider>
      </UIProvider>
    </I18nextProvider>
  );
}

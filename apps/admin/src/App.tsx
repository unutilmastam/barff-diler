import { Card, Icon, Logo, ThemeToggle } from '@barff/ui';
import { APP_DESCRIPTION, APP_NAME } from './config';

export function App() {
  return (
    <main className="grid min-h-dvh place-items-center px-5 pt-safe pb-safe">
      <Card className="flex w-full max-w-md flex-col items-center gap-4 text-center">
        <Logo className="h-12" />
        <div className="grid size-20 place-items-center rounded-full bg-primary-soft text-primary">
          <Icon.OrderTimeline size={40} />
        </div>
        <h1 className="font-heading text-3xl">{APP_NAME}</h1>
        <p className="text-2">{APP_DESCRIPTION}</p>
        <ThemeToggle />
      </Card>
    </main>
  );
}

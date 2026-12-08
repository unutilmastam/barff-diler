import { APP_DESCRIPTION, APP_NAME } from './config';

export function App() {
  return (
    <main className="page">
      <h1 className="page__title">{APP_NAME}</h1>
      <p className="page__text">{APP_DESCRIPTION}</p>
    </main>
  );
}

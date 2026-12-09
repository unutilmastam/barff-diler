/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Yandex Maps JS API v3 kaliti (domen bilan cheklangan; GitHub Actions secret orqali build vaqtida). */
  readonly VITE_YANDEX_MAPS_KEY?: string;
}

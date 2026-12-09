import { IconButton } from '@barff/ui';
import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Sarlavhadagi "orqaga": tarix bo'lsa — orqaga, aks holda `fallback` sahifaga. */
export function BackButton({ fallback }: { fallback: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <IconButton
      variant="ghost"
      label={t('common.back')}
      icon={<ArrowLeft aria-hidden className="size-5" />}
      onClick={() => {
        if (window.history.length > 1) window.history.back();
        else void navigate({ to: fallback });
      }}
    />
  );
}

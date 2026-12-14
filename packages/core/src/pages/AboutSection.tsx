import { ListGroup, ListRow } from '@barff/ui';
import { ExternalLink, MessageCircle, Send, Smartphone } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CREATOR_TELEGRAM, telegramUrl } from '../about';
import { APP_VERSION } from '../version';

/** B35: Sozlamalar → "Ilova haqida": xato haqida xabar berish, yaratuvchi Telegrami, versiya. */
export function AboutSection({ telegram = CREATOR_TELEGRAM }: { telegram?: string | null }) {
  const { t } = useTranslation();
  return (
    <ListGroup title={t('settings.about')}>
      <div className="flex gap-3 px-4 py-3.5">
        <span
          aria-hidden
          className="grid size-8 shrink-0 place-items-center rounded-sm bg-primary-soft text-primary [&_svg]:size-4.5"
        >
          <MessageCircle />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-semibold text-1">{t('settings.aboutTitle')}</p>
          <p className="mt-1 text-sm leading-snug text-2">{t('settings.aboutText')}</p>
        </div>
      </div>
      {telegram ? (
        <a
          href={telegramUrl(telegram)}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-13 items-center gap-3 px-4 py-2 transition-colors duration-(--dur-fast) hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none active:bg-surface-3"
        >
          <span
            aria-hidden
            className="grid size-8 shrink-0 place-items-center rounded-sm bg-info-soft text-info [&_svg]:size-4.5"
          >
            <Send />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[15px] font-medium text-1">
              {t('settings.aboutTelegram')}
            </span>
            <span className="block truncate text-[13px] text-link">
              @{telegram.replace(/^@/, '')}
            </span>
          </span>
          <ExternalLink aria-hidden className="size-4.5 shrink-0 text-3" />
        </a>
      ) : null}
      <ListRow
        icon={<Smartphone />}
        title={t('settings.version')}
        trailing={<span className="figure">{APP_VERSION}</span>}
      />
    </ListGroup>
  );
}

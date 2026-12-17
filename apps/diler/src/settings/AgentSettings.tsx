import { errorMessage, useSession } from '@barff/core';
import { bonusEnabled } from '@barff/shared';
import { Icon, ListButtonRow, ListGroup, cn, toast } from '@barff/ui';
import { useNavigate } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { agentConfigQuery } from '../orders/api';
import { setBonusMode, useBonusMode } from '../orders/bonus-mode';
import { setLedgerMode, useLedgerMode } from '../orders/ledger-mode';

/** Sozlamalar → "Statistika" (B42), "Daftardan kiritish" (B71), "Bonus" (B75). */
export function AgentSettings() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const session = useSession();
  const saved = useLedgerMode();
  // Darhol javob (optimistik); server javobi kelguncha shu qiymat.
  const [pending, setPending] = useState<boolean | null>(null);
  const ledger = pending ?? saved;
  return (
    <>
      <ListGroup title={t('nav.stats')}>
        <ListButtonRow
          icon={<Icon.SetStats />}
          iconTone="primary"
          title={t('nav.analytics')}
          trailing={<ChevronRight aria-hidden className="size-4.5" />}
          onClick={() => void navigate({ to: '/stats' })}
        />
      </ListGroup>
      <ListGroup title={t('ledger.group')}>
        <ListButtonRow
          role="switch"
          aria-checked={ledger}
          icon={<Icon.SetLedger />}
          iconTone="warning"
          title={t('ledger.toggle')}
          subtitle={ledger ? t('ledger.toggleOn') : t('ledger.toggleOff')}
          trailing={<SwitchKnob on={ledger} />}
          disabled={pending !== null}
          onClick={() => {
            const next = !ledger;
            setPending(next);
            setLedgerMode(session, next)
              .catch((e: unknown) => {
                toast.error(errorMessage(t, e));
              })
              .finally(() => {
                setPending(null);
              });
          }}
        />
      </ListGroup>
      <BonusSetting />
    </>
  );
}

/** B75: admin ruxsat bergan bo'lsagina ko'rinadi. */
function BonusSetting() {
  const { t } = useTranslation();
  const session = useSession();
  const config = useQuery(agentConfigQuery(session));
  const saved = useBonusMode();
  const [pending, setPending] = useState<boolean | null>(null);
  const rule = config.data?.bonus;
  if (!rule || !bonusEnabled(rule)) return null;
  const on = pending ?? saved;
  return (
    <ListGroup title={t('bonus.setting')}>
      <ListButtonRow
        role="switch"
        aria-checked={on}
        icon={<Icon.SetGift />}
        iconTone="pink"
        title={t('bonus.setting')}
        subtitle={(['order', 'product'] as const)
          .filter((k) => rule[k].enabled)
          .map((k) =>
            t(`bonus.hint.${k}`, { every: rule[k].everyPacks, bonus: rule[k].bonusPacks }),
          )
          .join(' · ')}
        trailing={<SwitchKnob on={on} />}
        disabled={pending !== null}
        onClick={() => {
          const next = !on;
          setPending(next);
          setBonusMode(session, next)
            .catch((e: unknown) => {
              toast.error(errorMessage(t, e));
            })
            .finally(() => {
              setPending(null);
            });
        }}
      />
    </ListGroup>
  );
}

function SwitchKnob({ on }: { on: boolean }): ReactNode {
  return (
    <span
      aria-hidden
      className={cn(
        'relative inline-flex h-7.5 w-12.5 shrink-0 items-center rounded-full p-0.5 transition-colors duration-(--dur)',
        on ? 'bg-primary' : 'bg-surface-3',
      )}
    >
      <span
        className={cn(
          'size-6.5 rounded-full bg-surface shadow-sm ring-1 ring-border transition-transform duration-(--dur) dark:bg-fg',
          on && 'translate-x-5',
        )}
      />
    </span>
  );
}

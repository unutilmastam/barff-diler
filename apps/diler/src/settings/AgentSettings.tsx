import { ListButtonRow, ListGroup } from '@barff/ui';
import { useNavigate } from '@tanstack/react-router';
import { ChartNoAxesColumn, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Sozlamalar → "Statistika" (B42): pastki menyudan shu yerga ko'chirildi. */
export function AgentSettings() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <ListGroup title={t('nav.stats')}>
      <ListButtonRow
        icon={<ChartNoAxesColumn />}
        iconTone="primary"
        title={t('nav.myStats')}
        trailing={<ChevronRight aria-hidden className="size-4.5" />}
        onClick={() => void navigate({ to: '/stats' })}
      />
    </ListGroup>
  );
}

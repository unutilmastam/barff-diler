import { FAIL_REASONS, type FailReason } from '@barff/shared';
import { Button, ChoiceList, Sheet, Textarea, haptic, toast } from '@barff/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useCourierTransition } from './hooks';

/** "Yetkazilmadi" (docs/02 §4.5): tayyor sabablar, "Boshqa" — izoh majburiy. */
export function FailSheet({
  order,
  open,
  onClose,
  onDone,
}: {
  order: { id: string; version: number; number: string };
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<FailReason | null>(null);
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const fail = useCourierTransition({
    onSuccess: () => {
      haptic(30);
      toast.success(t('courier.failSheet.success'));
      onDone();
    },
  });
  const needNote = reason === 'OTHER' && note.trim().length === 0;

  return (
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      side="bottom"
      title={t('courier.failSheet.title')}
    >
      <form
        className="flex flex-col gap-4 pb-4"
        onSubmit={(e) => {
          e.preventDefault();
          setTouched(true);
          if (!reason || needNote) return;
          fail.mutate({
            order,
            body: {
              to: 'FAILED',
              failReason: reason,
              ...(note.trim() ? { note: note.trim() } : {}),
            },
          });
        }}
      >
        <ChoiceList
          aria-label={t('courier.failSheet.title')}
          tone="danger"
          value={reason}
          onValueChange={setReason}
          items={FAIL_REASONS.map((r) => ({
            value: r,
            label: t(`courier.failSheet.reasons.${r}`),
          }))}
        />
        <Textarea
          label={t('courier.failSheet.note')}
          value={note}
          maxLength={500}
          rows={2}
          onChange={(e) => {
            setNote(e.target.value);
          }}
          {...(touched && needNote ? { error: t('courier.failSheet.noteRequired') } : {})}
        />
        <Button
          type="submit"
          variant="danger"
          size="lg"
          fullWidth
          disabled={!reason}
          loading={fail.isPending}
        >
          {t('courier.failSheet.submit')}
        </Button>
      </form>
    </Sheet>
  );
}

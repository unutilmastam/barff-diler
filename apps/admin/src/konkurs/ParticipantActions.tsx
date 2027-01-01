import { useSession } from '@barff/core';
import type { KonkursModerate, KonkursParticipant } from '@barff/shared';
import { Button, ConfirmDialog, Switch, Textarea, toast } from '@barff/ui';
import { useQueryClient } from '@tanstack/react-query';
import { Ban, CircleCheck, ShieldAlert, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { z } from 'zod';

/**
 * B121: ishtirokchini boshqarish — tasdiqlash, shubhali, rad etish (sabab bilan), o'chirish.
 * "Botda xabar berish" yoqilsa, ishtirokchiga bot orqali xabar boradi.
 */
const ok = z.object({ ok: z.literal(true) });
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Xatolik');

export function ParticipantActions({ p, onDone }: { p: KonkursParticipant; onDone: () => void }) {
  const session = useSession();
  const qc = useQueryClient();
  const [reason, setReason] = useState('');
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [askDelete, setAskDelete] = useState(false);

  const done = async (msg: string) => {
    toast.success(msg);
    await qc.invalidateQueries({ queryKey: ['konkurs'] });
    onDone();
  };
  const moderate = async (status: KonkursModerate['status'], msg: string) => {
    setBusy(status);
    try {
      await session.request(`/konkurs/participants/${String(p.id)}/status`, ok, {
        method: 'POST',
        body: { status, note: status === 'cancelled' ? reason.trim() : '', notify },
      });
      await done(msg);
    } catch (e) {
      toast.error(errText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3">
      <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
        <span>Ishtirokchiga botda xabar berish</span>
        <Switch aria-label="Botda xabar berish" checked={notify} onCheckedChange={setNotify} />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="success"
          disabled={p.status === 'active'}
          loading={busy === 'active'}
          onClick={() => void moderate('active', 'Tasdiqlandi')}
        >
          <CircleCheck aria-hidden size={18} /> Tasdiqlash
        </Button>
        <Button
          variant="soft"
          disabled={p.status === 'suspicious'}
          loading={busy === 'suspicious'}
          onClick={() => void moderate('suspicious', 'Shubhali deb belgilandi')}
        >
          <ShieldAlert aria-hidden size={18} /> Shubhali
        </Button>
      </div>
      <Textarea
        label="Rad etish sababi (ixtiyoriy)"
        value={reason}
        maxLength={250}
        rows={2}
        placeholder="Masalan: rasmda BARFF mahsuloti ko‘rinmaydi"
        onChange={(e) => {
          setReason(e.target.value);
        }}
      />
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="danger"
          disabled={p.status === 'cancelled'}
          loading={busy === 'cancelled'}
          onClick={() => void moderate('cancelled', 'Rad etildi')}
        >
          <Ban aria-hidden size={18} /> Rad etish
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            setAskDelete(true);
          }}
        >
          <Trash2 aria-hidden size={18} /> O‘chirish
        </Button>
      </div>
      <ConfirmDialog
        open={askDelete}
        onOpenChange={setAskDelete}
        tone="danger"
        title={`${p.code} o‘chirilsinmi?`}
        description="Raqami, rasmi (Telegram kanaldan ham), ismi va telefoni o‘chadi. Odam botdan qaytadan ro‘yxatdan o‘tib qatnasha oladi."
        confirmLabel="O‘chirish"
        onConfirm={async () => {
          try {
            await session.request(
              `/konkurs/participants/${String(p.id)}${notify ? '?notify=1' : ''}`,
              ok,
              { method: 'DELETE' },
            );
            setAskDelete(false);
            await done('O‘chirildi');
          } catch (e) {
            toast.error(errText(e));
            throw e;
          }
        }}
      />
    </div>
  );
}

import { AuthImage, useSession } from '@barff/core';
import { konkursPrizesSchema, type KonkursPrize } from '@barff/shared';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  Sheet,
  Skeleton,
  Textarea,
  compressImage,
  toast,
} from '@barff/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift, ImagePlus, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { z } from 'zod';

/**
 * B119: konkurs sovg'alari. Rasm qo'yilgan sovg'ani botga kirgan har bir mijoz ko'radi
 * (/start va «Sovg'alar» tugmasi). Tahrir — ADMIN va OWNER (serverda tekshiriladi).
 */
const KEY = ['konkurs', 'prizes'] as const;
const ok = z.object({ ok: z.literal(true) });
const imgUrl = (p: KonkursPrize) =>
  `/konkurs/prizes/${String(p.id)}/image?v=${encodeURIComponent(p.updatedAt)}`;
const errText = (e: unknown) => (e instanceof Error ? e.message : 'Xatolik');

function toBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => {
      const s = typeof r.result === 'string' ? r.result : '';
      resolve(s.slice(s.indexOf(',') + 1));
    };
    r.onerror = () => {
      reject(new Error('Rasmni o‘qib bo‘lmadi'));
    };
    r.readAsDataURL(b);
  });
}

export function Prizes({ canEdit }: { canEdit: boolean }) {
  const session = useSession();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => session.request('/konkurs/prizes', konkursPrizesSchema, { signal }),
  });
  const [edit, setEdit] = useState<KonkursPrize | 'new' | null>(null);
  const [del, setDel] = useState<KonkursPrize | null>(null);
  const items = q.data?.items ?? [];

  return (
    <Card padding="lg" className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <h2 className="flex flex-1 items-center gap-2 font-heading text-lg">
          <Gift aria-hidden size={20} className="text-warning" /> Sovg‘alar
        </h2>
        {canEdit && q.data && items.length < q.data.max ? (
          <Button
            size="sm"
            onClick={() => {
              setEdit('new');
            }}
          >
            <ImagePlus aria-hidden size={18} /> Qo‘shish
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-2">
        Rasm qo‘ying — botga kirgan mijozlar sovg‘ani rasmi bilan ko‘radi.
      </p>
      {q.isPending ? (
        <Skeleton className="h-40 w-full rounded-md" />
      ) : q.isError ? (
        <ErrorState
          title="Sovg‘alar olinmadi"
          onRetry={() => void q.refetch()}
          retrying={q.isFetching}
        />
      ) : items.length === 0 ? (
        <EmptyState icon={<Gift aria-hidden />} title="Hali sovg‘a qo‘shilmagan" />
      ) : (
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {items.map((p) => (
            <li key={p.id} className="overflow-hidden rounded-lg bg-surface-2">
              <AuthImage url={imgUrl(p)} alt={p.title} className="aspect-4/3 w-full object-cover" />
              <div className="flex items-start gap-2 p-3">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{p.title}</p>
                  {p.description ? <p className="text-sm text-2">{p.description}</p> : null}
                </div>
                {canEdit ? (
                  <>
                    <IconButton
                      label={`${p.title} — tahrirlash`}
                      variant="ghost"
                      icon={<Pencil aria-hidden size={18} />}
                      onClick={() => {
                        setEdit(p);
                      }}
                    />
                    <IconButton
                      label={`${p.title} — o‘chirish`}
                      variant="ghost"
                      icon={<Trash2 aria-hidden size={18} />}
                      onClick={() => {
                        setDel(p);
                      }}
                    />
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
      {edit ? (
        <PrizeSheet
          prize={edit === 'new' ? null : edit}
          onClose={() => {
            setEdit(null);
          }}
        />
      ) : null}
      <ConfirmDialog
        open={del !== null}
        onOpenChange={(o) => {
          if (!o) setDel(null);
        }}
        tone="danger"
        title={`«${del?.title ?? ''}» o‘chirilsinmi?`}
        description="Sovg‘a botda ko‘rinmay qoladi."
        confirmLabel="O‘chirish"
        onConfirm={async () => {
          if (!del) return;
          try {
            await session.request(`/konkurs/prizes/${String(del.id)}`, ok, { method: 'DELETE' });
            toast.success('Sovg‘a o‘chirildi');
            setDel(null);
            await qc.invalidateQueries({ queryKey: KEY });
          } catch (e) {
            toast.error(errText(e));
            throw e;
          }
        }}
      />
    </Card>
  );
}

function PrizeSheet({ prize, onClose }: { prize: KonkursPrize | null; onClose: () => void }) {
  const session = useSession();
  const qc = useQueryClient();
  const [title, setTitle] = useState(prize?.title ?? '');
  const [desc, setDesc] = useState(prize?.description ?? '');
  const [image, setImage] = useState<Blob | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  const save = useMutation({
    mutationFn: async () => {
      const body = {
        title: title.trim(),
        description: desc.trim() || null,
        ...(image ? { imageBase64: await toBase64(image) } : {}),
      };
      await session.request(prize ? `/konkurs/prizes/${String(prize.id)}` : '/konkurs/prizes', ok, {
        method: prize ? 'PUT' : 'POST',
        body,
      });
    },
    onSuccess: async () => {
      toast.success('Saqlandi — sovg‘a botda ko‘rinadi');
      await qc.invalidateQueries({ queryKey: KEY });
      onClose();
    },
    onError: (e) => {
      toast.error(errText(e));
    },
  });
  const valid = title.trim().length >= 2 && (prize !== null || image !== null);

  return (
    <Sheet
      open
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={prize ? 'Sovg‘ani tahrirlash' : 'Yangi sovg‘a'}
    >
      <div className="flex flex-col gap-4 pb-2">
        <label className="flex cursor-pointer flex-col items-center gap-2 overflow-hidden rounded-lg border-2 border-dashed border-border bg-surface-2 text-sm text-2 focus-within:outline-2 focus-within:outline-primary">
          {preview ? (
            <img src={preview} alt="" className="aspect-4/3 w-full object-cover" />
          ) : prize ? (
            <AuthImage url={imgUrl(prize)} alt="" className="aspect-4/3 w-full object-cover" />
          ) : (
            <span className="flex min-h-40 flex-col items-center justify-center gap-2">
              <ImagePlus aria-hidden size={32} /> Rasm tanlang
            </span>
          )}
          {preview || prize ? (
            <span className="pb-2 font-medium text-primary">Rasmni almashtirish</span>
          ) : null}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              compressImage(f, { maxSize: 1280, quality: 0.85, maxBytes: 1.5 * 1024 * 1024 })
                .then((b) => {
                  setImage(b);
                  setPreview(URL.createObjectURL(b));
                })
                .catch(() => {
                  toast.error('Rasmni o‘qib bo‘lmadi');
                });
            }}
          />
        </label>
        <Input
          label="Sovg‘a nomi"
          value={title}
          maxLength={120}
          placeholder="Masalan: Bosh sovg‘a — avtomobil"
          onChange={(e) => {
            setTitle(e.target.value);
          }}
        />
        <Textarea
          label="Izoh (ixtiyoriy)"
          value={desc}
          maxLength={500}
          rows={3}
          onChange={(e) => {
            setDesc(e.target.value);
          }}
        />
        <Button
          size="lg"
          disabled={!valid}
          loading={save.isPending}
          onClick={() => {
            save.mutate();
          }}
        >
          Saqlash
        </Button>
      </div>
    </Sheet>
  );
}

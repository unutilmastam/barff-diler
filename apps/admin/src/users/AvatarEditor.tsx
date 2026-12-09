import { errorMessage, useSession } from '@barff/core';
import type { StaffUser } from '@barff/shared';
import { Button, toast } from '@barff/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Camera, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { STAFF_KEY, removeStaffAvatar, uploadStaffAvatar } from './api';
import { StaffAvatar } from './StaffAvatar';

/** Xodim rasmi: tanlash (brauzerda kvadrat qilib siqiladi) va olib tashlash. */
export function AvatarEditor({ user }: { user: StaffUser }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const done = (u: StaffUser, key: 'staff.photoSaved' | 'staff.photoRemoved') => {
    setAvatarUrl(u.avatarUrl);
    void qc.invalidateQueries({ queryKey: STAFF_KEY });
    toast.success(t(key));
  };
  const upload = useMutation({
    mutationFn: (file: File) => uploadStaffAvatar(session, user.id, file),
    onSuccess: (u) => {
      done(u, 'staff.photoSaved');
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });
  const remove = useMutation({
    mutationFn: () => removeStaffAvatar(session, user.id),
    onSuccess: (u) => {
      done(u, 'staff.photoRemoved');
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });

  return (
    <div className="flex items-center gap-4">
      <StaffAvatar user={{ ...user, avatarUrl }} size="lg" />
      <div className="flex flex-wrap gap-2">
        <input
          ref={input}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) upload.mutate(file);
          }}
        />
        <Button
          type="button"
          variant="secondary"
          iconLeft={<Camera aria-hidden />}
          loading={upload.isPending}
          onClick={() => input.current?.click()}
        >
          {avatarUrl ? t('staff.photoChange') : t('staff.photoAdd')}
        </Button>
        {avatarUrl ? (
          <Button
            type="button"
            variant="ghost"
            className="text-danger"
            iconLeft={<Trash2 aria-hidden />}
            loading={remove.isPending}
            onClick={() => {
              remove.mutate();
            }}
          >
            {t('staff.photoRemove')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

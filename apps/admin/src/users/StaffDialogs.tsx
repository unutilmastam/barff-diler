import { errorMessage, isApiError, useSession } from '@barff/core';
import {
  PASSWORD_MIN,
  STAFF_ROLES,
  formatUzPhone,
  toE164UzPhone,
  type StaffRole,
  type StaffUser,
} from '@barff/shared';
import {
  Button,
  Dialog,
  Input,
  PasswordInput,
  PhoneInput,
  SegmentedControl,
  Sheet,
  toast,
} from '@barff/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, RefreshCw } from 'lucide-react';
import { useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  STAFF_KEY,
  appLinkFor,
  createStaff,
  setStaffPassword,
  suggestPassword,
  updateStaff,
} from './api';

/** Yaratilgan/yangilangan kirish ma'lumotlari — admin xodimga yetkazadi. */
export interface Credentials {
  user: StaffUser;
  password: string;
}

/** Belgilash katakchasi (≥ 44 px bosish maydoni). */
function CheckRow({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint: string;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg p-1">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => {
          onChange(e.target.checked);
        }}
        className="mt-1 size-5 shrink-0 accent-(--color-primary)"
      />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-xs text-3">{hint}</span>
      </span>
    </label>
  );
}

function PasswordField({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  error: string | null;
}) {
  const { t } = useTranslation();
  return (
    <div className="space-y-2">
      <PasswordInput
        label={t('staff.password')}
        hint={t('staff.passwordHint', { min: PASSWORD_MIN })}
        value={value}
        autoComplete="new-password"
        onChange={(e) => {
          onChange(e.target.value);
        }}
        error={error}
        showLabel={t('auth.showPassword')}
        hideLabel={t('auth.hidePassword')}
      />
      <Button
        type="button"
        variant="ghost"
        iconLeft={<RefreshCw aria-hidden />}
        onClick={() => {
          onChange(suggestPassword());
        }}
      >
        {t('staff.generate')}
      </Button>
    </div>
  );
}

/** Yangi xodim: rol, ism, telefon, parol (admin beradi), kuryer uchun mashina. */
export function CreateStaffSheet({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (c: Credentials) => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={t('staff.createTitle')}>
      {open ? <CreateForm onCreated={onCreated} /> : null}
    </Sheet>
  );
}

function CreateForm({ onCreated }: { onCreated: (c: Credentials) => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [role, setRole] = useState<StaffRole>('AGENT');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState(suggestPassword);
  const [vehicle, setVehicle] = useState('');
  const [mustChange, setMustChange] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<'name' | 'phone' | 'password', string>>>({});

  const m = useMutation({
    mutationFn: () =>
      createStaff(session, {
        role,
        fullName: fullName.trim(),
        phone,
        password,
        ...(role === 'COURIER' && vehicle.trim() ? { vehicle: vehicle.trim() } : {}),
        mustChangePassword: mustChange,
      }),
    onSuccess: (user) => {
      void qc.invalidateQueries({ queryKey: STAFF_KEY });
      onCreated({ user, password });
    },
    onError: (e) => {
      if (isApiError(e, 'CONFLICT')) setErrors({ phone: t('staff.phoneTaken') });
      else toast.error(errorMessage(t, e));
    },
  });

  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (fullName.trim().length < 2) next.name = t('staff.nameInvalid');
    if (!toE164UzPhone(phone)) next.phone = t('staff.phoneInvalid');
    if (password.length < PASSWORD_MIN)
      next.password = t('staff.passwordShort', { min: PASSWORD_MIN });
    setErrors(next);
    if (Object.keys(next).length === 0) m.mutate();
  };

  return (
    <form className="space-y-4" onSubmit={submit} noValidate>
      <div className="space-y-1.5">
        <p className="text-sm font-medium">{t('staff.role')}</p>
        <SegmentedControl
          aria-label={t('staff.role')}
          fullWidth
          value={role}
          onValueChange={(v) => {
            const r = STAFF_ROLES.find((x) => x === v);
            if (r) setRole(r);
          }}
          items={STAFF_ROLES.map((r) => ({ value: r, label: t(`roles.${r}`) }))}
        />
        <p className="text-xs text-3">{t(`staff.roleHint.${role}`)}</p>
      </div>
      <Input
        label={t('staff.fullName')}
        value={fullName}
        autoComplete="off"
        maxLength={120}
        onChange={(e) => {
          setFullName(e.target.value);
        }}
        error={errors.name ?? null}
      />
      <PhoneInput
        label={t('staff.phone')}
        hint={t('staff.phoneHint')}
        value={phone}
        onValueChange={(formatted) => {
          setPhone(formatted);
        }}
        error={errors.phone ?? null}
      />
      <PasswordField value={password} onChange={setPassword} error={errors.password ?? null} />
      {role === 'COURIER' ? (
        <Input
          label={t('staff.vehicle')}
          placeholder={t('staff.vehiclePlaceholder')}
          value={vehicle}
          maxLength={60}
          onChange={(e) => {
            setVehicle(e.target.value);
          }}
        />
      ) : null}
      <CheckRow
        checked={mustChange}
        onChange={setMustChange}
        label={t('staff.mustChange')}
        hint={t('staff.mustChangeHint')}
      />
      <Button type="submit" fullWidth size="lg" loading={m.isPending}>
        {t('staff.create')}
      </Button>
    </form>
  );
}

/** Tahrirlash: ism, telefon, (kuryer) mashina. */
export function EditStaffSheet({ user, onClose }: { user: StaffUser | null; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={user !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('staff.editTitle', { name: user?.fullName ?? '' })}
    >
      {user ? <EditForm key={user.id} user={user} onDone={onClose} /> : null}
    </Sheet>
  );
}

function EditForm({ user, onDone }: { user: StaffUser; onDone: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone);
  const [vehicle, setVehicle] = useState(user.vehicle ?? '');
  const [errors, setErrors] = useState<Partial<Record<'name' | 'phone', string>>>({});
  const m = useMutation({
    mutationFn: () =>
      updateStaff(session, user.id, {
        fullName: fullName.trim(),
        phone,
        ...(user.role === 'COURIER' ? { vehicle: vehicle.trim() || null } : {}),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: STAFF_KEY });
      toast.success(t('staff.saved'));
      onDone();
    },
    onError: (e) => {
      if (isApiError(e, 'CONFLICT')) setErrors({ phone: t('staff.phoneTaken') });
      else toast.error(errorMessage(t, e));
    },
  });
  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (fullName.trim().length < 2) next.name = t('staff.nameInvalid');
    if (!toE164UzPhone(phone)) next.phone = t('staff.phoneInvalid');
    setErrors(next);
    if (Object.keys(next).length === 0) m.mutate();
  };
  return (
    <form className="space-y-4" onSubmit={submit} noValidate>
      <Input
        label={t('staff.fullName')}
        value={fullName}
        maxLength={120}
        onChange={(e) => {
          setFullName(e.target.value);
        }}
        error={errors.name ?? null}
      />
      <PhoneInput
        label={t('staff.phone')}
        hint={t('staff.phoneChangeHint')}
        value={phone}
        onValueChange={(formatted) => {
          setPhone(formatted);
        }}
        error={errors.phone ?? null}
      />
      {user.role === 'COURIER' ? (
        <Input
          label={t('staff.vehicle')}
          placeholder={t('staff.vehiclePlaceholder')}
          value={vehicle}
          maxLength={60}
          onChange={(e) => {
            setVehicle(e.target.value);
          }}
        />
      ) : null}
      <Button type="submit" fullWidth size="lg" loading={m.isPending}>
        {t('staff.save')}
      </Button>
    </form>
  );
}

/** Yangi parol berish (eski parol va ochiq sessiyalar bekor bo'ladi). */
export function PasswordDialog({
  user,
  onClose,
  onDone,
}: {
  user: StaffUser | null;
  onClose: () => void;
  onDone: (c: Credentials) => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={user !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('staff.passwordTitle', { name: user?.fullName ?? '' })}
      description={t('staff.passwordText')}
    >
      {user ? <PasswordForm key={user.id} user={user} onDone={onDone} /> : null}
    </Dialog>
  );
}

function PasswordForm({ user, onDone }: { user: StaffUser; onDone: (c: Credentials) => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [password, setPassword] = useState(suggestPassword);
  const [mustChange, setMustChange] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: () =>
      setStaffPassword(session, user.id, { password, mustChangePassword: mustChange }),
    onSuccess: (u) => {
      void qc.invalidateQueries({ queryKey: STAFF_KEY });
      onDone({ user: u, password });
    },
    onError: (e) => {
      toast.error(errorMessage(t, e));
    },
  });
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (password.length < PASSWORD_MIN) {
          setError(t('staff.passwordShort', { min: PASSWORD_MIN }));
          return;
        }
        setError(null);
        m.mutate();
      }}
    >
      <PasswordField value={password} onChange={setPassword} error={error} />
      <CheckRow
        checked={mustChange}
        onChange={setMustChange}
        label={t('staff.mustChange')}
        hint={t('staff.mustChangeHint')}
      />
      <Button type="submit" fullWidth loading={m.isPending}>
        {t('staff.setPassword')}
      </Button>
    </form>
  );
}

/** Kirish ma'lumotlari: ilova manzili, telefon, parol — nusxa olib xodimga yuboriladi. */
export function CredentialsDialog({
  creds,
  onClose,
}: {
  creds: Credentials | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const text = creds
    ? t('staff.credsText', {
        name: creds.user.fullName,
        app: t(`staff.appName.${creds.user.role}`),
        url: appLinkFor(creds.user.role),
        phone: formatUzPhone(creds.user.phone),
        password: creds.password,
      })
    : '';
  return (
    <Dialog
      open={creds !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('staff.credsTitle')}
      description={t('staff.credsHint')}
    >
      {creds ? (
        <div className="space-y-4">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 rounded-lg bg-surface-2 p-4 text-sm">
            <dt className="text-3">{t('staff.app')}</dt>
            <dd className="break-all font-medium">{appLinkFor(creds.user.role)}</dd>
            <dt className="text-3">{t('staff.phone')}</dt>
            <dd className="font-medium tabular-nums">{formatUzPhone(creds.user.phone)}</dd>
            <dt className="text-3">{t('staff.password')}</dt>
            <dd className="font-mono text-base font-semibold" data-password>
              {creds.password}
            </dd>
          </dl>
          {creds.user.mustChangePassword ? (
            <p className="text-xs text-3">{t('staff.willChange')}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              iconLeft={<Copy aria-hidden />}
              onClick={() => {
                void navigator.clipboard
                  .writeText(text)
                  .then(() => {
                    toast.success(t('staff.copied'));
                  })
                  .catch(() => {
                    toast.error(t('staff.copyFailed'));
                  });
              }}
            >
              {t('staff.copy')}
            </Button>
            <Button variant="secondary" onClick={onClose}>
              {t('staff.done')}
            </Button>
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}

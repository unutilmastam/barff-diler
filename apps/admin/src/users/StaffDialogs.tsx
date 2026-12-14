import { errorMessage, isApiError, useSession } from '@barff/core';
import {
  LOGIN_NAME_RE,
  PASSWORD_MIN,
  isPlateComplete,
  parsePlate,
  extractUzLocalDigits,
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
  PlateInput,
  SegmentedControl,
  Sheet,
  toast,
} from '@barff/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, RefreshCw, Trash2 } from 'lucide-react';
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
import { AvatarEditor } from './AvatarEditor';

/** Yaratilgan/yangilangan kirish ma'lumotlari — admin xodimga yetkazadi. */
type FieldErrors = Partial<
  Record<'name' | 'phone' | 'login' | 'password' | 'ident' | 'vehicle', string>
>;
/** B49: raqam to'liqmi ("01 A 123 EA" / "01 123 ABC"). */
function plateOk(v: string): boolean {
  const p = parsePlate(v);
  return p !== null && isPlateComplete(p.region, p.number);
}

type IdentKey =
  | 'staff.phoneInvalid'
  | 'staff.loginInvalid'
  | 'staff.identRequired'
  | 'staff.phoneTaken'
  | 'staff.loginTaken';
type IdentErrors = Partial<Record<'phone' | 'login' | 'ident', IdentKey>>;

/** "+998" (raqamsiz) — bo'sh hisoblanadi: telefon ixtiyoriy. */
const phoneEmpty = (p: string) => extractUzLocalDigits(p) === '';

/** Telefon va login: ikkalasi ixtiyoriy, lekin kamida bittasi bo'lsin. */
function checkIdent(phone: string, login: string): IdentErrors {
  const out: IdentErrors = {};
  const hasPhone = !phoneEmpty(phone);
  const l = login.trim().toLowerCase();
  if (hasPhone && !toE164UzPhone(phone)) out.phone = 'staff.phoneInvalid';
  if (l && !LOGIN_NAME_RE.test(l)) out.login = 'staff.loginInvalid';
  if (!hasPhone && !l) out.ident = 'staff.identRequired';
  return out;
}

/** 409: qaysi maydon band (server `details.field`). */
function conflictErrors(e: unknown): IdentErrors | null {
  if (!isApiError(e, 'CONFLICT')) return null;
  const d = e.details;
  const field = d && typeof d === 'object' && 'field' in d ? d.field : null;
  return field === 'login' ? { login: 'staff.loginTaken' } : { phone: 'staff.phoneTaken' };
}

function useIdentErrors() {
  const { t } = useTranslation();
  return (keys: IdentErrors): FieldErrors => {
    const out: FieldErrors = {};
    if (keys.phone) out.phone = t(keys.phone);
    if (keys.login) out.login = t(keys.login);
    if (keys.ident) out.ident = t(keys.ident);
    return out;
  };
}

function LoginField({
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
    <Input
      label={t('staff.login')}
      hint={t('staff.loginHint')}
      placeholder={t('staff.loginPlaceholder')}
      value={value}
      autoComplete="off"
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      maxLength={32}
      onChange={(e) => {
        onChange(e.target.value.toLowerCase().replace(/\s/g, ''));
      }}
      error={error}
    />
  );
}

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
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState(suggestPassword);
  const [vehicle, setVehicle] = useState('');
  const [mustChange, setMustChange] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const identErrors = useIdentErrors();

  const m = useMutation({
    mutationFn: () =>
      createStaff(session, {
        role,
        fullName: fullName.trim(),
        ...(phoneEmpty(phone) ? {} : { phone }),
        ...(login.trim() ? { login: login.trim() } : {}),
        password,
        ...(role === 'COURIER' && vehicle.trim() ? { vehicle: vehicle.trim() } : {}),
        mustChangePassword: mustChange,
      }),
    onSuccess: (user) => {
      void qc.invalidateQueries({ queryKey: STAFF_KEY });
      onCreated({ user, password });
    },
    onError: (e) => {
      const c = conflictErrors(e);
      if (c) setErrors(identErrors(c));
      else toast.error(errorMessage(t, e));
    },
  });

  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (fullName.trim().length < 2) next.name = t('staff.nameInvalid');
    Object.assign(next, identErrors(checkIdent(phone, login)));
    if (password.length < PASSWORD_MIN)
      next.password = t('staff.passwordShort', { min: PASSWORD_MIN });
    if (role === 'COURIER' && vehicle.trim() && !plateOk(vehicle))
      next.vehicle = t('staff.vehicleInvalid');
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
      <LoginField value={login} onChange={setLogin} error={errors.login ?? null} />
      {errors.ident ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {errors.ident}
        </p>
      ) : null}
      <PasswordField value={password} onChange={setPassword} error={errors.password ?? null} />
      {role === 'COURIER' ? (
        <PlateInput
          label={t('staff.vehicle')}
          regionLabel={t('staff.vehicleRegion')}
          hint={t('staff.vehicleHint')}
          error={errors.vehicle}
          value={vehicle}
          onValueChange={setVehicle}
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
export function EditStaffSheet({
  user,
  onClose,
  onDelete,
}: {
  user: StaffUser | null;
  onClose: () => void;
  onDelete: (u: StaffUser) => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      open={user !== null}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={t('staff.editTitle', { name: user?.fullName ?? '' })}
    >
      {user ? (
        <div className="space-y-5">
          <AvatarEditor user={user} />
          <EditForm key={user.id} user={user} onDone={onClose} />
          <div className="border-t border-border pt-4">
            <Button
              type="button"
              variant="ghost"
              fullWidth
              className="text-danger"
              iconLeft={<Trash2 aria-hidden />}
              onClick={() => {
                onDelete(user);
              }}
            >
              {t('staff.delete')}
            </Button>
          </div>
        </div>
      ) : null}
    </Sheet>
  );
}

function EditForm({ user, onDone }: { user: StaffUser; onDone: () => void }) {
  const { t } = useTranslation();
  const session = useSession();
  const qc = useQueryClient();
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone ?? '');
  const [login, setLogin] = useState(user.login ?? '');
  const [vehicle, setVehicle] = useState(user.vehicle ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const identErrors = useIdentErrors();
  const m = useMutation({
    mutationFn: () =>
      updateStaff(session, user.id, {
        fullName: fullName.trim(),
        phone: phoneEmpty(phone) ? null : phone,
        login: login.trim() || null,
        ...(user.role === 'COURIER' ? { vehicle: vehicle.trim() || null } : {}),
      }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: STAFF_KEY });
      toast.success(t('staff.saved'));
      onDone();
    },
    onError: (e) => {
      const c = conflictErrors(e);
      if (c) setErrors(identErrors(c));
      else toast.error(errorMessage(t, e));
    },
  });
  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (fullName.trim().length < 2) next.name = t('staff.nameInvalid');
    Object.assign(next, identErrors(checkIdent(phone, login)));
    // Eski erkin matn (o'zgartirilmagan) — tekshirilmaydi.
    if (user.role === 'COURIER' && vehicle.trim() && vehicle !== user.vehicle && !plateOk(vehicle))
      next.vehicle = t('staff.vehicleInvalid');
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
      <LoginField value={login} onChange={setLogin} error={errors.login ?? null} />
      {errors.ident ? (
        <p role="alert" className="text-sm font-medium text-danger">
          {errors.ident}
        </p>
      ) : null}
      {user.role === 'COURIER' ? (
        <PlateInput
          label={t('staff.vehicle')}
          regionLabel={t('staff.vehicleRegion')}
          hint={
            user.vehicle && !parsePlate(user.vehicle)
              ? t('staff.vehicleOld', { value: user.vehicle })
              : t('staff.vehicleHint')
          }
          error={errors.vehicle}
          value={vehicle}
          onValueChange={setVehicle}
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
        ident: creds.user.login ?? formatUzPhone(creds.user.phone ?? ''),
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
            {creds.user.login ? (
              <>
                <dt className="text-3">{t('staff.login')}</dt>
                <dd className="font-mono font-semibold" data-login>
                  {creds.user.login}
                </dd>
              </>
            ) : null}
            {creds.user.phone ? (
              <>
                <dt className="text-3">{t('staff.phone')}</dt>
                <dd className="font-medium tabular-nums">{formatUzPhone(creds.user.phone)}</dd>
              </>
            ) : null}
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

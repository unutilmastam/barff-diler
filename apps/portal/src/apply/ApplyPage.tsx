import { errorMessage, http, isApiError } from '@barff/core';
import {
  dealerApplicationRequestSchema,
  ErrorCode,
  UZ_REGIONS,
  type DealerApplicationRequest,
} from '@barff/shared';
import {
  AuthLayout,
  Button,
  buttonClass,
  Icon,
  Input,
  PhoneInput,
  Select,
  Textarea,
} from '@barff/ui';
import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheck } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

type Output = z.output<typeof dealerApplicationRequestSchema>;

const EMPTY: DealerApplicationRequest = {
  companyName: '',
  contactName: '',
  phone: '',
  region: '',
  district: '',
  message: '',
  website: '',
};

/** Portal /apply — "Diler bo'lish" arizasi (docs/06 "Umumiy"). Login talab qilinmaydi. */
export function ApplyPage() {
  const { t } = useTranslation();
  const [done, setDone] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const {
    control,
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<DealerApplicationRequest, unknown, Output>({
    resolver: zodResolver(dealerApplicationRequestSchema),
    defaultValues: EMPTY,
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await http('/public/dealer-application', z.object({ ok: z.literal(true) }), {
        method: 'POST',
        body: { ...values, message: values.message?.trim() ? values.message : undefined },
      });
      setDone(true);
      reset(EMPTY);
    } catch (e) {
      setFormError(isApiError(e, ErrorCode.RATE_LIMITED) ? t('apply.tooMany') : errorMessage(t, e));
    }
  });

  return (
    <AuthLayout
      appName="BARFF"
      appIcon={<Icon.DealerShop aria-hidden />}
      tagline={t('apply.subtitle')}
      title={done ? undefined : t('apply.title')}
      subtitle={done ? undefined : t('apply.subtitle')}
      footer={
        <a
          href="/"
          className="inline-flex min-h-11 items-center px-3 font-semibold text-primary hover:underline"
        >
          {t('apply.toApps')}
        </a>
      }
    >
      {done ? (
        <div
          role="status"
          className="flex flex-col items-center gap-3 py-4 text-center animate-fade-in"
        >
          <span className="grid size-20 place-items-center rounded-full bg-primary-soft text-primary">
            <CircleCheck aria-hidden className="size-10" strokeWidth={1.75} />
          </span>
          <h1 className="font-heading text-xl font-extrabold">{t('apply.successTitle')}</h1>
          <p className="text-2">{t('apply.successText')}</p>
          <button
            type="button"
            className={buttonClass('secondary', 'md')}
            onClick={() => {
              setDone(false);
            }}
          >
            {t('apply.again')}
          </button>
        </div>
      ) : (
        <form noValidate onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
          <Input
            label={t('apply.company')}
            required
            autoComplete="organization"
            error={errors.companyName?.message}
            {...register('companyName')}
          />
          <Input
            label={t('apply.contact')}
            required
            autoComplete="name"
            error={errors.contactName?.message}
            {...register('contactName')}
          />
          <Controller
            control={control}
            name="phone"
            render={({ field, fieldState }) => (
              <PhoneInput
                label={t('apply.phone')}
                required
                name={field.name}
                value={field.value}
                onBlur={field.onBlur}
                ref={field.ref}
                onValueChange={(formatted) => {
                  field.onChange(formatted);
                }}
                error={fieldState.error?.message}
              />
            )}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Controller
              control={control}
              name="region"
              render={({ field, fieldState }) => (
                <Select
                  label={t('apply.region')}
                  required
                  name={field.name}
                  placeholder={t('apply.regionPlaceholder')}
                  value={field.value}
                  onValueChange={field.onChange}
                  error={fieldState.error?.message}
                  options={UZ_REGIONS.map((r) => ({ value: r, label: r }))}
                />
              )}
            />
            <Input
              label={t('apply.district')}
              required
              autoComplete="address-level2"
              error={errors.district?.message}
              {...register('district')}
            />
          </div>
          <Textarea
            label={t('apply.message')}
            hint={t('apply.messageHint')}
            rows={3}
            maxLength={1000}
            error={errors.message?.message}
            {...register('message')}
          />
          {/* Bot tuzog'i — odamlar ko'rmaydi va to'ldirmaydi. */}
          <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
            <label>
              Website
              <input tabIndex={-1} autoComplete="off" {...register('website')} />
            </label>
          </div>
          {formError ? (
            <p
              role="alert"
              className="rounded-md bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger"
            >
              {formError}
            </p>
          ) : null}
          <Button type="submit" size="lg" fullWidth loading={isSubmitting}>
            {t('apply.submit')}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}

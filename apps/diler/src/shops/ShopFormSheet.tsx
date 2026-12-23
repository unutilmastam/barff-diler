import { errorMessage, isApiError, useAuth, useSession } from '@barff/core';
import {
  DEFAULT_CREDIT_LIMIT,
  ErrorCode,
  newClientId,
  shopDuplicateDetailsSchema,
  formatDistance,
  toE164UzPhone,
  UZ_MAP_BOUNDS,
  type Shop,
  type ShopDuplicateCandidate,
  type ShopPatch,
} from '@barff/shared';
import { z } from 'zod';
import {
  AddressPicker,
  Button,
  Dialog,
  Input,
  MoneyInput,
  PhoneInput,
  PhotoCapture,
  Sheet,
  toast,
  type AddressPickerResult,
} from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { MapPin, Pencil } from 'lucide-react';
import { useMemo, useState, type SubmitEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  createShop,
  DEFAULT_CENTER,
  MAPS_KEY,
  patchShop,
  shopGeocoder,
  uploadShopPhoto,
} from './api';
import { useMapLabels } from './mapLabels';
import { pendingShop, queueShop } from '../orders/api';

export type ShopFormMode = { kind: 'create' } | { kind: 'edit'; shop: Shop };

export interface ShopFormSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: ShopFormMode;
  /** Yaratildi / tahrir qo'llandi. */
  onSaved: (shop: Shop) => void;
  /** Dublikat oynasida "Ha, shuni tanlash". */
  onPickExisting?: (id: string) => void;
}

interface Errors {
  name?: string;
  owner?: string;
  phone?: string;
  extraPhone?: string;
  location?: string;
}

function initialLocation(shop: Shop | null): AddressPickerResult | null {
  if (shop?.lat == null || shop.lng === null) return null;
  return {
    lat: shop.lat,
    lng: shop.lng,
    addressText: shop.addressText,
    components: [],
    precision: shop.geoPrecision ?? 'manual',
    region: shop.region,
    district: shop.district,
  };
}

/**
 * "Yangi magazin" / "Tahrirlash" Sheet'i (docs/13 §5.1 B): nom, egasi, telefonlar,
 * AddressPicker (GPS avtomatik), mo'ljal, rasm. Saqlashda server dublikatni tekshiradi
 * (409 SHOP_DUPLICATE_SUSPECT) → [Ha, shuni tanlash] / [Yo'q, yangi].
 */
const mapOnlySchema = z.object({
  region: z.object({ mapUzOnly: z.boolean() }).optional(),
});

export function ShopFormSheet({
  open,
  onOpenChange,
  mode,
  onSaved,
  onPickExisting,
}: ShopFormSheetProps) {
  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={<FormTitle mode={mode} />}
      side="auto"
      className="sm:max-w-xl"
    >
      {open ? (
        <ShopForm
          // Tahrirlanayotgan magazin almashsa — forma qaytadan.
          key={mode.kind === 'edit' ? mode.shop.id : 'new'}
          mode={mode}
          onSaved={(shop) => {
            onSaved(shop);
            onOpenChange(false);
          }}
          onPickExisting={(id) => {
            onOpenChange(false);
            onPickExisting?.(id);
          }}
        />
      ) : null}
    </Sheet>
  );
}

/** Tahrirda faqat o'zgargan maydonlar yuboriladi (admin so'rovi ham ixcham bo'ladi). */
function changedFields(shop: Shop, body: Required<Pick<ShopPatch, 'name'>> & ShopPatch): ShopPatch {
  const out: ShopPatch = {};
  if (body.name !== shop.name) out.name = body.name;
  if (body.ownerFullName !== shop.ownerFullName) out.ownerFullName = body.ownerFullName;
  if (body.ownerPhone !== shop.ownerPhone) out.ownerPhone = body.ownerPhone;
  if ((body.extraPhone ?? null) !== shop.extraPhone) out.extraPhone = body.extraPhone ?? null;
  if ((body.landmark ?? '') !== (shop.landmark ?? '')) out.landmark = body.landmark ?? null;
  if (body.lat !== shop.lat || body.lng !== shop.lng || body.addressText !== shop.addressText) {
    out.lat = body.lat;
    out.lng = body.lng;
    out.addressText = body.addressText;
    out.geoPrecision = body.geoPrecision;
    out.addressComponents = body.addressComponents ?? null;
    if (body.region) out.region = body.region;
    if (body.district) out.district = body.district;
  }
  if (body.photoKey) out.photoKey = body.photoKey;
  if (body.ownerPhotoKey) out.ownerPhotoKey = body.ownerPhotoKey;
  if (body.creditLimit !== undefined && body.creditLimit !== shop.creditLimit)
    out.creditLimit = body.creditLimit;
  return out;
}

function FormTitle({ mode }: { mode: ShopFormMode }) {
  const { t } = useTranslation();
  return <>{mode.kind === 'create' ? t('shops.form.titleNew') : t('shops.form.titleEdit')}</>;
}

function ShopForm({
  mode,
  onSaved,
  onPickExisting,
}: {
  mode: ShopFormMode;
  onSaved: (shop: Shop) => void;
  onPickExisting: (id: string) => void;
}) {
  const { t } = useTranslation();
  const session = useSession();
  const { user } = useAuth();
  const qc = useQueryClient();
  // B95: SMY "xarita faqat O'zbekiston" yoqilgan bo'lsa — xarita chegarasi (server baribir tekshiradi).
  const region = useQuery({
    queryKey: ['license', 'map', user?.id],
    queryFn: ({ signal }) => session.request('/license/status', mapOnlySchema, { signal }),
    staleTime: 60_000,
  });
  const labels = useMapLabels();
  const geocoder = useMemo(() => shopGeocoder(session), [session]);
  const editing = mode.kind === 'edit' ? mode.shop : null;

  const [name, setName] = useState(editing?.name ?? '');
  const [owner, setOwner] = useState(editing?.ownerFullName ?? '');
  const [phone, setPhone] = useState(editing?.ownerPhone ?? '');
  const [extraPhone, setExtraPhone] = useState(editing?.extraPhone ?? '');
  const [landmark, setLandmark] = useState(editing?.landmark ?? '');
  const [location, setLocation] = useState<AddressPickerResult | null>(() =>
    initialLocation(editing),
  );
  const [picking, setPicking] = useState(location === null);
  // B106: xaritada pin + qo'lda yozilgan manzil — "Tanlash" bosilmasa ham saqlanadi.
  const [draft, setDraft] = useState<AddressPickerResult | null>(null);
  const place = picking ? (draft ?? location) : location;
  const [photo, setPhoto] = useState<Blob | null>(null);
  const [ownerPhoto, setOwnerPhoto] = useState<Blob | null>(null);
  // B70: qarz limiti — yangi magazinda standart 2 000 000 so'm.
  const [creditLimit, setCreditLimit] = useState<number | null>(
    editing?.creditLimit ?? DEFAULT_CREDIT_LIMIT,
  );
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [duplicates, setDuplicates] = useState<ShopDuplicateCandidate[] | null>(null);
  // Offline/qayta yuborishda ham bitta magazin (docs/13 §9).
  const [clientId] = useState(newClientId);

  const validate = (): Errors => {
    const e: Errors = {};
    if (name.trim().length < 2) e.name = t('shops.form.required');
    if (owner.trim().length < 3) e.owner = t('shops.form.required');
    if (!toE164UzPhone(phone)) e.phone = t('shops.form.invalidPhone');
    if (extraPhone.trim() !== '' && extraPhone.trim() !== '+998' && !toE164UzPhone(extraPhone))
      e.extraPhone = t('shops.form.invalidPhone');
    if (!place) e.location = t('shops.form.locationRequired');
    return e;
  };

  const save = async (force: boolean) => {
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length > 0 || !place) {
      toast.error(t('shops.form.fixErrors'));
      return;
    }
    setBusy(true);
    try {
      // Rasmlar ixtiyoriy — yuklanmasa magazin rasmsiz saqlanadi.
      const upload = async (blob: Blob | null): Promise<string | undefined> => {
        if (!blob) return undefined;
        try {
          return (await uploadShopPhoto(session, blob)).key;
        } catch {
          toast.warning(t('shops.form.photoFailed'));
          return undefined;
        }
      };
      const photoKey = await upload(photo);
      const ownerPhotoKey = await upload(ownerPhoto);
      const extra = toE164UzPhone(extraPhone);
      const body = {
        name: name.trim(),
        ownerFullName: owner.trim(),
        ownerPhone: toE164UzPhone(phone) ?? phone,
        extraPhone: extra,
        addressText: place.addressText,
        addressComponents: place.components.length > 0 ? place.components : null,
        landmark: landmark.trim(),
        lat: place.lat,
        lng: place.lng,
        geoPrecision: place.precision,
        ...(place.region ? { region: place.region } : {}),
        ...(place.district ? { district: place.district } : {}),
        ...(photoKey ? { photoKey } : {}),
        ...(ownerPhotoKey ? { ownerPhotoKey } : {}),
        creditLimit: creditLimit ?? 0,
      };
      if (editing) {
        const patch = changedFields(editing, body);
        if (Object.keys(patch).length === 0) {
          onSaved(editing);
          return;
        }
        const res = await patchShop(session, editing.id, patch);
        await qc.invalidateQueries({ queryKey: ['shops'] });
        if (res.applied) toast.success(t('shops.form.saved'));
        else toast.info(t('shops.form.requestSent'));
        onSaved(res.shop);
      } else {
        let shop: Shop;
        try {
          shop = await createShop(session, {
            ...body,
            clientId,
            ...(force ? { force: true } : {}),
          });
        } catch (err) {
          // Internet yo'q — navbatga (docs/13 §9), magazin darhol tanlanadi.
          if (!user || !isApiError(err) || !err.isNetwork) throw err;
          const queued = { ...body, landmark: body.landmark || null, clientId };
          await queueShop(user.id, queued);
          toast.info(t('shops.form.queued'));
          onSaved(
            pendingShop({
              id: clientId,
              kind: 'shop',
              userId: user.id,
              body: queued,
              label: body.name,
              amount: null,
              dependsOn: null,
              createdAt: Date.now(),
              attempts: 0,
              state: 'pending',
              error: null,
            }),
          );
          return;
        }
        await qc.invalidateQueries({ queryKey: ['shops'] });
        toast.success(t('shops.form.created'));
        onSaved(shop);
      }
    } catch (err) {
      if (isApiError(err) && err.code === ErrorCode.SHOP_DUPLICATE_SUSPECT) {
        const parsed = shopDuplicateDetailsSchema.safeParse(err.details);
        setDuplicates(parsed.success ? parsed.data.candidates : []);
      } else {
        toast.error(errorMessage(t, err));
      }
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    void save(false);
  };

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4 pb-2">
      <Input
        label={t('shops.form.name')}
        required
        value={name}
        maxLength={160}
        autoComplete="off"
        error={errors.name}
        onChange={(e) => {
          setName(e.target.value);
        }}
      />
      <Input
        label={t('shops.form.owner')}
        required
        value={owner}
        maxLength={120}
        autoComplete="off"
        error={errors.owner}
        onChange={(e) => {
          setOwner(e.target.value);
        }}
      />
      <PhoneInput
        label={t('shops.form.phone')}
        required
        value={phone}
        error={errors.phone}
        onValueChange={(v) => {
          setPhone(v);
        }}
      />
      <PhoneInput
        label={t('shops.form.extraPhone')}
        hint={t('shops.form.optional')}
        value={extraPhone}
        error={errors.extraPhone}
        onValueChange={(v) => {
          setExtraPhone(v);
        }}
      />

      <section aria-labelledby="shop-location" className="flex flex-col gap-2">
        <h3 id="shop-location" className="text-sm font-semibold">
          {t('shops.form.location')} <span className="text-danger">*</span>
        </h3>
        {picking || !location ? (
          <AddressPicker
            apiKey={MAPS_KEY}
            geocoder={geocoder}
            initial={
              location
                ? { lat: location.lat, lng: location.lng, addressText: location.addressText }
                : DEFAULT_CENTER
            }
            // Diler magazin ichida turibdi — joylashuv avtomatik (docs/13 §5.1 B.4).
            autoLocate={!location}
            // B95: SMY Control "faqat O'zbekiston" — xarita mamlakatdan chiqmaydi.
            {...(region.data?.region?.mapUzOnly ? { restrictArea: UZ_MAP_BOUNDS } : {})}
            labels={labels.picker}
            onDraft={(d) => {
              setDraft(d);
              if (d) setErrors((prev) => ({ ...prev, location: undefined }));
            }}
            onConfirm={(r) => {
              setLocation(r);
              setPicking(false);
              setErrors((prev) => ({ ...prev, location: undefined }));
            }}
          />
        ) : (
          <div className="flex items-center gap-3 rounded-lg border border-border bg-surface-2 p-3">
            <MapPin aria-hidden className="size-5 shrink-0 text-primary" />
            <p className="min-w-0 flex-1 text-sm">{location.addressText}</p>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              iconLeft={<Pencil aria-hidden />}
              onClick={() => {
                setPicking(true);
              }}
            >
              {t('shops.form.locationChange')}
            </Button>
          </div>
        )}
        {errors.location ? (
          <p role="alert" className="text-sm text-danger">
            {errors.location}
          </p>
        ) : null}
      </section>

      <Input
        label={t('shops.form.landmark')}
        hint={t('shops.form.landmarkHint')}
        value={landmark}
        maxLength={160}
        onChange={(e) => {
          setLandmark(e.target.value);
        }}
      />
      <MoneyInput
        label={t('shops.form.creditLimit')}
        hint={t('shops.form.creditLimitHint')}
        value={creditLimit}
        onValueChange={setCreditLimit}
      />
      <PhotoCapture
        label={t('shops.form.photo')}
        value={photo}
        onChange={setPhoto}
        compress={{ type: 'image/webp', maxSize: 1280, quality: 0.8, maxBytes: 1_500_000 }}
      />
      <PhotoCapture
        label={t('shops.form.ownerPhoto')}
        value={ownerPhoto}
        onChange={setOwnerPhoto}
        compress={{ type: 'image/webp', maxSize: 800, quality: 0.8, maxBytes: 800_000 }}
      />

      <Button type="submit" size="lg" fullWidth loading={busy} disabled={busy}>
        {t('shops.form.save')}
      </Button>

      <Dialog
        open={duplicates !== null}
        onOpenChange={(o) => {
          if (!o) setDuplicates(null);
        }}
        title={t('shops.dup.title')}
        description={t('shops.dup.text')}
        footer={
          <Button
            variant="secondary"
            fullWidth
            loading={busy}
            onClick={() => {
              setDuplicates(null);
              void save(true);
            }}
          >
            {t('shops.dup.createNew')}
          </Button>
        }
      >
        <ul className="flex flex-col gap-2">
          {(duplicates ?? []).map((c) => (
            <li key={c.id} className="flex flex-col gap-2 rounded-lg border border-border p-3">
              <p className="font-semibold">
                {c.name}
                {c.distanceM === null ? null : (
                  <span className="font-normal text-2"> — {formatDistance(c.distanceM)}</span>
                )}
              </p>
              <p className="text-sm text-2">
                {t('shops.dup.owner', { name: c.ownerFullName })}
                {c.samePhone ? ` · ${t('shops.dup.samePhone')}` : ''}
              </p>
              <p className="text-xs text-3">{c.addressText}</p>
              <Button
                size="sm"
                onClick={() => {
                  onPickExisting(c.id);
                }}
              >
                {t('shops.dup.pick')}
              </Button>
            </li>
          ))}
        </ul>
      </Dialog>
    </form>
  );
}

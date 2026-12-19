import { errorMessage, useAuth, useCatalogFormat, useSession } from '@barff/core';
import {
  AGENT_PAYMENT_METHODS,
  creditAvailable,
  deliveryDays,
  formatMoney,
  formatUzPhone,
  isLedgerDayAllowed,
  restToPay,
  splitUnits,
  tashkentDate,
  bonusEnabled,
  toIsoDay,
  type AgentConfig,
  type AgentPaymentMethod,
  type CatalogProduct,
  type OrderCreate,
  type PrepayMethod,
} from '@barff/shared';
import {
  Button,
  Card,
  Chip,
  EmptyState,
  ErrorState,
  Icon,
  Input,
  MapView,
  Money,
  MoneyInput,
  PageBody,
  PageHeader,
  Select,
  Skeleton,
  SkeletonGroup,
  SwipeToConfirm,
  Textarea,
  buttonClass,
  cn,
  toast,
} from '@barff/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowLeftRight,
  Ban,
  Banknote,
  Check,
  CheckCircle2,
  Circle,
  CreditCard,
  HandCoins,
  Landmark,
  NotebookPen,
  Phone,
  Truck,
} from 'lucide-react';
import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cartTotals, discountFor, missingToMinimum, useCart } from '../cart/store';
import { dayLabel as calendarDay } from '../home/date';
import { catalogQuery } from '../catalog/api';
import { MAPS_KEY } from '../shops/api';
import { useMapLabels } from '../shops/mapLabels';
import { DebtBadge, OwnerAvatar } from '../shops/ShopRow';
import { useHere } from '../shops/useHere';
import {
  LOCAL_PREFIX,
  agentConfigQuery,
  isLocalShop,
  patchOrder,
  serverShopId,
  submitOrder,
} from './api';
import { BackButton } from './BackButton';
import { createLedgerOrder, setLedgerMode, useLedgerMode } from './ledger-mode';
import { BonusBlock } from './BonusBlock';
import { useBonusMode } from './bonus-mode';
import { ShopPickerSheet } from './ShopPickerSheet';
import { useSelectedShop } from './useSelectedShop';

/** Rasmiylashtirish — bitta ekran, 4 blok (docs/13 §5). */
export function CheckoutPage() {
  const { t } = useTranslation();
  const session = useSession();
  const cart = useCart();
  const config = useQuery(agentConfigQuery(session));
  const catalog = useQuery(catalogQuery(session, serverShopId(cart.shopId)));

  if (config.isPending || catalog.isPending) {
    return (
      <>
        <PageHeader title={t('orders.checkout.title')} leading={<BackButton fallback="/cart" />} />
        <PageBody>
          <SkeletonGroup className="flex flex-col gap-3">
            <Skeleton className="h-28" />
            <Skeleton className="h-28" />
            <Skeleton className="h-20" />
            <Skeleton className="h-24" />
          </SkeletonGroup>
        </PageBody>
      </>
    );
  }
  if (config.isError || catalog.isError) {
    return (
      <>
        <PageHeader title={t('orders.checkout.title')} leading={<BackButton fallback="/cart" />} />
        <PageBody>
          <ErrorState
            title={t('orders.checkout.loadError')}
            description={t('common.networkError')}
            retryLabel={t('common.retry')}
            retrying={config.isFetching || catalog.isFetching}
            onRetry={() => {
              void config.refetch();
              void catalog.refetch();
            }}
          />
        </PageBody>
      </>
    );
  }
  if (Object.keys(cart.lines).length === 0) {
    return (
      <>
        <PageHeader title={t('orders.checkout.title')} />
        <PageBody>
          <EmptyState
            icon={<Icon.JuiceCrate aria-hidden />}
            title={t('cart.emptyTitle')}
            description={t('cart.emptyText')}
            action={
              <Link to="/catalog" className={buttonClass('primary')}>
                {t('cart.toCatalog')}
              </Link>
            }
          />
        </PageBody>
      </>
    );
  }
  return (
    <CheckoutForm
      config={config.data}
      products={catalog.data.items}
      minOrderAmount={catalog.data.minOrderAmount}
    />
  );
}

function Block({
  n,
  title,
  done,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  children: ReactNode;
}) {
  return (
    <Card className="flex flex-col gap-3" aria-labelledby={`checkout-block-${String(n)}`}>
      <h2
        id={`checkout-block-${String(n)}`}
        className="flex items-center gap-2 font-heading text-md font-bold"
      >
        {done ? (
          <CheckCircle2 aria-hidden className="size-5 text-success" />
        ) : (
          <Circle aria-hidden className="size-5 text-3" />
        )}
        {title}
      </h2>
      {children}
    </Card>
  );
}

function CheckoutForm({
  config,
  products,
  minOrderAmount,
}: {
  config: AgentConfig;
  products: CatalogProduct[];
  minOrderAmount: number | null;
}) {
  const { t, i18n } = useTranslation();
  const f = useCatalogFormat();
  const session = useSession();
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const cart = useCart();
  const here = useHere();
  const labels = useMapLabels();
  const { shop, loading: shopLoading } = useSelectedShop(cart.shopId);
  const [picking, setPicking] = useState(false);

  const [now] = useState(() => new Date());
  const days = deliveryDays(now, config);
  const available = days.filter((d) => d.available);
  const [date, setDate] = useState(available[0]?.date ?? '');
  const [slot, setSlot] = useState(config.deliverySlots[0] ?? '');
  // B83: agent tanlamasa — qisman olinganda qolgani avtomatik qarzga (CREDIT).
  const [payChoice, setPayChoice] = useState<AgentPaymentMethod | null>(null);
  // B40: hozir olingan pul (naqd / karta), qolgani — `payment` bo'yicha.
  const [prepayMethod, setPrepayMethod] = useState<PrepayMethod | 'NONE'>('NONE');
  // B85: `undefined` — agent tegmagan (to'liq summa); `null` — o'chirib tashlagan (bo'sh maydon).
  const [prepayInput, setPrepayInput] = useState<number | null | undefined>(undefined);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  // B71: daftar rejimi — qog'ozdagi sana va o'sha kuni olingan pul.
  const today = toIsoDay(tashkentDate(now));
  const [soldOn, setSoldOn] = useState(today);
  const [ledgerPaid, setLedgerPaid] = useState<number | null | undefined>(undefined);
  const [ledgerMethod, setLedgerMethod] = useState<PrepayMethod>('CASH');
  const ledgerSetting = useLedgerMode();
  // B75: bonus — admin ruxsati + agent sozlamasi; shu magazinga berish-bermaslik agent qarori.
  const bonusSetting = useBonusMode();
  const [giveBonus, setGiveBonus] = useState(true);
  const [bonusPick, setBonusPick] = useState<string | undefined>(undefined);

  const totals = cartTotals(cart.lines, products);
  const missing = missingToMinimum(totals.sum, minOrderAmount);
  const creditLeft = shop ? creditAvailable(shop.creditLimit, shop.debt) : 0;
  const editing = Boolean(cart.editing);
  const ledger = ledgerSetting && !editing;
  const prepayOn = !editing && !ledger && prepayMethod !== 'NONE';
  // B76: chegirma (admin yoqqan bo'lsa; daftar savdosiga emas). To'lov — chegirmadan keyin.
  const discount = ledger ? 0 : discountFor(cart.lines, products, config.discount);
  const payable = totals.sum - discount;
  // Kiritilmagan bo'lsa — to'liq summa.
  const prepayRaw = prepayInput === undefined ? payable : (prepayInput ?? 0);
  const prepaid = prepayOn ? Math.min(prepayRaw, payable) : 0;
  const prepayInvalid = prepayOn && (prepayRaw === 0 || prepayRaw > payable);
  const rest = restToPay(payable, prepaid);
  // B83: daftar — olingan summa (kiritilmasa to'liq), qolgani avtomatik qarz.
  const ledgerPaidNow = ledger ? (ledgerPaid === undefined ? totals.sum : (ledgerPaid ?? 0)) : 0;
  const ledgerPaidInvalid = ledgerPaidNow > totals.sum;
  const ledgerDebt = ledger ? restToPay(totals.sum, Math.min(ledgerPaidNow, totals.sum)) : 0;
  const payment: AgentPaymentMethod = ledger
    ? ledgerDebt > 0
      ? 'CREDIT'
      : ledgerMethod === 'CARD'
        ? 'TRANSFER'
        : 'CASH'
    : (payChoice ?? (prepayOn && rest > 0 ? 'CREDIT' : 'CASH'));
  // Qarzga yoziladigan summa (yangi buyurtmada — yetkazilganda).
  const debtAmount = ledger ? ledgerDebt : payment === 'CREDIT' ? rest : 0;
  const paidNow = ledger ? Math.min(ledgerPaidNow, totals.sum) : prepaid;
  const creditBlocked = !ledger && payment === 'CREDIT' && rest > creditLeft;
  const soldOnInvalid = ledger && !isLedgerDayAllowed(soldOn, now);
  const bonusOn = bonusEnabled(config.bonus) && bonusSetting;
  const packsOf = Object.entries(cart.lines).map(([productId, units]) => ({
    productId,
    qtyPacks: splitUnits(units, products.find((p) => p.id === productId)?.packSize ?? 1).packs,
  }));

  const blockers: string[] = [];
  if (!shop) blockers.push(t('orders.checkout.needShop'));
  if (ledger) {
    if (soldOnInvalid) blockers.push(t('ledger.dateInvalid'));
    if (ledgerPaidInvalid) blockers.push(t('ledger.paidInvalid'));
  } else {
    if (!date) blockers.push(t('orders.checkout.noDays'));
    if (missing > 0) blockers.push(t('cart.minLeft', { amount: formatMoney(missing) }));
  }
  if (creditBlocked) blockers.push(t('orders.checkout.creditExceeded'));
  if (prepayInvalid) blockers.push(t('orders.checkout.prepayInvalid'));

  const dayLabel = (offset: number, iso: string) =>
    offset === 0
      ? t('orders.day.today')
      : offset === 1
        ? t('orders.day.tomorrow')
        : offset === 2
          ? t('orders.day.afterTomorrow')
          : calendarDay(iso, i18n.language);
  const quick = days.slice(0, 3);
  const later = available.filter((d) => d.offset >= 3);

  const send = async () => {
    if (!shop || !user || blockers.length > 0) return;
    setBusy(true);
    try {
      const items = Object.entries(cart.lines)
        .filter(([id]) => products.some((p) => p.id === id))
        .map(([productId, units]) => {
          const p = products.find((x) => x.id === productId);
          const price = p?.packPrice;
          const { packs, loose } = splitUnits(units, p?.packSize ?? 1);
          return {
            productId,
            qtyPacks: packs,
            qtyLoose: loose,
            ...(price != null ? { expectedUnitPrice: price } : {}),
          };
        });
      if (ledger) {
        const local = isLocalShop(shop.id);
        const order = await createLedgerOrder(session, {
          clientId: cart.orderKey,
          ...(local ? { shopClientId: shop.id.slice(LOCAL_PREFIX.length) } : { shopId: shop.id }),
          soldOn,
          items,
          paymentMethod: payment,
          ...(ledgerDebt > 0 && ledgerPaidNow > 0
            ? { prepaid: { method: ledgerMethod, amount: ledgerPaidNow } }
            : {}),
          comment: comment.trim() || null,
          // B96: bonus daftardan kiritishda ham.
          applyBonus: bonusOn && giveBonus,
          ...(bonusOn && giveBonus && bonusPick ? { bonusProductId: bonusPick } : {}),
        });
        cart.completed();
        void qc.invalidateQueries({ queryKey: ['agent'] });
        void qc.invalidateQueries({ queryKey: ['shops'] });
        qc.setQueryData(['orders', 'one', order.id], order);
        toast.success(t('ledger.saved'));
        void navigate({ to: '/orders/$id', params: { id: order.id } });
        return;
      }
      const common = {
        items,
        deliveryDate: date,
        deliverySlot: slot,
        // B40: to'liq olingan bo'lsa kuryer hech narsa olmaydi (naqd, 0).
        paymentMethod: prepayOn && rest === 0 ? 'CASH' : payment,
        comment: comment.trim() || null,
        applyBonus: bonusOn && giveBonus,
        ...(bonusOn && giveBonus && bonusPick ? { bonusProductId: bonusPick } : {}),
      };
      if (cart.editing) {
        const order = await patchOrder(session, cart.editing.id, {
          ...common,
          version: cart.editing.version,
        });
        cart.completed();
        await qc.invalidateQueries({ queryKey: ['agent'] });
        qc.setQueryData(['orders', 'one', order.id], order);
        toast.success(t('orders.checkout.updated'));
        void navigate({ to: '/orders/$id', params: { id: order.id } });
        return;
      }
      const local = isLocalShop(shop.id);
      const body: OrderCreate = {
        ...common,
        clientId: cart.orderKey,
        ...(local ? { shopClientId: shop.id.slice(LOCAL_PREFIX.length) } : { shopId: shop.id }),
        ...(here.status === 'ok' ? { createdLat: here.here.lat, createdLng: here.here.lng } : {}),
        ...(prepayOn && prepaid > 0 ? { prepaid: { method: prepayMethod, amount: prepaid } } : {}),
      };
      const res = await submitOrder(session, user.id, body, {
        label: shop.name,
        amount: payable,
      });
      cart.completed();
      void qc.invalidateQueries({ queryKey: ['agent'] });
      // B86: ekran o'rtasida "yuborildi" 3D ikonkasi (lazy, sahifa almashsa ham ko'rinadi).
      void import('./sent-burst').then((b) => {
        b.sentBurst();
      });
      if (res.kind === 'sent') {
        qc.setQueryData(['orders', 'one', res.order.id], res.order);
        void navigate({ to: '/done/$kind/$id', params: { kind: 'order', id: res.order.id } });
      } else {
        void navigate({ to: '/done/$kind/$id', params: { kind: 'queued', id: res.clientId } });
      }
    } catch (e) {
      toast.error(errorMessage(t, e));
    } finally {
      setBusy(false);
    }
  };

  const point = shop?.lat != null && shop.lng != null ? { lat: shop.lat, lng: shop.lng } : null;

  return (
    <>
      <PageHeader
        title={
          cart.editing
            ? t('orders.checkout.editTitle', { number: cart.editing.number })
            : t('orders.checkout.title')
        }
        leading={<BackButton fallback="/cart" />}
      />
      <PageBody className="flex max-w-2xl flex-col gap-3 pb-6">
        {ledgerSetting && editing && cart.editing ? (
          <div
            role="status"
            className="flex flex-col gap-2 rounded-md border border-warning/40 bg-warning-soft p-3"
          >
            <p className="flex items-start gap-2 text-sm font-semibold text-1">
              <NotebookPen aria-hidden className="mt-0.5 size-5 shrink-0 text-warning" />
              {t('ledger.editingWarn', { number: cart.editing.number })}
            </p>
            <Button size="sm" onClick={cart.detachEdit}>
              {t('ledger.asNew')}
            </Button>
          </div>
        ) : null}
        {ledger ? (
          <div
            role="status"
            className="flex items-center gap-3 rounded-md border border-warning/40 bg-warning-soft p-3"
          >
            <NotebookPen aria-hidden className="size-5 shrink-0 text-warning" />
            <p className="min-w-0 flex-1 text-sm font-semibold text-1">{t('ledger.banner')}</p>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setLedgerMode(session, false).catch((e: unknown) => {
                  toast.error(errorMessage(t, e));
                });
              }}
            >
              {t('ledger.turnOff')}
            </Button>
          </div>
        ) : null}
        {/* 1. Magazin */}
        <Block n={1} title={t('orders.checkout.shop')} done={shop !== null}>
          {shopLoading ? (
            <Skeleton className="h-16" />
          ) : shop ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <OwnerAvatar shop={shop} />
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{shop.name}</p>
                  <p className="text-sm text-2">{shop.ownerFullName}</p>
                  <p className="text-sm text-2">{shop.addressText}</p>
                  {isLocalShop(shop.id) ? (
                    <p className="mt-1 text-xs font-semibold text-warning">
                      {t('orders.checkout.shopQueued')}
                    </p>
                  ) : null}
                </div>
                <a
                  href={`tel:${shop.ownerPhone}`}
                  aria-label={`${t('orders.call')}: ${formatUzPhone(shop.ownerPhone)}`}
                  className={cn(buttonClass('secondary'), 'size-11 shrink-0 px-0')}
                >
                  <Phone aria-hidden className="size-5" />
                </a>
              </div>
              {point && !isLocalShop(shop.id) ? (
                <MapView
                  apiKey={MAPS_KEY}
                  center={point}
                  zoom={16}
                  interactive={false}
                  centerPin
                  labels={labels.map}
                  className="h-32"
                />
              ) : null}
              {shop.creditLimit > 0 || shop.debt > 0 ? (
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <DebtBadge debt={shop.debt} />
                  <span className="text-2">
                    {t('orders.checkout.limit')}: <Money value={shop.creditLimit} />
                  </span>
                </div>
              ) : null}
              {!cart.editing ? (
                <button
                  type="button"
                  onClick={() => {
                    setPicking(true);
                  }}
                  className="group flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-primary bg-primary-soft px-4 text-sm font-semibold text-primary transition-[background-color,transform] duration-(--dur) ease-(--ease-out) hover:brightness-[0.97] focus-visible:shadow-ring focus-visible:outline-none active:scale-[0.98]"
                >
                  <ArrowLeftRight
                    aria-hidden
                    className="size-4 transition-transform duration-(--dur) group-hover:rotate-180"
                  />
                  {t('orders.checkout.changeShop')}
                </button>
              ) : null}
            </div>
          ) : (
            <Button
              size="lg"
              variant="secondary"
              iconLeft={<Icon.DealerShop aria-hidden />}
              onClick={() => {
                setPicking(true);
              }}
            >
              {t('orders.checkout.pickShop')}
            </Button>
          )}
        </Block>

        {bonusOn ? (
          <BonusBlock
            rule={config.bonus}
            items={packsOf}
            products={products}
            give={giveBonus}
            onGiveChange={setGiveBonus}
            pick={bonusPick}
            onPickChange={setBonusPick}
          />
        ) : null}

        {/* 2. Yetkazish */}
        <Block
          n={2}
          title={ledger ? t('ledger.date') : t('orders.checkout.delivery')}
          done={ledger ? !soldOnInvalid : Boolean(date && slot)}
        >
          {ledger ? (
            <Input
              type="date"
              aria-label={t('ledger.date')}
              hint={t('ledger.dateHint')}
              value={soldOn}
              max={today}
              required
              onChange={(e) => {
                setSoldOn(e.target.value);
              }}
              {...(soldOnInvalid ? { error: t('ledger.dateInvalid') } : {})}
            />
          ) : available.length === 0 ? (
            <p className="text-sm text-danger">{t('orders.checkout.noDays')}</p>
          ) : (
            <>
              <div
                role="group"
                aria-label={t('orders.checkout.date')}
                className="flex flex-wrap gap-2"
              >
                {quick.map((d) => (
                  <Chip
                    key={d.date}
                    selected={date === d.date}
                    disabled={!d.available}
                    title={
                      d.reason === 'cutoff'
                        ? t('orders.checkout.cutoff', { time: config.orderCutoffTime })
                        : undefined
                    }
                    onClick={() => {
                      setDate(d.date);
                    }}
                  >
                    {dayLabel(d.offset, d.date)}
                  </Chip>
                ))}
              </div>
              {quick[0]?.reason === 'cutoff' ? (
                <p className="text-xs text-3">
                  {t('orders.checkout.cutoff', { time: config.orderCutoffTime })}
                </p>
              ) : null}
              {later.length > 0 ? (
                <Select
                  label={t('orders.checkout.otherDate')}
                  value={later.some((d) => d.date === date) ? date : ''}
                  placeholder={t('orders.checkout.otherDate')}
                  options={later.map((d) => ({
                    value: d.date,
                    label: calendarDay(d.date, i18n.language),
                  }))}
                  onValueChange={setDate}
                />
              ) : null}
              <div
                role="group"
                aria-label={t('orders.checkout.slot')}
                className="flex flex-wrap gap-2"
              >
                {config.deliverySlots.map((s) => (
                  <Chip
                    key={s}
                    selected={slot === s}
                    onClick={() => {
                      setSlot(s);
                    }}
                  >
                    {s.replace('-', '–')}
                  </Chip>
                ))}
              </div>
            </>
          )}
        </Block>

        {/* 3. To'lov */}
        <Block
          n={3}
          title={ledger ? t('ledger.payment') : t('orders.checkout.payment')}
          done={!creditBlocked && !prepayInvalid && !ledgerPaidInvalid}
        >
          {ledger ? (
            <div className="flex flex-col gap-2">
              <MoneyInput
                label={t('ledger.paidAmount')}
                value={ledgerPaid === undefined ? totals.sum : ledgerPaid}
                onValueChange={setLedgerPaid}
                {...(ledgerPaidInvalid ? { error: t('ledger.paidInvalid') } : {})}
              />
              <div className="flex flex-wrap gap-2">
                <Chip
                  selected={ledgerPaidNow === totals.sum}
                  onClick={() => {
                    setLedgerPaid(totals.sum);
                  }}
                >
                  {t('ledger.paidFull')}
                </Chip>
                <Chip
                  selected={ledgerPaidNow === 0}
                  onClick={() => {
                    setLedgerPaid(0);
                  }}
                >
                  {t('ledger.paidNone')}
                </Chip>
              </div>
              {ledgerPaidNow > 0 ? (
                <PayOptions
                  label={t('ledger.paidMethod')}
                  value={ledgerMethod}
                  onChange={(v) => {
                    if (v === 'CASH' || v === 'CARD') setLedgerMethod(v);
                  }}
                  items={[
                    {
                      value: 'CASH',
                      label: t('orders.prepay.CASH'),
                      icon: <Banknote aria-hidden />,
                    },
                    {
                      value: 'CARD',
                      label: t('orders.prepay.CARD'),
                      icon: <CreditCard aria-hidden />,
                    },
                  ]}
                />
              ) : null}
            </div>
          ) : null}
          {editing || ledger ? null : (
            <>
              <p className="text-sm font-semibold text-2">{t('orders.checkout.prepayNow')}</p>
              <PayOptions
                label={t('orders.checkout.prepayNow')}
                value={prepayMethod}
                onChange={(v) => {
                  if (v === 'NONE' || v === 'CASH' || v === 'CARD') {
                    setPrepayMethod(v);
                    setPayChoice(null);
                  }
                }}
                items={[
                  { value: 'NONE', label: t('orders.prepay.NONE'), icon: <Ban aria-hidden /> },
                  {
                    value: 'CASH',
                    label: t('orders.prepay.CASH'),
                    icon: <Banknote aria-hidden />,
                  },
                  {
                    value: 'CARD',
                    label: t('orders.prepay.CARD'),
                    icon: <CreditCard aria-hidden />,
                  },
                ]}
              />
              {prepayOn ? (
                <div className="flex flex-col gap-2">
                  <MoneyInput
                    label={t('orders.checkout.prepayAmount')}
                    value={prepayInput === undefined ? payable : prepayInput}
                    onValueChange={(v) => {
                      setPrepayInput(v);
                      setPayChoice(null);
                    }}
                    {...(prepayInvalid ? { error: t('orders.checkout.prepayInvalid') } : {})}
                  />
                  <div className="flex flex-wrap gap-2">
                    <Chip
                      selected={prepaid === payable}
                      onClick={() => {
                        setPrepayInput(payable);
                        setPayChoice(null);
                      }}
                    >
                      {t('orders.checkout.prepayFull')}
                    </Chip>
                    <Chip
                      selected={prepaid === Math.round(payable / 2) && prepaid !== payable}
                      onClick={() => {
                        setPrepayInput(Math.round(payable / 2));
                        setPayChoice(null);
                      }}
                    >
                      {t('orders.checkout.prepayHalf')}
                    </Chip>
                  </div>
                </div>
              ) : null}
            </>
          )}
          {ledger ? null : prepayOn && rest === 0 ? (
            <p className="rounded-md bg-success-soft px-3 py-2 text-sm font-semibold text-success">
              {t('orders.checkout.prepayAll')}
            </p>
          ) : (
            <>
              {prepayOn ? (
                <p className="text-sm font-semibold text-2">
                  {t('orders.checkout.restTo', { amount: formatMoney(rest) })}
                </p>
              ) : null}
              <PayOptions
                label={prepayOn ? t('orders.checkout.restLabel') : t('orders.checkout.payment')}
                value={payment}
                onChange={(v) => {
                  const m = AGENT_PAYMENT_METHODS.find((x) => x === v);
                  if (m) setPayChoice(m);
                }}
                items={AGENT_PAYMENT_METHODS.map((m) => ({
                  value: m,
                  label:
                    prepayOn && m === 'CASH'
                      ? t('orders.checkout.restCourier')
                      : t(`orders.pay.${m}`),
                  icon: PAY_ICON[m],
                }))}
              />
            </>
          )}
          {/* B83: olingan va qarzga yoziladigan summa — avtomatik hisob. */}
          {debtAmount > 0 ? (
            <div
              data-testid="checkout-debt"
              className="flex flex-col gap-1 rounded-md border border-danger/30 bg-danger-soft px-3 py-2.5 text-sm"
            >
              {paidNow > 0 ? (
                <p className="flex items-center justify-between gap-3 font-semibold text-success">
                  <span>{t('orders.checkout.paidNow')}</span>
                  <Money value={paidNow} />
                </p>
              ) : null}
              <p
                data-testid="checkout-debt-amount"
                className="flex items-center justify-between gap-3 font-bold text-danger"
              >
                <span>{t('orders.checkout.debtWillBe')}</span>
                <Money value={debtAmount} />
              </p>
            </div>
          ) : null}
          {!ledger && payment === 'CREDIT' && shop ? (
            <p className={cn('text-sm', creditBlocked ? 'text-danger' : 'text-2')}>
              {t('orders.checkout.creditInfo', {
                debt: formatMoney(shop.debt),
                limit: formatMoney(shop.creditLimit),
                left: formatMoney(creditLeft),
              })}
              {creditBlocked ? ` — ${t('orders.checkout.creditExceeded')}` : ''}
            </p>
          ) : null}
        </Block>

        {/* 4. Izoh */}
        <Block n={4} title={t('orders.checkout.comment')} done={comment.trim().length > 0}>
          <Textarea
            aria-label={t('orders.checkout.comment')}
            placeholder={t('orders.checkout.commentPlaceholder')}
            value={comment}
            maxLength={500}
            rows={2}
            onChange={(e) => {
              setComment(e.target.value);
            }}
          />
          {config.commentChips.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {config.commentChips.map((c) => (
                <Chip
                  key={c}
                  selected={comment.includes(c)}
                  onClick={() => {
                    setComment((prev) =>
                      prev.includes(c)
                        ? prev
                            .replace(c, '')
                            .replace(/^[\s,]+|[\s,]+$/g, '')
                            .replace(/,\s*,/g, ',')
                        : prev.trim()
                          ? `${prev.trim()}, ${c}`
                          : c,
                    );
                  }}
                >
                  {c}
                </Chip>
              ))}
            </div>
          ) : null}
        </Block>

        {/* Yakuniy tekshiruv */}
        <Card className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-3">
            <span className="text-sm text-2">
              {shop ? `${shop.name} · ` : ''}
              {t('cart.summary', {
                qty: f.qty(totals.packs, totals.loose),
                units: totals.units,
              })}{' '}
              ·{' '}
              {ledger
                ? `${t('ledger.summary', { date: calendarDay(soldOn, i18n.language) })} · ${t(`ledger.pay.${payment}`)}`
                : prepayOn
                  ? rest === 0
                    ? t(`orders.prepay.${prepayMethod}`)
                    : `${t(`orders.prepay.${prepayMethod}`)} ${formatMoney(prepaid)} + ${t(`orders.pay.${payment}`)}`
                  : t(`orders.pay.${payment}`)}
            </span>
            <span className="text-right">
              <span className="block text-xs text-3">{t('cart.total')}</span>
              {discount > 0 ? (
                <span className="block text-sm text-3 line-through" data-testid="checkout-subtotal">
                  <Money value={totals.sum} />
                </span>
              ) : null}
              <Money
                value={payable}
                data-testid="checkout-total"
                className="font-display text-2xl font-bold"
              />
            </span>
          </div>
          {discount > 0 ? (
            <p
              className="flex items-center justify-between gap-3 rounded-md bg-success-soft px-3 py-2 text-sm font-semibold text-success"
              data-testid="checkout-discount"
            >
              <span>{t('discount.line')}</span>
              <span>
                −<Money value={discount} />
              </span>
            </p>
          ) : null}
          {blockers.length > 0 ? (
            <ul className="flex flex-col gap-1 text-sm text-danger" aria-live="polite">
              {blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          ) : null}
          <SwipeToConfirm
            label={
              cart.editing
                ? t('orders.checkout.saveEdit')
                : ledger
                  ? t('ledger.save')
                  : t('orders.checkout.send')
            }
            hint={t('orders.checkout.swipeHint')}
            disabled={blockers.length > 0 || busy}
            loading={busy}
            vivid={!cart.editing && !ledger}
            onConfirm={send}
          />
        </Card>
      </PageBody>
      <ShopPickerSheet
        open={picking}
        onOpenChange={setPicking}
        here={here}
        selectedId={shop?.id ?? null}
        onPick={(s) => {
          cart.setShop(s.id);
          setPicking(false);
        }}
      />
    </>
  );
}

const PAY_ICON: Record<AgentPaymentMethod, ReactNode> = {
  CASH: <Truck aria-hidden />,
  CREDIT: <HandCoins aria-hidden />,
  TRANSFER: <Landmark aria-hidden />,
};

/**
 * B68: to'lov usuli — katta plitkalar (surilmaydi, qatorga sig'adi). Tanlangani — asosiy rang,
 * belgi bilan; bosilganda yumshoq "bosilish" animatsiyasi. Klaviatura: ← → strelkalar.
 */
function PayOptions({
  label,
  value,
  onChange,
  items,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  items: readonly { value: string; label: string; icon: ReactNode }[];
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    const step =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (step === 0) return;
    e.preventDefault();
    const next = (i + step + items.length) % items.length;
    const it = items[next];
    if (!it) return;
    onChange(it.value);
    refs.current[next]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="grid gap-2"
      style={{ gridTemplateColumns: `repeat(${String(items.length)}, minmax(0, 1fr))` }}
    >
      {items.map((it, i) => {
        const on = it.value === value;
        return (
          <button
            key={it.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={on}
            tabIndex={on ? 0 : -1}
            onClick={() => {
              onChange(it.value);
            }}
            onKeyDown={(e) => {
              onKey(e, i);
            }}
            className={cn(
              'relative flex min-h-16 flex-col items-center justify-center gap-1 rounded-lg border px-1.5 py-2 text-center text-sm leading-tight font-semibold',
              'transition-[background-color,border-color,color,box-shadow,transform] duration-(--dur) ease-(--ease-out) active:scale-95',
              'focus-visible:shadow-ring focus-visible:outline-none [&_svg]:size-5',
              on
                ? 'border-primary bg-primary text-on-primary shadow-primary'
                : 'border-border bg-surface-2 text-fg hover:border-primary',
            )}
          >
            {on ? (
              <span className="absolute top-1 right-1 flex size-4 items-center justify-center rounded-full bg-on-primary text-primary motion-safe:animate-zoom-in [&_svg]:size-3">
                <Check aria-hidden strokeWidth={3} />
              </span>
            ) : null}
            {it.icon}
            <span className="break-words">{it.label}</span>
          </button>
        );
      })}
    </div>
  );
}

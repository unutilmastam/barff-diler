import { ORDER_STATUSES, OrderStatus, PaymentBadgeKind } from '@barff/shared';
import {
  BottomTabBar,
  Button,
  Card,
  Chip,
  Combobox,
  ConfirmDialog,
  DataTable,
  Dialog,
  EmptyState,
  ErrorState,
  ICON_NAMES,
  Icon,
  IconButton,
  Input,
  Logo,
  Money,
  MoneyInput,
  NavigateButton,
  PaymentBadge,
  PhoneInput,
  PhotoCapture,
  SegmentedControl,
  Select,
  Sheet,
  Sidebar,
  SignaturePad,
  SkeletonCard,
  SkeletonGroup,
  StatCard,
  StatusBadge,
  Stepper,
  SwipeToConfirm,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  ThemeToggle,
  Timeline,
  cn,
  toast,
  type ColumnDef,
  type JuiceTone,
  type SignaturePadHandle,
} from '@barff/ui';
import {
  ArrowRight,
  Check,
  LayoutDashboard,
  Pencil,
  Phone,
  Printer,
  Search,
  User,
  X,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { MOCK_DEALERS, MOCK_ORDERS, type MockOrder } from './mock';

/** /admin/dev/ui — dizayn tizimi namoyishi (faqat dev rejimda). preview.html bo'limlariga mos. */
export default function DevUiPage() {
  return (
    <div className="mx-auto max-w-[1280px] px-5 pt-[max(var(--safe-top),24px)] pb-20">
      <header className="sticky top-3 z-30 flex flex-wrap items-center justify-between gap-4 rounded-lg bg-grad-brand px-4.5 py-3.5 text-fg-inverse shadow-lg">
        <div className="flex items-center gap-3.5">
          <Logo variant="onDark" className="h-8.5" />
          <div>
            <h1 className="text-lg font-bold">Diler tizimi — Dizayn tizimi</h1>
            <small className="text-xs opacity-80">
              /dev/ui · Fresh Premium · yorug&apos; va qorong&apos;i tema · faqat dev rejim
            </small>
          </div>
        </div>
        <ThemeToggle className="bg-fg-inverse/15 [&>button]:text-fg-inverse [&>button[data-state=on]]:text-1" />
      </header>

      <ColorsSection />
      <StatusSection />
      <ButtonsSection />
      <FormSection />
      <ShadowsSection />
      <IconsSection />
      <CardsSection />
      <OverlaysSection />
      <NavigationSection />
      <TableSection />
      <StatesSection />
      <CourierSection />
    </div>
  );
}

function Section({
  no,
  title,
  desc,
  children,
}: {
  no: string;
  title: string;
  desc?: string;
  children: ReactNode;
}) {
  const id = `s${no}`;
  return (
    <section aria-labelledby={id} className="mt-12">
      <div className="mb-4.5 flex flex-wrap items-baseline gap-3">
        <span className="rounded-xs bg-primary-soft px-2 py-0.5 font-mono text-xs font-bold text-primary">
          {no}
        </span>
        <h2 id={id} className="font-heading text-2xl">
          {title}
        </h2>
        {desc ? <p className="text-sm text-2">{desc}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Demo({
  title,
  children,
  className,
}: {
  title?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card appear={false} className={cn('flex min-w-0 flex-col gap-3.5', className)}>
      {title ? <h3 className="text-sm font-bold text-2">{title}</h3> : null}
      {children}
    </Card>
  );
}

const Row = ({ children, className }: { children: ReactNode; className?: string }) => (
  <div className={cn('flex flex-wrap items-center gap-2.5', className)}>{children}</div>
);

/* ------------------------------------------------------------------ 01 */
const RAMP = [
  ['50', 'bg-brf-50 text-brf-900'],
  ['100', 'bg-brf-100 text-brf-900'],
  ['200', 'bg-brf-200 text-brf-900'],
  ['300', 'bg-brf-300 text-brf-900'],
  ['400', 'bg-brf-400 text-brf-900'],
  ['500 ★', 'bg-brf-500 text-fg-inverse'],
  ['600', 'bg-brf-600 text-fg-inverse'],
  ['700', 'bg-brf-700 text-fg-inverse'],
  ['800', 'bg-brf-800 text-fg-inverse'],
  ['900', 'bg-brf-900 text-fg-inverse'],
  ['950', 'bg-brf-950 text-fg-inverse'],
] as const;

const JUICES: readonly (readonly [JuiceTone, string, string])[] = [
  ['granat', 'Anor', 'bg-juice-granat'],
  ['apelsin', 'Apelsin', 'bg-juice-apelsin'],
  ['olcha', 'Olcha', 'bg-juice-olcha'],
  ['shaftoli', 'Shaftoli', 'bg-juice-shaftoli'],
  ['olma', 'Olma', 'bg-juice-olma'],
  ['multifrukt', 'Multifrukt', 'bg-juice-multifrukt'],
  ['qulupnay', 'Qulupnay', 'bg-juice-qulupnay'],
];

function ColorsSection() {
  return (
    <Section
      no="01"
      title="Ranglar"
      desc="BARFF yashil — asosiy. Ta'm ranglari — mahsulot va grafiklar uchun urg'u."
    >
      <div className="grid grid-cols-11 overflow-hidden rounded-md shadow-sm">
        {RAMP.map(([n, cls]) => (
          <div
            key={n}
            className={cn('flex h-14 items-end p-1.5 font-mono text-[10px] font-semibold', cls)}
          >
            <span className="max-sm:sr-only">{n}</span>
          </div>
        ))}
      </div>
      <div className="mt-4 grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-4">
        {JUICES.map(([key, name, cls]) => (
          <div
            key={key}
            className="overflow-hidden rounded-md border border-border bg-surface shadow-sm"
          >
            <div className={cn('h-16', cls)} />
            <p className="px-2.5 pt-2 text-xs font-semibold">{name}</p>
            <code className="block px-2.5 pb-2.5 font-mono text-[11px] text-3">--juice-{key}</code>
          </div>
        ))}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ 02 */
function StatusSection() {
  const [i, setI] = useState(0);
  const current = ORDER_STATUSES[i % ORDER_STATUSES.length] ?? OrderStatus.NEW;
  return (
    <Section
      no="02"
      title="Buyurtma holatlari"
      desc='Nom va rang — packages/shared dagi xaritadan. "Yo&apos;lda" — pulsatsiya.'
    >
      <Demo>
        <Row>
          {ORDER_STATUSES.map((s) => (
            <StatusBadge key={s} status={s} />
          ))}
        </Row>
        <Row>
          <PaymentBadge kind={PaymentBadgeKind.PAID} />
          <PaymentBadge kind={PaymentBadgeKind.CASH} />
          <PaymentBadge kind={PaymentBadgeKind.CREDIT} />
        </Row>
        <Row className="border-t border-border pt-3.5">
          <span className="text-sm text-2">Rang silliq o&apos;tishi:</span>
          <StatusBadge status={current} />
          <Button
            size="sm"
            variant="secondary"
            onClick={() => {
              setI((v) => v + 1);
            }}
          >
            Keyingi holat
          </Button>
          <StatusBadge status={OrderStatus.ON_THE_WAY} size="sm" />
        </Row>
      </Demo>
    </Section>
  );
}

/* ------------------------------------------------------------------ 03 */
function ButtonsSection() {
  return (
    <Section
      no="03"
      title="Tugmalar"
      desc="Tugma ≥ 44px. Asosiy tugmada yashil soya. Bosilganda scale(0.97)."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Demo title="Variantlar">
          <Row>
            <Button iconLeft={<Check size={20} aria-hidden />}>Tasdiqlash</Button>
            <Button variant="secondary" iconLeft={<Pencil size={20} aria-hidden />}>
              Tahrirlash
            </Button>
            <Button variant="danger" iconLeft={<X size={20} aria-hidden />}>
              Rad etish
            </Button>
            <Button variant="success" iconLeft={<Icon.OrderReady size={20} />}>
              Tayyor
            </Button>
            <Button variant="ghost">Bekor</Button>
            <IconButton label="Qo'ng'iroq" icon={<Phone size={20} aria-hidden />} />
          </Row>
          <Button size="lg" fullWidth iconLeft={<Icon.RouteNavigate size={22} />}>
            Qabul qilish va yo&apos;lga chiqish
          </Button>
        </Demo>
        <Demo title="O'lchamlar va holatlar">
          <Row>
            <Button size="sm">sm 36</Button>
            <Button size="md">md 44</Button>
            <Button size="lg">lg 56</Button>
          </Row>
          <Row>
            <Button loading>Saqlanmoqda</Button>
            <Button disabled variant="secondary">
              O&apos;chirilgan
            </Button>
            <Button variant="secondary" iconRight={<ArrowRight size={20} aria-hidden />}>
              Savat
            </Button>
            <IconButton
              label="Chop etish"
              variant="ghost"
              icon={<Printer size={20} aria-hidden />}
            />
            <IconButton label="Yuklanmoqda" loading icon={<Printer size={20} aria-hidden />} />
          </Row>
        </Demo>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ 04 */
const SLOTS = [
  { value: '09', label: '09:00–12:00' },
  { value: '12', label: '12:00–15:00' },
  { value: '15', label: '15:00–18:00' },
];

function FormSection() {
  const [phone, setPhone] = useState('');
  const [money, setMoney] = useState<number | null>(1_250_000);
  const [qty, setQty] = useState(6);
  const [slot, setSlot] = useState('12');
  const [dealer, setDealer] = useState<string | null>(null);
  const [cats, setCats] = useState<string[]>(['all']);
  const toggleCat = (k: string) => {
    setCats((c) =>
      c.includes(k) ? c.filter((x) => x !== k) : [...c.filter((x) => x !== 'all'), k],
    );
  };

  return (
    <Section
      no="04"
      title="Forma elementlari"
      desc="Input ≥ 16px (iPhone zoom qilmaydi), balandlik 48px, fokus halqasi."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Demo>
          <Input
            label="Yetkazish manzili"
            placeholder="Tuman, ko'cha, uy"
            defaultValue="MOCK Denov sh., Sharof Rashidov ko'chasi, 14"
            iconLeft={<Icon.MapPinStore />}
          />
          <PhoneInput
            label="Telefon"
            value={phone}
            onValueChange={(f) => {
              setPhone(f);
            }}
            hint="+998 avtomatik qo'shiladi"
          />
          <MoneyInput label="To'lov summasi" value={money} onValueChange={setMoney} />
          <Input
            label="INN"
            required
            error="INN 9 ta raqamdan iborat bo'lishi kerak"
            defaultValue="1234"
          />
          <Textarea label="Izoh" placeholder="Masalan: darvoza orqa tomonda" />
        </Demo>
        <Demo>
          <Select
            label="Narx turi"
            placeholder="Tanlang"
            options={[
              { value: 'base', label: 'Asosiy narx' },
              { value: 'vip', label: 'Ulgurji (MOCK)' },
              { value: 'off', label: 'Arxivlangan', disabled: true },
            ]}
          />
          <Combobox
            label="Diler"
            value={dealer}
            onValueChange={setDealer}
            options={MOCK_DEALERS}
            placeholder="Diler qidirish"
            searchPlaceholder="Nom yoki telefon…"
          />
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-2">Vaqt oralig&apos;i</span>
            <SegmentedControl
              aria-label="Vaqt oralig'i"
              items={SLOTS}
              value={slot}
              onValueChange={setSlot}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-2">Kategoriya</span>
            <Row className="gap-2">
              <Chip
                selected={cats.includes('all')}
                onSelectedChange={() => {
                  setCats(['all']);
                }}
              >
                Hammasi
              </Chip>
              {JUICES.slice(0, 5).map(([key, name]) => (
                <Chip
                  key={key}
                  dot={key}
                  selected={cats.includes(key)}
                  onSelectedChange={() => {
                    toggleCat(key);
                  }}
                >
                  {name}
                </Chip>
              ))}
            </Row>
          </div>
          <Row className="justify-between">
            <span className="text-sm font-semibold text-2">Miqdor (yashik) — uzoq bosing</span>
            <Stepper
              label="Anor sharbati, yashik"
              unit="yashik"
              value={qty}
              onChange={setQty}
              max={99}
            />
          </Row>
          <Row className="justify-between">
            <span className="text-sm font-semibold text-2">Ombor (katta)</span>
            <Stepper label="Ombor miqdori" size="lg" value={qty} onChange={setQty} max={99} />
          </Row>
        </Demo>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ 05 */
function ShadowsSection() {
  const items = [
    ['shadow-xs', 'shadow-xs'],
    ['shadow-sm', 'shadow-sm'],
    ['shadow-md', 'shadow-md'],
    ['shadow-lg', 'shadow-lg'],
    ['shadow-xl', 'shadow-xl'],
  ] as const;
  return (
    <Section
      no="05"
      title="Soyalar"
      desc='Qatlamli, yashil tusli — "qimmat" ilova hissi shu yerdan.'
    >
      <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-5">
        {items.map(([name, cls]) => (
          <div
            key={name}
            className={cn(
              'grid h-24 place-items-center rounded-lg bg-surface font-mono text-xs font-semibold text-2',
              cls,
            )}
          >
            {name}
          </div>
        ))}
        <div className="grid h-24 place-items-center rounded-lg bg-primary font-mono text-xs font-semibold text-on-primary shadow-primary">
          shadow-primary
        </div>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ 06 */
function IconsSection() {
  return (
    <Section
      no="06"
      title="BARFF SVG ikonkalar"
      desc="24×24, chiziq 1.75, yumaloq uchlar, currentColor. SVGR → <Icon.Name />. Qolganlari — lucide-react."
    >
      <div className="grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-2.5">
        {ICON_NAMES.map(([slug, name]) => {
          const C = Icon[name];
          return (
            <div
              key={slug}
              className="flex flex-col items-center gap-2.5 rounded-md border border-border bg-surface px-2 pt-4.5 pb-3 shadow-xs"
            >
              <div className="grid size-12 place-items-center rounded-md bg-primary-soft text-primary">
                <C size={26} />
              </div>
              <code className="text-center font-mono text-[10.5px] text-3">{name}</code>
            </div>
          );
        })}
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ 07 */
function CardsSection() {
  return (
    <Section
      no="07"
      title="Kartalar va KPI"
      desc="Karta radiusi 20px, paydo bo'lishda y: 8 → 0. Pul: tabular raqamlar."
    >
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Yangi"
          value="7"
          tone="new"
          icon={<Icon.OrderNew />}
          delta="+3 so'nggi soatda"
        />
        <StatCard
          label="Omborda"
          value="11"
          tone="picking"
          icon={<Icon.PickList />}
          delta="286 yashik"
          deltaTone="neutral"
        />
        <StatCard
          label="Yo'lda"
          value="9"
          tone="way"
          icon={<Icon.DeliveryTruck />}
          delta="5 kuryer"
          deltaTone="neutral"
        />
        <StatCard
          label="Bugungi savdo"
          value={<Money value={84_600_000} short />}
          tone="primary"
          icon={<Icon.PaymentPaid />}
          delta="+12% kechagiga"
        />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Card interactive className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <b className="font-display text-lg font-extrabold">BRF-0042</b>
            <StatusBadge status={OrderStatus.ON_THE_WAY} />
          </div>
          <p className="text-sm text-2">MOCK Denov Savdo · 12 yashik</p>
          <div className="flex items-center justify-between">
            <Money value={3_450_000} className="font-display font-extrabold" />
            <PaymentBadge kind={PaymentBadgeKind.CASH} />
          </div>
        </Card>
        <Card padding="md" elevation="sm" className="border-l-4 border-l-st-issue">
          <b className="text-sm">Kamomad:</b>
          <p className="text-sm text-2">Olma sharbati — 5 o&apos;rniga 3 yashik bor (MOCK).</p>
        </Card>
        <Card elevation="lg" className="bg-grad-brand text-fg-inverse">
          <small className="opacity-80">Holati</small>
          <h4 className="font-heading text-xl">Yo&apos;lda — sizga kelmoqda</h4>
          <p className="mt-2 text-sm opacity-90">Oraliq: 12:00–15:00 · 6,4 km (MOCK)</p>
        </Card>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ 08 */
function OverlaysSection() {
  const [sheet, setSheet] = useState(false);
  return (
    <Section
      no="08"
      title="Oynalar va bildirishnomalar"
      desc="Sheet: telefonda pastdan (sudrab yopiladi), kompyuterda o'ngdan. Toast: telefonda pastda, kompyuterda yuqori o'ngda."
    >
      <Demo>
        <Row>
          <Button
            variant="secondary"
            onClick={() => {
              setSheet(true);
            }}
          >
            Sheet ochish
          </Button>
          <Dialog
            trigger={<Button variant="secondary">Dialog</Button>}
            title="Mahsulot qo'shish"
            description="Forma namunasi"
            footer={<Button>Saqlash</Button>}
          >
            <Input label="Nomi" placeholder="Anor sharbati 1 L" />
          </Dialog>
          <ConfirmDialog
            trigger={<Button variant="danger">Rad etish</Button>}
            tone="danger"
            title="Buyurtmani rad etasizmi?"
            description="Diler bildirishnoma oladi. Bu amalni qaytarib bo'lmaydi."
            confirmLabel="Ha, rad etish"
            onConfirm={() =>
              new Promise<void>((r) => {
                setTimeout(() => {
                  toast.success('Buyurtma rad etildi');
                  r();
                }, 700);
              })
            }
          />
          <Button
            variant="ghost"
            onClick={() => {
              toast.success('Buyurtma yuborildi', { description: 'BRF-0046 · admin tekshiradi' });
            }}
          >
            Toast: muvaffaqiyat
          </Button>
          <Button
            variant="ghost"
            onClick={() => {
              toast.error("Internet aloqasi yo'q", {
                action: { label: 'Qayta', onClick: () => undefined },
              });
            }}
          >
            Toast: xato
          </Button>
        </Row>
      </Demo>
      <Sheet
        open={sheet}
        onOpenChange={setSheet}
        title="Savat"
        description="8 yashik · 96 dona (MOCK)"
        footer={
          <Button
            size="lg"
            onClick={() => {
              setSheet(false);
            }}
          >
            Buyurtma berish
          </Button>
        }
      >
        <div className="flex flex-col gap-3">
          {JUICES.slice(0, 4).map(([key, name], idx) => (
            <div
              key={key}
              className="flex items-center justify-between gap-3 rounded-md border border-border p-3"
            >
              <div>
                <b className="text-sm">{name} sharbati</b>
                <div className="text-xs text-3">1 L · 12 dona</div>
              </div>
              <Stepper label={`${name}, yashik`} value={idx + 1} onChange={() => undefined} />
            </div>
          ))}
        </div>
      </Sheet>
    </Section>
  );
}

/* ------------------------------------------------------------------ 09 */
const TABS = [
  { key: 'catalog', label: 'Katalog', icon: <Icon.JuiceBottle /> },
  { key: 'orders', label: 'Buyurtmalar', icon: <Icon.OrderTimeline />, badge: 2 },
  { key: 'balance', label: 'Balans', icon: <Icon.CreditDebt /> },
  { key: 'profile', label: 'Profil', icon: <User aria-hidden /> },
];

const SIDEBAR = [
  {
    items: [
      { key: 'home', label: 'Bosh sahifa', icon: <LayoutDashboard aria-hidden /> },
      { key: 'orders', label: 'Buyurtmalar', icon: <Icon.OrderTimeline />, badge: 7 },
      { key: 'delivery', label: 'Yetkazish', icon: <Icon.DeliveryTruck /> },
      { key: 'warehouse', label: 'Ombor', icon: <Icon.Warehouse /> },
    ],
  },
  {
    title: 'Katalog',
    items: [
      { key: 'products', label: 'Mahsulotlar', icon: <Icon.JuiceBottle /> },
      { key: 'dealers', label: 'Dilerlar', icon: <Icon.DealerShop /> },
      { key: 'couriers', label: 'Kuryerlar', icon: <Icon.Courier /> },
    ],
  },
  {
    title: 'Moliya',
    items: [
      { key: 'payments', label: "To'lovlar va qarz", icon: <Icon.CreditDebt /> },
      { key: 'reports', label: 'Hisobotlar', icon: <Icon.StockLevel /> },
    ],
  },
];

function NavigationSection() {
  const [tab, setTab] = useState('orders');
  const [side, setSide] = useState('orders');
  return (
    <Section
      no="09"
      title="Navigatsiya"
      desc="Telefon — pastki tab bar (shisha), planshet — rail 76px, kompyuter — sidebar 264px."
    >
      <div className="grid gap-4 lg:grid-cols-[auto_1fr]">
        <div className="flex h-[620px] gap-3 overflow-hidden rounded-lg shadow-lg">
          <Sidebar
            groups={SIDEBAR}
            activeKey={side}
            onSelect={setSide}
            header={<Logo variant="onDark" className="h-7.5" />}
          />
          <Sidebar
            groups={SIDEBAR}
            activeKey={side}
            onSelect={setSide}
            collapsed
            className="max-md:hidden"
          />
        </div>
        <div className="flex flex-col gap-4">
          <Demo title="Tabs">
            <Tabs defaultValue="new">
              <TabsList>
                <TabsTrigger value="new">
                  <Icon.OrderNew /> Yangi
                </TabsTrigger>
                <TabsTrigger value="picking">
                  <Icon.PickList /> Omborda
                </TabsTrigger>
                <TabsTrigger value="way">
                  <Icon.DeliveryTruck /> Yo&apos;lda
                </TabsTrigger>
              </TabsList>
              <TabsContent value="new">Yangi buyurtmalar ro&apos;yxati (MOCK).</TabsContent>
              <TabsContent value="picking">Ombordagi buyurtmalar.</TabsContent>
              <TabsContent value="way">Yo&apos;ldagi buyurtmalar.</TabsContent>
            </Tabs>
          </Demo>
          <div className="relative mx-auto h-72 w-full max-w-sm overflow-hidden rounded-xl border border-border bg-bg bg-grad-mesh shadow-lg">
            <p className="p-5 text-sm text-2">Telefon ekrani — pastki panel:</p>
            <BottomTabBar items={TABS} activeKey={tab} onSelect={setTab} className="absolute!" />
          </div>
        </div>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ 10 */
const columns: ColumnDef<MockOrder>[] = [
  { accessorKey: 'number', header: 'Raqam', meta: { label: 'Raqam' }, enableHiding: false },
  { accessorKey: 'dealer', header: 'Diler', meta: { label: 'Diler' } },
  {
    accessorKey: 'status',
    header: 'Holat',
    meta: { label: 'Holat' },
    cell: ({ row }) => <StatusBadge status={row.original.status} size="sm" />,
  },
  {
    accessorKey: 'payment',
    header: "To'lov",
    meta: { label: "To'lov" },
    cell: ({ row }) => <PaymentBadge kind={row.original.payment} />,
  },
  { accessorKey: 'boxes', header: 'Yashik', meta: { label: 'Yashik', align: 'right' } },
  {
    accessorKey: 'total',
    header: 'Summa',
    meta: { label: 'Summa', align: 'right' },
    cell: ({ row }) => <Money value={row.original.total} className="font-semibold" />,
  },
];

function TableSection() {
  const [mode, setMode] = useState('data');
  return (
    <Section
      no="10"
      title="Jadval (DataTable)"
      desc="Saralash, qidirish, ustun tanlash. Telefonda kartalarga aylanadi. 4 holat."
    >
      <SegmentedControl
        aria-label="Jadval holati"
        className="mb-3"
        value={mode}
        onValueChange={setMode}
        items={[
          { value: 'data', label: "Ma'lumot" },
          { value: 'loading', label: 'Yuklanmoqda' },
          { value: 'empty', label: "Bo'sh" },
          { value: 'error', label: 'Xato' },
        ]}
      />
      <DataTable
        data={mode === 'data' ? MOCK_ORDERS : []}
        columns={columns}
        getRowId={(r) => r.id}
        loading={mode === 'loading'}
        error={mode === 'error'}
        onRetry={() => {
          setMode('data');
        }}
        emptyIcon={<Icon.OrderTimeline />}
        emptyTitle="Buyurtmalar yo'q"
        emptyDescription="Yangi buyurtma kelganda shu yerda paydo bo'ladi."
        onRowClick={(r) => {
          toast(`${r.number} ochildi`);
        }}
        renderCard={(r) => (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <b className="font-display">{r.number}</b>
              <StatusBadge status={r.status} size="sm" />
            </div>
            <div className="text-sm text-2">
              {r.dealer} · {r.boxes} yashik
            </div>
            <div className="flex items-center justify-between">
              <Money value={r.total} className="font-display font-extrabold" />
              <PaymentBadge kind={r.payment} />
            </div>
          </div>
        )}
      />
    </Section>
  );
}

/* ------------------------------------------------------------------ 11 */
function StatesSection() {
  return (
    <Section
      no="11"
      title="Ekran holatlari va Timeline"
      desc="Har bir ekran: yuklanmoqda (skeleton) · bo'sh · xato · ma'lumot."
    >
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Demo title="Yuklanmoqda">
          <SkeletonGroup className="flex flex-col gap-2">
            <SkeletonCard />
            <SkeletonCard />
            <SkeletonCard />
          </SkeletonGroup>
        </Demo>
        <Demo title="Bo'sh">
          <EmptyState
            icon={<Icon.JuiceCrate />}
            title="Savat bo'sh"
            description="Katalogdan sharbat tanlang."
            action={<Button iconLeft={<Search size={18} aria-hidden />}>Katalog</Button>}
            className="py-4"
          />
        </Demo>
        <Demo title="Xato">
          <ErrorState
            onRetry={() => {
              toast('Qayta yuklanmoqda…');
            }}
            className="py-4"
          />
        </Demo>
        <Demo title="Timeline">
          <Timeline
            items={[
              {
                key: '1',
                title: 'Buyurtma qabul qilindi',
                description: 'Bugun, 09:12',
                state: 'done',
              },
              { key: '2', title: 'Admin tasdiqladi', description: '09:26', state: 'done' },
              {
                key: '3',
                title: "Omborda yig'ildi — tayyor",
                description: '11:40 · 12 yashik',
                state: 'done',
              },
              {
                key: '4',
                title: "Yo'lda",
                description: '13:52 · jonli',
                state: 'current',
                icon: <Icon.DeliveryTruck />,
              },
              {
                key: '5',
                title: 'Yetkazildi',
                description: 'Kutilmoqda',
                state: 'pending',
                icon: <Icon.OrderReady />,
              },
            ]}
          />
        </Demo>
      </div>
    </Section>
  );
}

/* ------------------------------------------------------------------ 12 */
function CourierSection() {
  const sig = useRef<SignaturePadHandle>(null);
  const [photo, setPhoto] = useState<Blob | null>(null);
  return (
    <Section
      no="12"
      title="Kuryer komponentlari"
      desc="Surib tasdiqlash, navigatsiya, imzo va rasm dalili."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Demo title="Topshiriq">
          <div className="flex gap-2.5 text-sm">
            <Icon.MapPinStore size={20} className="mt-0.5 shrink-0 text-primary" />
            <div>
              <b>MOCK Denov Savdo MChJ</b> — Sharof Rashidov ko&apos;chasi, 14
              <small className="block text-3">Mo&apos;ljal: bozor yonida, orqa darvoza</small>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-md border-[1.5px] border-dashed border-current bg-pay-cash-bg p-3 text-pay-cash">
            <Icon.CashCollect size={28} />
            <div>
              <small className="block text-[10.5px] font-bold tracking-[0.06em]">
                NAQD OLINADI
              </small>
              <Money value={3_450_000} className="font-display text-xl font-extrabold" />
            </div>
          </div>
          <SwipeToConfirm
            label="Qabul qilish"
            hint="Yandex Navigator ochiladi"
            icon={<Icon.RouteNavigate />}
            onConfirm={() =>
              new Promise<void>((r) => {
                setTimeout(() => {
                  toast.success('Qabul qilindi');
                  r();
                }, 800);
              })
            }
          />
          <NavigateButton to={{ lat: 38.2667, lon: 67.8964 }} variant="secondary" fullWidth />
        </Demo>
        <Demo title="Topshirish dalili">
          <SignaturePad ref={sig} />
          <Row>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                toast(
                  sig.current?.isEmpty()
                    ? "Imzo yo'q"
                    : `SVG: ${String(sig.current?.toSVG().length)} belgi`,
                );
              }}
            >
              Imzoni eksport
            </Button>
          </Row>
          <PhotoCapture value={photo} onChange={setPhoto} />
        </Demo>
      </div>
    </Section>
  );
}

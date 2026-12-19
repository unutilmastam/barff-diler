// B87: admin 3D ikonkalari ro'yxatini yaratadi: `node scripts/gen-icons3d.mjs`.
// apps/admin/src/icons3d/icons.gen.json: { lucide, barff } — har ikonka [fayl nomi, turi, rangi,
// belgi shakli]. lucide — admin, core va ui kodida ishlatilganlar; barff — design/icons/*.svg.
// Build'da apps/admin/vite.config.ts `icons3d` plagini har ikonkani alohida modul qiladi.
// Belgi shakli lucide-react paketidan olinadi; 3D qobiq — apps/admin/src/icons3d/render.tsx.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(root, 'packages/ui/package.json'));
const lucideRoot = path.dirname(require.resolve('lucide-react/package.json'));
const esm = path.join(lucideRoot, 'dist/esm');
const outDir = path.join(root, 'apps/admin/src/icons3d');

// Kichik boshqaruv belgilari — plitkasiz bo'rtiq belgi (tugmalar ichida).
const BARE = new Set([
  'ArrowDown',
  'ArrowLeft',
  'ArrowUp',
  'ArrowUpDown',
  'ArrowLeftRight',
  'ArrowRight',
  'Check',
  'CheckCheck',
  'ChevronDown',
  'ChevronLeft',
  'ChevronRight',
  'ChevronUp',
  'ChevronsUpDown',
  'ChevronsRight',
  'Circle',
  'Ellipsis',
  'GripVertical',
  'LoaderCircle',
  'Minus',
  'Plus',
  'X',
]);
// Mijoz talabi (2026-12-19): "Tahrirlash" — kichik, ixcham doira.
const COMPACT = new Set(['Pencil']);

const TONE = [
  [
    'red',
    /Trash|Ban|CircleX|PackageX|ShieldOff|TriangleExclamation|ShieldExclamation|LinkBroken|BellOff|MapPinOff|Flame|EyeOff|^X$|SetLogout|Failed|TrendingDown|Undo/,
  ],
  [
    'green',
    /Banknote|Wallet|HandCoins|Landmark|CashCollect|PaymentPaid|CircleCheck|BadgeCheck|PackageCheck|MailCheck|UserCheck|FolderCheck|CalendarCheck|ShieldCheck|TrendingUp|^Check|Download|CloudDownload|ImageDown/,
  ],
  [
    'amber',
    /Alarm|Clock|Calendar|Star|Trophy|Zap|Sparkles|Sun|Lightbulb|Percent|Gift|Megaphone|Fuel|Gauge|Key|Lock|CircleExclamation|TimeSlot/,
  ],
  ['pink', /CreditDebt|Receipt|Tags|ShoppingBag|ShoppingCart|Heart/],
  [
    'sky',
    /Mail|Message|Phone|Send|Bell|Telegram|Push|Radio|Bluetooth|Share|Link|Smartphone|Monitor|Moon|SetTheme|Language|Info|SetAbout|SetSound/,
  ],
  ['violet', /User|Contact|People|Courier|Rocket|Android|Install|Update|Camera|Image|Eye|Proof/],
  [
    'teal',
    /Truck|Route|MapPin|Navigation|Locate|Crosshair|DealerShop|Store|Delivery|Warehouse|Factory|Building|SetTarget/,
  ],
  [
    'indigo',
    /File|Clipboard|Notebook|Printer|Invoice|Archive|Folder|Columns|PickList|Timeline|Pen|Pencil|Copy|Signature|Activity|Chart|Layout|Order|HardDrive|Ledger|Stats/,
  ],
  ['blue', /Package|Boxes|Juice|Stock|Scale/],
  [
    'slate',
    /Settings|Cog|Wrench|Sliders|Search|Pause|Play|Refresh|Rotate|ExternalLink|Grip|Ellipsis|Circle|Loader|Minus|Plus|Arrow|Chevron/,
  ],
];
// Rang — ham import nomi, ham asl lucide nomi bo'yicha (TriangleAlert = triangle-exclamation-point).
const pascal = (k) => k.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase());
const toneOf = (...ns) => (TONE.find(([, re]) => ns.some((n) => re.test(n))) ?? ['blue'])[0];
const kindOf = (n) => (COMPACT.has(n) ? 'c' : BARE.has(n) ? 'b' : 't');
const kebab = (n) => n.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

// 1) Ishlatilgan lucide nomlari (admin + core + ui manba kodi).
const files = execFileSync(
  'git',
  ['ls-files', 'apps/admin/src', 'packages/core/src', 'packages/ui/src'],
  {
    cwd: root,
    encoding: 'utf8',
  },
)
  .split('\n')
  .filter((f) => /\.tsx?$/.test(f));
const blocks = files.flatMap((f) =>
  [
    ...fs
      .readFileSync(path.join(root, f), 'utf8')
      .matchAll(/import \{([^}]*)\} from 'lucide-react'/g),
  ].map((m) => `{${m[1]}}`),
);
const names = new Set();
for (const block of blocks) {
  const inner = block.slice(block.indexOf('{') + 1, block.indexOf('}'));
  for (const part of inner.split(',')) {
    const t = part.trim();
    if (!t || t.startsWith('type ')) continue;
    const name = t.split(/\s+as\s+/)[0].trim();
    if (/^[A-Z]/.test(name) && !name.startsWith('Lucide')) names.add(name);
  }
}

// 2) Nom → ikonka fayli (lucide-react eksport xaritasi, taxalluslar bilan).
const index = fs.readFileSync(path.join(esm, 'lucide-react.mjs'), 'utf8');
const fileOf = new Map();
for (const m of index.matchAll(/export \{([^}]*)\} from '\.\/icons\/([^']+)\.mjs'/g)) {
  for (const p of m[1].split(',')) {
    const alias = p.trim().split(/\s+as\s+/)[1];
    if (alias) fileOf.set(alias.trim(), m[2]);
  }
}

const attrs = (o) =>
  Object.entries(o)
    .filter(([k]) => k !== 'key')
    .map(([k, v]) => `${k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())}="${String(v)}"`)
    .join(' ');

const data = { lucide: {}, barff: {} };
for (const n of [...names].sort()) {
  const file = fileOf.get(n);
  if (!file) throw new Error(`lucide ikonkasi topilmadi: ${n}`);
  const mod = await import(pathToFileURL(path.join(esm, 'icons', `${file}.mjs`)).href);
  const body = mod.__iconData.node.map(([t, a]) => `<${t} ${attrs(a)}/>`).join('');
  data.lucide[n] = [file, kindOf(n), toneOf(n, pascal(file)), body];
}

// 3) BARFF maxsus ikonkalari.
const svgs = fs
  .readdirSync(path.join(root, 'design/icons'))
  .filter((f) => f.endsWith('.svg'))
  .sort();
for (const f of svgs) {
  const name = pascal(f.replace(/\.svg$/, ''));
  const raw = fs.readFileSync(path.join(root, 'design/icons', f), 'utf8');
  const body = raw
    .replace(/^[\s\S]*?<svg[^>]*>/, '')
    .replace(/<\/svg>\s*$/, '')
    .trim();
  data.barff[name] = [kebab(name), kindOf(name), toneOf(name), body];
}
fs.writeFileSync(path.join(outDir, 'icons.gen.json'), `${JSON.stringify(data, null, 1)}\n`);
console.log(`lucide: ${String(names.size)}, BARFF: ${String(svgs.length)}`);

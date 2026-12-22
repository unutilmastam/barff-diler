// API ni bitta dist/server.js fayliga bundle qiladi — serverda `npm install` shart emas (docs/07).
// dist/ tarkibi = cPanel'dagi barff-diler-api/ papkasi:
//   server.js, app.cjs (cPanel startup fayli), migrations/, docs-static/ (Swagger UI),
//   mock-products/ (MOCK rasmlar), package.json
import { execSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';

const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync('package.json', 'utf8'));

function gitSha() {
  // BUILD_SHA — deploy.yml (workflow_run'da GITHUB_SHA boshqa commitni ko'rsatishi mumkin).
  const sha = process.env.BUILD_SHA ?? process.env.GITHUB_SHA;
  if (sha) return sha.slice(0, 7);
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return 'local';
  }
}

const version = `${pkg.version}+${gitSha()}`;

rmSync('dist', { recursive: true, force: true });

await build({
  entryPoints: ['src/server.ts'],
  outfile: 'dist/server.js',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  sourcemap: true,
  minify: false,
  legalComments: 'none',
  define: { __APP_VERSION__: JSON.stringify(version) },
  // pino-pretty faqat developmentda (transport) — bundle'ga kirmaydi.
  external: ['pino-pretty'],
  // ESM bundle ichidagi CommonJS kutubxonalar uchun `require`, `__dirname`.
  banner: {
    js: [
      "import { createRequire as __createRequire } from 'node:module';",
      "import { fileURLToPath as __fileURLToPath } from 'node:url';",
      "import { dirname as __pathDirname } from 'node:path';",
      'const require = __createRequire(import.meta.url);',
      'const __filename = __fileURLToPath(import.meta.url);',
      'const __dirname = __pathDirname(__filename);',
    ].join('\n'),
  },
  logLevel: 'info',
});

// cPanel "Setup Node.js App" startup fayli. Passenger ilovani `require()` bilan yuklaydi —
// CommonJS o'ram ESM bundle'ni import() qiladi (Node 20 ning barcha versiyalarida ishlaydi).
writeFileSync(
  'dist/app.cjs',
  [
    '// cPanel / Phusion Passenger startup fayli (docs/DEPLOY.md). Tahrirlamang — build.mjs yaratadi.',
    '// B104: Node 22+ — kompilyatsiya keshi (Passenger jarayonni tez-tez qayta yoqadi; keyingi',
    "// yonishlar tezroq). Eski Node — e'tiborsiz.",
    'try {',
    "  const m = require('node:module');",
    "  if (typeof m.enableCompileCache === 'function') m.enableCompileCache();",
    '} catch {',
    '  // kesh ixtiyoriy',
    '}',
    "import('./server.js').catch((error) => {",
    '  console.error(error);',
    '  process.exit(1);',
    '});',
    '',
  ].join('\n'),
);

// Migratsiyalar (node server.js migrate)
cpSync('migrations', 'dist/migrations', { recursive: true });

// MOCK mahsulot rasmlari (seed: products/mock-<ta'm>.webp → mock-products/<ta'm>.webp,
// variant: mock-<ta'm>-400.webp → mock-products/<ta'm>-400.webp).
mkdirSync('dist/mock-products', { recursive: true });
for (const flavor of readdirSync('../../assets/products')) {
  const src = join('../../assets/products', flavor, `${flavor}-350-front-480.webp`);
  if (existsSync(src)) cpSync(src, join('dist/mock-products', `${flavor}.webp`));
  // B08: 200/400/800 px variantlar (scripts/product-image-variants.py) — srcset uchun.
  for (const w of [200, 400, 800]) {
    const v = join('../../assets/products', flavor, `${flavor}-350-front-${String(w)}.webp`);
    if (existsSync(v)) cpSync(v, join('dist/mock-products', `${flavor}-${String(w)}.webp`));
  }
}

// Nakladnoy logosi (src/lib/invoice-pdf.ts → dist/brand)
mkdirSync('dist/brand', { recursive: true });
cpSync('../../assets/brand/barff-logo-dark-360.png', 'dist/brand/barff-logo-dark-360.png');

// PDF shriftlari: kirill uchun DejaVu Sans (src/lib/pdf-fonts.ts → dist/fonts)
mkdirSync('dist/fonts', { recursive: true });
for (const f of ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf', 'LICENSE-DejaVu.txt']) {
  cpSync(join('../../assets/fonts', f), join('dist/fonts', f));
}

// Swagger UI statik fayllari (@fastify/swagger-ui baseDir)
const swaggerUiDir = dirname(require.resolve('@fastify/swagger-ui/package.json'));
mkdirSync('dist/docs-static', { recursive: true });
cpSync(join(swaggerUiDir, 'static'), 'dist/docs-static', { recursive: true });

// cPanel Node.js App uchun minimal package.json (docs/07 §3)
writeFileSync(
  'dist/package.json',
  JSON.stringify(
    {
      name: 'barff-diler-api',
      version,
      private: true,
      type: 'module',
      main: 'app.cjs',
      engines: { node: '>=20' },
    },
    null,
    2,
  ) + '\n',
);

console.log(`API ${version} → dist/`);

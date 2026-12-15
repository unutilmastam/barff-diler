/**
 * B59: BARFF Android ilovalari — TWA (Trusted Web Activity) qobig'i.
 *
 * Ilova ichida sayt (https://diler.barff.uz/<ilova>/) Chrome dvigatelida ochiladi: saytga yangi
 * versiya chiqsa, ilova o'zi yangilanadi — APK qayta yig'ilmaydi va qayta o'rnatilmaydi.
 * APK faqat qobiq (nom, ikonka, paket) o'zgarsa qayta yig'iladi.
 *
 *   node build.mjs generate   — android/build/<ilova>/ Gradle loyihalari (Bubblewrap)
 *   node build.mjs build      — generate + Gradle + imzolash → android/dist/barff-<ilova>.apk
 *
 * build uchun muhit: ANDROID_HOME (Android SDK), JDK 17, ANDROID_KEYSTORE (keystore.p12 yo'li),
 * ANDROID_KEYSTORE_PASSWORD. Imzo kaliti repoga tushmaydi (faqat shifrlangan nusxa, docs/PROGRESS B59).
 */
import { ConsoleLog, TwaGenerator, TwaManifest } from '@bubblewrap/core';
import { execFileSync } from 'node:child_process';
import {
  createReadStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const CONFIG = JSON.parse(readFileSync(join(HERE, 'apps.json'), 'utf8'));
const MODE = process.argv[2] ?? 'generate';
const VERSION_CODE = Number(process.env.ANDROID_VERSION_CODE ?? 1);
const KEYSTORE = process.env.ANDROID_KEYSTORE ?? join(HERE, 'keystore.p12');
const KEY_ALIAS = 'barff';

if (!['generate', 'build'].includes(MODE)) throw new Error(`Noma'lum rejim: ${MODE}`);
if (!Number.isInteger(VERSION_CODE) || VERSION_CODE < 1) throw new Error('ANDROID_VERSION_CODE');

/** Ikonkalar repodan beriladi (ishlab turgan serverga bog'liq emas): /<ilova>/icons/... */
function serveIcons() {
  const server = createServer((req, res) => {
    const m = /^\/(diler|admin|ombor|kuryer|smy)\/icons\/([\w-]+\.png)$/.exec(req.url ?? '');
    const file = m ? join(ROOT, 'apps', m[1], 'public', 'icons', m[2]) : '';
    if (!file || !existsSync(file)) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'Content-Type': 'image/png' });
    createReadStream(file).pipe(res);
  });
  return new Promise((ok) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      ok({ base: `http://127.0.0.1:${String(port)}`, close: () => server.close() });
    });
  });
}

function manifestFor(app, iconBase) {
  const maskable = join(ROOT, 'apps', app.id, 'public', 'icons', 'maskable-512.png');
  return new TwaManifest({
    packageId: app.packageId,
    host: CONFIG.host,
    name: app.name,
    launcherName: app.name,
    display: 'standalone',
    themeColor: CONFIG.themeColor,
    themeColorDark: CONFIG.themeColorDark,
    navigationColor: CONFIG.themeColor,
    navigationColorDark: CONFIG.themeColorDark,
    navigationDividerColor: CONFIG.themeColor,
    navigationDividerColorDark: CONFIG.themeColorDark,
    backgroundColor: CONFIG.backgroundColor,
    // Bildirishnomalar (veb push) ilova nomidan chiqadi.
    enableNotifications: true,
    startUrl: `/${app.id}/?source=twa`,
    iconUrl: `${iconBase}/${app.id}/icons/icon-512.png`,
    ...(existsSync(maskable)
      ? { maskableIconUrl: `${iconBase}/${app.id}/icons/maskable-512.png` }
      : {}),
    splashScreenFadeOutDuration: 300,
    signingKey: { path: KEYSTORE, alias: KEY_ALIAS },
    appVersionCode: VERSION_CODE,
    appVersion: `1.0.${String(VERSION_CODE)}`,
    shortcuts: [],
    // Chrome yo'q telefonda — boshqa brauzerning Custom Tab'i.
    fallbackType: 'customtabs',
    orientation: app.orientation,
    enableSiteSettingsShortcut: false,
    features: app.location ? { locationDelegation: { enabled: true } } : {},
  });
}

function sh(cmd, args, cwd) {
  execFileSync(cmd, args, { cwd, stdio: 'inherit' });
}

function buildTools() {
  const sdk = process.env.ANDROID_HOME ?? process.env.ANDROID_SDK_ROOT;
  if (!sdk) throw new Error('ANDROID_HOME berilmagan');
  const dir = join(sdk, 'build-tools');
  const latest = readdirSync(dir)
    .filter((v) => /^\d+\.\d+\.\d+$/.test(v))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .at(-1);
  if (!latest) throw new Error(`build-tools topilmadi: ${dir}`);
  return join(dir, latest);
}

const icons = await serveIcons();
const log = new ConsoleLog('barff-android');
const out = join(HERE, 'build');
const dist = join(HERE, 'dist');
/**
 * Shablonda `minifyEnabled true` bor, lekin keep-qoidalar yo'q: R8 android-browser-helper ichidagi
 * komponent nomini o'zgartirib yuboradi va ilova ochilishi bilan yiqiladi
 * ("Component class r0.u does not exist"). Shuning uchun siqish o'chiriladi (APK biroz kattaroq).
 */
function disableMinify(dir) {
  const file = join(dir, 'app', 'build.gradle');
  const src = readFileSync(file, 'utf8');
  if (!src.includes('minifyEnabled true')) throw new Error(`minifyEnabled topilmadi: ${file}`);
  writeFileSync(file, src.replace('minifyEnabled true', 'minifyEnabled false'));
}

rmSync(out, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
try {
  for (const app of CONFIG.apps) {
    const dir = join(out, app.id);
    mkdirSync(dir, { recursive: true });
    const manifest = manifestFor(app, icons.base);
    const err = manifest.validate();
    if (err) throw new Error(`${app.id}: ${err}`);
    await new TwaGenerator().createTwaProject(dir, manifest, log);
    disableMinify(dir);
    console.log(`✓ ${app.id}: loyiha tayyor (${app.packageId})`);

    if (MODE !== 'build') continue;
    if (!existsSync(KEYSTORE)) throw new Error(`Imzo kaliti yo'q: ${KEYSTORE}`);
    if (!process.env.ANDROID_KEYSTORE_PASSWORD) throw new Error('ANDROID_KEYSTORE_PASSWORD yo‘q');
    sh('chmod', ['+x', 'gradlew'], dir);
    sh('./gradlew', ['assembleRelease', '--no-daemon', '--stacktrace'], dir);
    const unsigned = join(
      dir,
      'app',
      'build',
      'outputs',
      'apk',
      'release',
      'app-release-unsigned.apk',
    );
    const aligned = join(dir, 'aligned.apk');
    const signed = join(dist, `barff-${app.id}.apk`);
    const tools = buildTools();
    sh(join(tools, 'zipalign'), ['-f', '-p', '4', unsigned, aligned], dir);
    sh(
      join(tools, 'apksigner'),
      [
        'sign',
        '--ks',
        KEYSTORE,
        '--ks-key-alias',
        KEY_ALIAS,
        '--ks-pass',
        'env:ANDROID_KEYSTORE_PASSWORD',
        '--key-pass',
        'env:ANDROID_KEYSTORE_PASSWORD',
        '--out',
        signed,
        aligned,
      ],
      dir,
    );
    sh(join(tools, 'apksigner'), ['verify', '--print-certs', signed], dir);
    console.log(`✓ ${app.id}: ${signed}`);
  }
} finally {
  icons.close();
}

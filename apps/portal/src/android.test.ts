/**
 * B59: Android ilovalari (TWA) — android/apps.json va sayt tomoni (assetlinks, APK).
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf8');

interface AndroidApp {
  id: string;
  packageId: string;
  name: string;
  orientation: string;
  location: boolean;
}
const config = JSON.parse(read('android/apps.json')) as { host: string; apps: AndroidApp[] };
const htaccess = read('apps/portal/public/.htaccess');

describe('B59: Android ilovalari', () => {
  it('5 ilova, paketlar noyob, ikonkalar bor', () => {
    expect(config.host).toBe('diler.barff.uz');
    expect(config.apps.map((a) => a.id)).toEqual(['diler', 'admin', 'ombor', 'kuryer', 'smy']);
    const pkgs = config.apps.map((a) => a.packageId);
    expect(new Set(pkgs).size).toBe(pkgs.length);
    for (const a of config.apps) {
      expect(a.packageId).toMatch(/^uz\.barff\.[a-z]+$/);
      expect(existsSync(resolve(ROOT, 'apps', a.id, 'public', 'icons', 'icon-512.png'))).toBe(true);
    }
    // Kuryer va Agent — tik holat va GPS.
    const kuryer = config.apps.find((a) => a.id === 'kuryer');
    expect(kuryer).toMatchObject({ orientation: 'portrait', location: true });
  });

  it('assetlinks.json — ro‘yxat; kalit yaratilgach har ilova barmoq izi bilan', () => {
    const links = JSON.parse(read('apps/portal/public/assetlinks.json')) as {
      target: { package_name: string; sha256_cert_fingerprints: string[] };
    }[];
    expect(Array.isArray(links)).toBe(true);
    if (links.length > 0) {
      expect(links.map((l) => l.target.package_name).sort()).toEqual(
        config.apps.map((a) => a.packageId).sort(),
      );
      for (const l of links) {
        expect(l.target.sha256_cert_fingerprints[0]).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
      }
    }
  });

  it('.htaccess: /.well-known/assetlinks.json va APK', () => {
    expect(htaccess).toContain(
      'RewriteRule ^\\.well-known/assetlinks\\.json$ /assetlinks.json [L]',
    );
    expect(htaccess).toContain('AddType application/vnd.android.package-archive .apk');
    // Bot to'sig'i assetlinks.json ni to'smaydi (Google tekshiruvchisi).
    const skips = htaccess.match(/RewriteCond %\{REQUEST_URI\} !\S+/g) ?? [];
    expect(skips.length).toBeGreaterThan(0);
    for (const s of skips.filter((x) => x.includes('robots'))) expect(s).toContain('assetlinks');
  });

  it('imzo kaliti repoga ochiq holda tushmaydi', () => {
    const ignore = read('.gitignore');
    expect(ignore).toContain('android/keystore.p12');
    expect(existsSync(resolve(ROOT, 'android', 'keystore.p12'))).toBe(false);
  });
});

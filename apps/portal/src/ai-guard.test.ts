/**
 * B58 (SMY AI GUARD): robots.txt, ai.txt, ai-policy.json va .htaccess dagi bot qoidalari.
 * Apache'siz tekshiruv: .htaccess dagi RewriteCond ifodalari olinib, JS RegExp bilan sinaladi.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const PUB = resolve(import.meta.dirname, '..', 'public');
const read = (f: string) => readFileSync(resolve(PUB, f), 'utf8');
const htaccess = read('.htaccess');

/** `.htaccess` dagi har bir bot bloki: URI istisnosi + User-Agent ifodasi. */
function botRules() {
  const lines = htaccess.split('\n').map((l) => l.trim());
  const rules: { skip: RegExp; ua: RegExp }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const ua = /^RewriteCond %\{HTTP_USER_AGENT\} (\S+) \[NC\]$/.exec(lines[i] ?? '');
    if (!ua?.[1]) continue;
    const uri = /^RewriteCond %\{REQUEST_URI\} !(\S+)$/.exec(lines[i - 1] ?? '');
    if (!uri?.[1]) throw new Error('bot blokida URI istisnosi yo‘q');
    expect(lines[i + 1]).toBe('RewriteRule ^ - [F,L]');
    rules.push({ skip: new RegExp(uri[1]), ua: new RegExp(ua[1], 'i') });
  }
  return rules;
}

function blocked(ua: string, path = '/diler/') {
  return botRules().some((r) => !r.skip.test(path) && r.ua.test(ua));
}

const CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

describe('B58: AI va bot himoyasi', () => {
  it('robots.txt — hamma uchun yopiq, siyosatga havola', () => {
    const robots = read('robots.txt');
    expect(robots).toMatch(/^User-agent: \*\nDisallow: \/$/m);
    expect(robots).toContain('/ai.txt');
  });

  it('ai.txt va ai-policy.json — faqat nom, vazifa, dasturchi', () => {
    const ai = read('ai.txt');
    expect(ai).toContain('Application: BARFF Diler');
    expect(ai).toContain('Developer: SMY TECHNOLOGY');
    const policy = JSON.parse(read('ai-policy.json')) as Record<string, unknown>;
    expect(policy).toMatchObject({
      application: 'BARFF Diler',
      developer: 'SMY TECHNOLOGY',
      crawling: 'disallowed',
      aiTraining: 'disallowed',
    });
    expect(policy.allowedInformation).toEqual(['application name', 'general purpose', 'developer']);
    // /.well-known/ai-policy.json → ildizdagi fayl (server .well-known papkasiga tegilmaydi).
    expect(htaccess).toContain('RewriteRule ^\\.well-known/ai-policy\\.json$ /ai-policy.json [L]');
  });

  it('AI kraulerlar to‘siladi', () => {
    for (const ua of [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)',
      'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)',
      'Claude-User/1.0',
      'CCBot/2.0 (https://commoncrawl.org/faq/)',
      'Mozilla/5.0 (compatible; Bytespider; spider-feedback@bytedance.com)',
      'meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)',
      'Mozilla/5.0 (compatible; PerplexityBot/1.0)',
      'Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)',
    ]) {
      expect(blocked(ua), ua).toBe(true);
    }
  });

  it('odamlar, Telegram va havola ko‘rinishlari to‘silmaydi', () => {
    for (const ua of [
      CHROME,
      'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
      'TelegramBot (like TwitterBot)',
      'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      'WhatsApp/2.23.20.0',
      'curl/8.5.0',
    ]) {
      expect(blocked(ua), ua).toBe(false);
    }
  });

  it('siyosat fayllari va API botlarga ham ochiq', () => {
    const gpt = 'GPTBot/1.2';
    expect(blocked(gpt, '/robots.txt')).toBe(false);
    expect(blocked(gpt, '/ai.txt')).toBe(false);
    expect(blocked(gpt, '/.well-known/ai-policy.json')).toBe(false);
    expect(blocked(gpt, '/api/v1/health')).toBe(false);
    expect(blocked(gpt, '/c/ABCDEFGHJK')).toBe(true);
  });

  it('sarlavha va maxfiy fayllar', () => {
    expect(htaccess).toMatch(/Header always set X-Robots-Tag "noindex, nofollow/);
    expect(htaccess).toContain('Options -Indexes');
    const fm = /<FilesMatch "(\(\^\\\..+\))">\s*\n\s*Require all denied/.exec(htaccess);
    if (!fm?.[1]) throw new Error('maxfiy fayllar qoidasi yo‘q');
    const deny = new RegExp(fm[1]);
    for (const f of [
      '.env',
      '.git',
      'db.sql',
      'backup.zip',
      'site.tar.gz',
      'app.js.map',
      'x.bak',
      'php.ini',
      'a~',
    ]) {
      expect(deny.test(f), f).toBe(true);
    }
    for (const f of [
      'index.html',
      'index-abc.js',
      'robots.txt',
      'ai.txt',
      'ai-policy.json',
      '.well-known',
      'icon.png',
    ]) {
      expect(deny.test(f), f).toBe(false);
    }
  });
});

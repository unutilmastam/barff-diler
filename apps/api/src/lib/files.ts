/**
 * Mahsulot rasmlari: saqlash, tekshirish, berish (docs/04 "Fayllar").
 * Kalit: `products/<nom>` (bazada `products.image_url`), URL: `/api/v1/files/products/<nom>`.
 *   - yuklangan: UPLOAD_DIR/products/<ULID>.<ext>
 *   - MOCK seed: `products/mock-<ta'm>.webp` → bundle'dagi `mock-products/<ta'm>.webp`
 *     yoki repo'dagi `assets/products/<ta'm>/<ta'm>-350-front-480.webp` (dev/test).
 */
import { API_PREFIX } from '@barff/shared';
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ulid } from './ulid';

export type ImageExt = 'webp' | 'png' | 'jpg';

const CONTENT_TYPES: Record<ImageExt, string> = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
};

/** Fayl mazmunidan turini aniqlaydi (Content-Type sarlavhasiga ishonilmaydi). */
export function sniffImage(buf: Buffer): ImageExt | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (
    buf.length >= 8 &&
    buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'png';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('latin1') === 'RIFF' &&
    buf.subarray(8, 12).toString('latin1') === 'WEBP'
  ) {
    return 'webp';
  }
  return null;
}

/** URL'dagi fayl nomi — yo'l belgilarisiz (path traversal yo'q). */
const FILE_NAME_RE = /^[A-Za-z0-9_-]{1,64}\.(webp|png|jpg)$/;
const MOCK_NAME_RE = /^mock-([a-z]{2,20})\.webp$/;

export function imageUrl(key: string): string {
  return `${API_PREFIX}/files/${key}`;
}

export function contentTypeOf(name: string): string {
  const ext = name.slice(name.lastIndexOf('.') + 1) as ImageExt;
  return CONTENT_TYPES[ext];
}

export interface ProductFile {
  data: Buffer;
  contentType: string;
  /** Yuklangan fayl nomi o'zgarmas (ULID) — uzoq kesh; MOCK — 1 kun. */
  immutable: boolean;
}

export class ProductImageStore {
  constructor(
    private readonly uploadDir: string,
    private readonly mockDirs: readonly string[],
  ) {}

  /** Standart joylar: bundle yonidagi `mock-products/` va repo `assets/products/`. */
  static defaultMockDirs(): string[] {
    const here = dirname(fileURLToPath(import.meta.url));
    // bundle: dist/server.js → dist/mock-products; manba: apps/api/src/lib → repo/assets/products
    return [join(here, 'mock-products'), resolve(here, '../../../../assets/products')];
  }

  async save(buf: Buffer): Promise<{ key: string } | null> {
    const ext = sniffImage(buf);
    if (!ext) return null;
    const dir = join(this.uploadDir, 'products');
    await mkdir(dir, { recursive: true });
    const name = `${ulid()}.${ext}`;
    await writeFile(join(dir, name), buf, { flag: 'wx' });
    return { key: `products/${name}` };
  }

  private mockPath(flavor: string): string | null {
    for (const dir of this.mockDirs) {
      const bundled = join(dir, `${flavor}.webp`);
      if (existsSync(bundled)) return bundled;
      const repo = join(dir, flavor, `${flavor}-350-front-480.webp`);
      if (existsSync(repo)) return repo;
    }
    return null;
  }

  async read(name: string): Promise<ProductFile | null> {
    if (!FILE_NAME_RE.test(name)) return null;
    const mock = MOCK_NAME_RE.exec(name);
    const path = mock?.[1] ? this.mockPath(mock[1]) : join(this.uploadDir, 'products', name);
    if (!path) return null;
    try {
      return {
        data: await readFile(path),
        contentType: contentTypeOf(name),
        immutable: !mock,
      };
    } catch {
      return null;
    }
  }
}

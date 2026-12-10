/**
 * Mahsulot rasmlari: saqlash, tekshirish, berish (docs/04 "Fayllar").
 * Kalit: `products/<nom>` (bazada `products.image_url`), URL: `/api/v1/files/products/<nom>`.
 *   - yuklangan: UPLOAD_DIR/products/<ULID>.<ext>
 *   - MOCK seed: `products/mock-<ta'm>.webp` → bundle'dagi `mock-products/<ta'm>.webp`
 *     yoki repo'dagi `assets/products/<ta'm>/<ta'm>-350-front-480.webp` (dev/test).
 *   - B08 variantlar (srcset): `<nom>-200|400|800.webp`; yo'q bo'lsa asosiy fayl beriladi.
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
const MOCK_NAME_RE = /^mock-([a-z]{2,20})(?:-(200|400|800))?\.webp$/;
/** Yuklangan rasm varianti: `<ULID>-400.webp` (B08). */
const VARIANT_RE = /^([0-9A-HJKMNP-TV-Z]{26})-(200|400|800)\.webp$/;
/** Asosiy yuklangan fayl kaliti: `products/<ULID>.<ext>`. */
const UPLOADED_KEY_RE = /^products\/([0-9A-HJKMNP-TV-Z]{26})\.(webp|png|jpg)$/;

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

  /**
   * Mavjud rasmning o'lcham varianti (`<ULID>-<w>.webp`). Faqat WebP; asosiy fayl bo'lmasa — null.
   * Qayta yuklash ustidan yozadi (variant o'zgarmas URL emas — 1 kunlik kesh).
   */
  async saveVariant(forKey: string, width: number, buf: Buffer): Promise<{ key: string } | null> {
    const m = UPLOADED_KEY_RE.exec(forKey);
    if (!m?.[1] || sniffImage(buf) !== 'webp') return null;
    const dir = join(this.uploadDir, 'products');
    if (!existsSync(join(dir, `${m[1]}.${m[2] ?? 'webp'}`))) return null;
    const name = `${m[1]}-${String(width)}.webp`;
    await writeFile(join(dir, name), buf);
    return { key: `products/${name}` };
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

  private mockPath(flavor: string, width?: string): string | null {
    if (width) {
      for (const dir of this.mockDirs) {
        const bundled = join(dir, `${flavor}-${width}.webp`);
        if (existsSync(bundled)) return bundled;
        const repo = join(dir, flavor, `${flavor}-350-front-${width}.webp`);
        if (existsSync(repo)) return repo;
      }
      // Variant yo'q — asosiy rasm.
    }
    for (const dir of this.mockDirs) {
      const bundled = join(dir, `${flavor}.webp`);
      if (existsSync(bundled)) return bundled;
      const repo = join(dir, flavor, `${flavor}-350-front-480.webp`);
      if (existsSync(repo)) return repo;
    }
    return null;
  }

  /** Yuklangan rasm yo'li; variant yo'q bo'lsa — asosiy fayl (`<ULID>.webp`). */
  private uploadedPath(name: string): { path: string; variant: boolean } {
    const dir = join(this.uploadDir, 'products');
    const v = VARIANT_RE.exec(name);
    if (v?.[1]) {
      const own = join(dir, name);
      if (existsSync(own)) return { path: own, variant: true };
      return { path: join(dir, `${v[1]}.webp`), variant: true };
    }
    return { path: join(dir, name), variant: false };
  }

  async read(name: string): Promise<ProductFile | null> {
    if (!FILE_NAME_RE.test(name)) return null;
    const mock = MOCK_NAME_RE.exec(name);
    let path: string | null;
    let immutable: boolean;
    if (mock?.[1]) {
      path = this.mockPath(mock[1], mock[2]);
      immutable = false;
    } else {
      const up = this.uploadedPath(name);
      path = up.path;
      // Variant keyinroq yuklanishi/almashtirilishi mumkin — uzoq keshlanmaydi.
      immutable = !up.variant;
    }
    if (!path) return null;
    try {
      return {
        data: await readFile(path),
        contentType: contentTypeOf(name),
        immutable,
      };
    } catch {
      return null;
    }
  }
}

/* ------------------------------------------------------------------ magazin rasmlari (B09) */

const PHOTO_NAME_RE = /^[0-9A-HJKMNP-TV-Z]{26}\.(webp|jpg|png)$/;
export const SHOP_PHOTO_MAX_BYTES = 2 * 1024 * 1024;
/** Brauzer yuboradigan rasm turlari (iPhone Safari WebP yozolmaydi — JPEG/PNG keladi). */
export const PHOTO_CONTENT_TYPES = ['image/webp', 'image/jpeg', 'image/png'] as const;

/**
 * Rasm ombori (brauzer siqadi): `UPLOAD_DIR/<folder>/<ULID>.<webp|jpg|png>`, kalit
 * `<folder>/<ULID>.<ext>`, URL `/api/v1/files/<folder>/<nom>`. Turi mazmundan aniqlanadi.
 * Nom taxmin qilib bo'lmaydi (ULID) — `<img>` sarlavhasiz.
 */
export class WebpPhotoStore {
  constructor(
    private readonly uploadDir: string,
    readonly folder: string,
  ) {}

  async save(buf: Buffer): Promise<{ key: string } | null> {
    const ext = sniffImage(buf);
    if (!ext) return null;
    const dir = join(this.uploadDir, this.folder);
    await mkdir(dir, { recursive: true });
    const name = `${ulid()}.${ext}`;
    await writeFile(join(dir, name), buf, { flag: 'wx' });
    return { key: `${this.folder}/${name}` };
  }

  async read(name: string): Promise<{ data: Buffer; contentType: string } | null> {
    const m = PHOTO_NAME_RE.exec(name);
    if (!m) return null;
    try {
      const data = await readFile(join(this.uploadDir, this.folder, name));
      return { data, contentType: CONTENT_TYPES[m[1] as ImageExt] };
    } catch {
      return null;
    }
  }

  exists(key: string): boolean {
    const prefix = `${this.folder}/`;
    if (!key.startsWith(prefix)) return false;
    const name = key.slice(prefix.length);
    return PHOTO_NAME_RE.test(name) && existsSync(join(this.uploadDir, this.folder, name));
  }
}

/** Magazin fasadi rasmi (docs/13 §5.1 B.6): `UPLOAD_DIR/shops/<ULID>.webp`. */
export class ShopPhotoStore extends WebpPhotoStore {
  constructor(uploadDir: string) {
    super(uploadDir, 'shops');
  }
}

/** Tayyor yuk rasmi (B12, docs/02 §4.3): `UPLOAD_DIR/packed/<ULID>.webp`. */
export class PackedPhotoStore extends WebpPhotoStore {
  constructor(uploadDir: string) {
    super(uploadDir, 'packed');
  }
}

/** Yetkazish dalili (B14): yuk joyida rasm — `UPLOAD_DIR/proofs/<ULID>.<ext>`. */
export class ProofPhotoStore extends WebpPhotoStore {
  constructor(uploadDir: string) {
    super(uploadDir, 'proofs');
  }
}

/** Qabul qiluvchi imzosi (B14, PNG) — `UPLOAD_DIR/signatures/<ULID>.png`. */
export class SignatureStore extends WebpPhotoStore {
  constructor(uploadDir: string) {
    super(uploadDir, 'signatures');
  }
}

/** Xodim rasmi (admin yuklaydi): `UPLOAD_DIR/avatars/<ULID>.<ext>`. */
export class AvatarStore extends WebpPhotoStore {
  constructor(uploadDir: string) {
    super(uploadDir, 'avatars');
  }
}

/** Xarajat cheki (B17): `UPLOAD_DIR/expenses/<ULID>.<ext>`. */
export class ExpenseReceiptStore extends WebpPhotoStore {
  constructor(uploadDir: string) {
    super(uploadDir, 'expenses');
  }
}

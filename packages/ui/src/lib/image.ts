export interface CompressOptions {
  /** Eng uzun tomon, px. */
  maxSize?: number;
  /** JPEG sifati 0..1. */
  quality?: number;
  /** Natija shu hajmdan oshsa sifat pasaytiriladi (docs/07: ≤ 3 MB). */
  maxBytes?: number;
  /**
   * Natija formati. `image/webp` — shaffoflik saqlanadi (mahsulot rasmlari);
   * brauzer WebP yozolmasa PNG qaytaradi, u ham katta bo'lsa — JPEG.
   */
  type?: 'image/jpeg' | 'image/webp';
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number, type: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Rasmni siqib bo‘lmadi'));
      },
      type,
      quality,
    );
  });
}

/** Rasmni brauzerda kichraytiradi (standart — JPEG). */
export async function compressImage(file: Blob, options: CompressOptions = {}): Promise<Blob> {
  const {
    maxSize = 1600,
    quality = 0.8,
    maxBytes = 3 * 1024 * 1024,
    type = 'image/jpeg',
  } = options;
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas mavjud emas');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let q = quality;
  let blob = await canvasToBlob(canvas, q, type);
  // Sifat faqat JPEG/WebP ga ta'sir qiladi; PNG (WebP qo'llanmasa) — o'zgarmaydi.
  while (blob.size > maxBytes && q > 0.4 && blob.type !== 'image/png') {
    q -= 0.1;
    blob = await canvasToBlob(canvas, q, type);
  }
  if (blob.size > maxBytes && blob.type !== 'image/jpeg') {
    blob = await canvasToBlob(canvas, 0.7, 'image/jpeg');
  }
  return blob;
}

export interface CompressOptions {
  /** Eng uzun tomon, px. */
  maxSize?: number;
  /** JPEG sifati 0..1. */
  quality?: number;
  /** Natija shu hajmdan oshsa sifat pasaytiriladi (docs/07: ≤ 3 MB). */
  maxBytes?: number;
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Rasmni siqib bo‘lmadi'));
      },
      'image/jpeg',
      quality,
    );
  });
}

/** Kamera rasmini brauzerda kichraytirib JPEG ga aylantiradi. */
export async function compressImage(file: Blob, options: CompressOptions = {}): Promise<Blob> {
  const { maxSize = 1600, quality = 0.8, maxBytes = 3 * 1024 * 1024 } = options;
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
  let blob = await canvasToBlob(canvas, q);
  while (blob.size > maxBytes && q > 0.4) {
    q -= 0.1;
    blob = await canvasToBlob(canvas, q);
  }
  return blob;
}

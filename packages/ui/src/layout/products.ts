import apelsin from '../../../../assets/products/apelsin/apelsin-350-front-480.webp';
import granat from '../../../../assets/products/granat/granat-350-front-480.webp';
import multifrukt from '../../../../assets/products/multifrukt/multifrukt-350-front-480.webp';
import olcha from '../../../../assets/products/olcha/olcha-350-front-480.webp';
import olma from '../../../../assets/products/olma/olma-350-front-480.webp';
import shaftoli from '../../../../assets/products/shaftoli/shaftoli-350-front-480.webp';
import type { JuiceTone } from '../components/Chip';

/**
 * Mahsulot rasmlari (3D maket, MOCK) — 480px WebP (scripts/build-product-thumbs.mjs).
 * `qulupnay-ananas` BARFF tasdiqlamaguncha ishlatilmaydi.
 */
export const PRODUCT_IMAGES: readonly { flavor: JuiceTone; src: string }[] = [
  { flavor: 'granat', src: granat },
  { flavor: 'apelsin', src: apelsin },
  { flavor: 'olcha', src: olcha },
  { flavor: 'shaftoli', src: shaftoli },
  { flavor: 'olma', src: olma },
  { flavor: 'multifrukt', src: multifrukt },
];

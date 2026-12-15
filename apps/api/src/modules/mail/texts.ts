import { RESET_TOKEN_TTL_MIN } from '@barff/shared';

/**
 * B61: xat matnlari (o'zbek / rus). HTML — oddiy, rangsiz (pochta dasturlari CSS'ni turlicha
 * ko'rsatadi); havola matnda ham bor.
 */
const esc = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${String(c.charCodeAt(0))};`);

export function resetMail(p: { name: string; link: string; locale: string }) {
  const ru = p.locale === 'ru';
  const min = String(RESET_TOKEN_TTL_MIN);
  const subject = ru ? 'BARFF — восстановление пароля' : 'BARFF — parolni tiklash';
  const lines = ru
    ? [
        `Здравствуйте, ${p.name}!`,
        'Вы запросили восстановление пароля BARFF. Чтобы задать новый пароль, откройте ссылку:',
        p.link,
        `Ссылка действует ${min} минут и только один раз.`,
        'Если это были не вы — просто проигнорируйте письмо, пароль не изменится.',
      ]
    : [
        `Assalomu alaykum, ${p.name}!`,
        'BARFF parolingizni tiklash so‘raldi. Yangi parol qo‘yish uchun havolani oching:',
        p.link,
        `Havola ${min} daqiqa va faqat bir marta amal qiladi.`,
        'Agar buni siz so‘ramagan bo‘lsangiz — xatga e’tibor bermang, parol o‘zgarmaydi.',
      ];
  const button = ru ? 'Задать новый пароль' : 'Yangi parol qo‘yish';
  const html =
    `<p>${esc(lines[0] ?? '')}</p><p>${esc(lines[1] ?? '')}</p>` +
    `<p><a href="${esc(p.link)}"><strong>${esc(button)}</strong></a></p>` +
    `<p>${esc(lines[3] ?? '')}</p><p>${esc(lines[4] ?? '')}</p>`;
  return { subject, text: lines.join('\n\n'), html };
}

export function testMail() {
  const text =
    'Bu BARFF tizimidan sinov xati. Pochta to‘g‘ri sozlangan — parolni tiklash xatlari shu manzildan yuboriladi.';
  return { subject: 'BARFF — sinov xati', text, html: `<p>${esc(text)}</p>` };
}

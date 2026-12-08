import type { Env } from '../config';

/** ITcoDe (VENDOR) ga xabar — o'z boti orqali (docs/12 §VENDOR). Zavod botiga bog'liq emas. */
export interface VendorNotifier {
  /** `true` — yuborildi; `false` — sozlanmagan yoki xato (xato API'ni to'xtatmaydi). */
  send(text: string): Promise<boolean>;
}

type Log = (msg: string, meta?: Record<string, unknown>) => void;

export function telegramVendorNotifier(env: Env, log: Log): VendorNotifier {
  const token = env.VENDOR_BOT_TOKEN;
  const chatId = env.VENDOR_TELEGRAM_CHAT_ID;
  return {
    async send(text) {
      if (!token || !chatId) {
        log('VENDOR Telegram sozlanmagan — xabar faqat logda', { text });
        return false;
      }
      try {
        const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
          signal: AbortSignal.timeout(5000),
        });
        if (!res.ok) log('VENDOR Telegram xatosi', { status: res.status });
        return res.ok;
      } catch (e) {
        log('VENDOR Telegram yuborilmadi', { error: (e as Error).message });
        return false;
      }
    },
  };
}

/** Testlar va sozlanmagan muhit uchun: xabarlarni yig'ib boradi. */
export function memoryVendorNotifier(): VendorNotifier & { sent: string[] } {
  const sent: string[] = [];
  return {
    sent,
    send(text) {
      sent.push(text);
      return Promise.resolve(true);
    },
  };
}

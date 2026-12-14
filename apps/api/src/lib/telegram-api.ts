/**
 * Telegram Bot API — yupqa `fetch` mijozi (sof JS, docs/12 §4). grammY o'rniga: webhook
 * yangilanishlarini o'zimiz o'qiymiz, bu esa bitta `dist/server.js` va testlarni soddalashtiradi
 * (SAVOLLAR #100).
 */

export class TelegramError extends Error {
  constructor(
    readonly code: number,
    message: string,
    /** 429 da — necha soniya kutish. */
    readonly retryAfter: number | null = null,
  ) {
    super(message);
    this.name = 'TelegramError';
  }
}

export type TelegramCall = <T = unknown>(
  token: string,
  method: string,
  params?: Record<string, unknown>,
) => Promise<T>;

interface ApiResponse {
  ok: boolean;
  result?: unknown;
  error_code?: number;
  description?: string;
  parameters?: { retry_after?: number };
}

export function httpTelegram(baseUrl = 'https://api.telegram.org'): TelegramCall {
  return async <T>(token: string, method: string, params: Record<string, unknown> = {}) => {
    let res: Response;
    try {
      res = await fetch(`${baseUrl}/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (e) {
      throw new TelegramError(0, `tarmoq: ${(e as Error).message}`);
    }
    let data: ApiResponse;
    try {
      data = (await res.json()) as ApiResponse;
    } catch {
      throw new TelegramError(res.status, `HTTP ${String(res.status)}`);
    }
    if (!data.ok) {
      throw new TelegramError(
        data.error_code ?? res.status,
        data.description ?? `HTTP ${String(res.status)}`,
        data.parameters?.retry_after ?? null,
      );
    }
    return data.result as T;
  };
}

/* ------------------------------------------------------------------ Bot API turlari (kerakli qismi) */

export interface TgUser {
  id: number;
  is_bot?: boolean;
  first_name: string;
  username?: string;
}

export interface TgChat {
  id: number;
  type: 'private' | 'group' | 'supergroup' | 'channel';
  title?: string;
  username?: string;
}

export interface TgMessage {
  message_id: number;
  chat: TgChat;
  from?: TgUser;
  text?: string;
  /** `request_contact` tugmasi bilan ulashilgan raqam (B27). */
  contact?: TgContact;
}

export interface TgContact {
  phone_number: string;
  first_name: string;
  /** O'zining raqami bo'lsa — yuboruvchining Telegram id'si. */
  user_id?: number;
}

export interface TgCallbackQuery {
  id: string;
  from: TgUser;
  message?: TgMessage;
  data?: string;
}

export interface TgChatMemberUpdated {
  chat: TgChat;
  new_chat_member: { status: string; user: TgUser };
}

export interface TgUpdate {
  update_id: number;
  message?: TgMessage;
  callback_query?: TgCallbackQuery;
  my_chat_member?: TgChatMemberUpdated;
}

export interface InlineButton {
  text: string;
  callback_data?: string;
  url?: string;
}
export interface InlineKeyboard {
  inline_keyboard: InlineButton[][];
}

/** HTML parse mode uchun xavfsiz matn. */
export function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

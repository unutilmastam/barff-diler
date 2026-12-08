/**
 * Tizim sozlamalari (`settings` jadvali, kalit → JSON) — v2 kalitlari, docs/00 §6.
 * Migratsiya (0002) shu qiymatlarni `INSERT IGNORE` bilan yozadi; seed ham shu yerdan oladi.
 */
export const V2_SETTING_DEFAULTS = {
  /** true — NEW dan CONFIRMED/PICKING faqat ADMIN/MANAGER (order-machine `requireAdminConfirmation`). */
  require_admin_confirmation: false,
  /** Qaror (SAVOLLAR #37): barcha dilerlar barcha magazinlarni ko'radi. */
  agent_can_see_all_shops: true,
  /** Buyurtma magazindan shuncha metrdan uzoqda rasmiylashtirilsa — "magazindan uzoqda" belgisi. */
  order_far_from_shop_m: 300,
  /** Cheklar ixtiyoriy — admin yoqadi (docs/14). */
  receipt_enabled_agent: false,
  receipt_enabled_courier: false,
  receipt_footer_text: 'Rahmat!',
} as const;

export type V2SettingKey = keyof typeof V2_SETTING_DEFAULTS;

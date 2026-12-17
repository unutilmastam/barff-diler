import { useAuth, type AuthSession } from '@barff/core';

/**
 * B75: agentning "Bonus" sozlamasi — akkauntga bog'liq (`user.prefs.bonusMode`).
 * Faqat admin ruxsat bergan bo'lsa (`bonusEnabled(config.bonus)`) ishlaydi.
 */
export function useBonusMode(): boolean {
  return useAuth().user?.prefs.bonusMode ?? false;
}

export async function setBonusMode(session: AuthSession, on: boolean): Promise<void> {
  await session.updatePrefs({ bonusMode: on });
}

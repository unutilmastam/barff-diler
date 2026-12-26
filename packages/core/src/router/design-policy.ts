import { parseDesignPolicy, type AppId } from '@barff/shared';
import { setDesignAccess } from '@barff/ui';

/** B113: SMY dizayn ruxsati (obuna holatidan) — alohida bo'lak, boshlang'ich JS'ga kirmaydi. */
export function applyDesignPolicy(raw: unknown, app: AppId): void {
  setDesignAccess(parseDesignPolicy(raw)[app]);
}

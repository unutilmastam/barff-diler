import {
  APP_ABOUT_SETTINGS_KEY,
  EMPTY_APP_ABOUT,
  appAboutSchema,
  type AppAbout,
  type UpdateAppAbout,
} from '@barff/shared';
import { eq } from 'drizzle-orm';
import type { DbExecutor } from '../../db/client';
import * as s from '../../db/schema';

/** B50: "Ilova haqida" — `settings` jadvalida (`app_about`). Yozish faqat VENDOR route'idan. */
export async function readAbout(db: DbExecutor): Promise<AppAbout> {
  const [row] = await db
    .select({ value: s.settings.value })
    .from(s.settings)
    .where(eq(s.settings.key, APP_ABOUT_SETTINGS_KEY));
  const parsed = appAboutSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : EMPTY_APP_ABOUT;
}

export async function saveAbout(
  db: DbExecutor,
  patch: UpdateAppAbout,
  by: { userId: number; ip: string },
): Promise<AppAbout> {
  const before = await readAbout(db);
  const value: AppAbout = { ...patch, updatedAt: new Date().toISOString() };
  await db
    .insert(s.settings)
    .values({ key: APP_ABOUT_SETTINGS_KEY, value })
    .onDuplicateKeyUpdate({ set: { value } });
  await db.insert(s.auditLogs).values({
    userId: by.userId,
    action: 'about.update',
    entity: 'settings',
    entityId: APP_ABOUT_SETTINGS_KEY,
    before,
    after: value,
    ip: by.ip.slice(0, 45),
  });
  return value;
}

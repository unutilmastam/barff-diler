import type { AuthSession } from '@barff/core';
import {
  appForRole,
  staffAccessCodeResponseSchema,
  staffDeviceListSchema,
  staffListSchema,
  type StaffAccessCodeRequest,
  staffUserSchema,
  type StaffCreate,
  type StaffPassword,
  type StaffRole,
  type StaffUpdate,
} from '@barff/shared';
import { compressImage } from '@barff/ui';
import { queryOptions } from '@tanstack/react-query';

/** Admin → Foydalanuvchilar (xodimlar). */
export const STAFF_KEY = ['admin', 'staff'] as const;

export const staffQuery = (session: AuthSession, role: StaffRole | '', q: string) =>
  queryOptions({
    queryKey: [...STAFF_KEY, role, q],
    queryFn: ({ signal }) => {
      const p = new URLSearchParams();
      if (role) p.set('role', role);
      if (q.trim()) p.set('q', q.trim());
      const qs = p.toString();
      return session.request(`/admin/users${qs ? `?${qs}` : ''}`, staffListSchema, { signal });
    },
    placeholderData: (prev) => prev,
  });

export const createStaff = (session: AuthSession, body: StaffCreate) =>
  session.request('/admin/users', staffUserSchema, { method: 'POST', body });

export const updateStaff = (session: AuthSession, id: string, body: StaffUpdate) =>
  session.request(`/admin/users/${encodeURIComponent(id)}`, staffUserSchema, {
    method: 'PATCH',
    body,
  });

export const setStaffPassword = (session: AuthSession, id: string, body: StaffPassword) =>
  session.request(`/admin/users/${encodeURIComponent(id)}/password`, staffUserSchema, {
    method: 'POST',
    body,
  });

export const deleteStaff = (session: AuthSession, id: string) =>
  session.request(`/admin/users/${encodeURIComponent(id)}`, null, { method: 'DELETE' });

/** Rasm: brauzerda markazdan kvadrat, 512 px WebP (server qayta ishlamaydi). */
export async function uploadStaffAvatar(session: AuthSession, id: string, file: Blob) {
  const img = await compressImage(file, {
    maxSize: 512,
    quality: 0.82,
    type: 'image/webp',
    square: true,
    maxBytes: 1024 * 1024,
  });
  return session.request(`/admin/users/${encodeURIComponent(id)}/avatar`, staffUserSchema, {
    method: 'POST',
    rawBody: img,
  });
}

export const removeStaffAvatar = (session: AuthSession, id: string) =>
  session.request(`/admin/users/${encodeURIComponent(id)}/avatar`, staffUserSchema, {
    method: 'DELETE',
  });

/** Xodim kiradigan ilova manzili (Agent → /diler/, Omborchi → /ombor/ ...). */
export function appLinkFor(role: StaffRole, origin = window.location.origin): string {
  const app = appForRole(role);
  return `${origin}${app.base}`;
}

/** Eslab qolish oson, lekin taxmin qilib bo'lmaydigan parol: 10 belgi (o'xshash harflarsiz). */
export function suggestPassword(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

/* ------------------------------------------------------------------ B25: maxfiy kod, qurilmalar */

export const DEVICES_KEY = ['admin', 'devices'] as const;

export const devicesQuery = (session: AuthSession, filter: 'blocked' | 'active', userId?: string) =>
  queryOptions({
    queryKey: [...DEVICES_KEY, filter, userId ?? ''],
    queryFn: ({ signal }) => {
      const p = new URLSearchParams({ filter });
      if (userId) p.set('userId', userId);
      return session.request(`/admin/devices?${p.toString()}`, staffDeviceListSchema, { signal });
    },
  });

export const setAccessCode = (session: AuthSession, id: string, body: StaffAccessCodeRequest) =>
  session.request(
    `/admin/users/${encodeURIComponent(id)}/access-code`,
    staffAccessCodeResponseSchema,
    { method: 'POST', body },
  );

export const unblockDevice = (session: AuthSession, id: string) =>
  session.request(`/admin/devices/${encodeURIComponent(id)}/unblock`, null, {
    method: 'POST',
    body: {},
  });

export const revokeDevice = (session: AuthSession, id: string) =>
  session.request(`/admin/devices/${encodeURIComponent(id)}/revoke`, null, {
    method: 'POST',
    body: {},
  });

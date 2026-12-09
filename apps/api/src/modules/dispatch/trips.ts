import { and, eq, sql } from 'drizzle-orm';
import type { DbExecutor } from '../../db/client';
import * as s from '../../db/schema';
import { ulid } from '../../lib/ulid';

/**
 * Reyslar (`delivery_trips`, B13): kuryerga berilgan buyurtma shu kuryerning shu kundagi
 * rejalashtirilgan (PLANNED) reysiga qo'shiladi; yo'q bo'lsa — yangisi ochiladi. Kuryer yo'lga
 * chiqqan (ACTIVE) reysga yangi buyurtma qo'shilmaydi — keyingi reys ochiladi.
 */
export async function ensurePlannedTrip(
  tx: DbExecutor,
  courierId: number,
  date: string,
): Promise<number> {
  // Kuryer qatorini qulflash: bir vaqtdagi ikki biriktirish ikkita reys ochmasin.
  await tx.select({ id: s.users.id }).from(s.users).where(eq(s.users.id, courierId)).for('update');
  const [trip] = await tx
    .select({ id: s.deliveryTrips.id })
    .from(s.deliveryTrips)
    .where(
      and(
        eq(s.deliveryTrips.courierId, courierId),
        eq(s.deliveryTrips.date, date),
        eq(s.deliveryTrips.status, 'PLANNED'),
      ),
    )
    .limit(1);
  if (trip) return trip.id;
  const [res] = await tx
    .insert(s.deliveryTrips)
    .values({ publicId: ulid(), courierId, date, status: 'PLANNED' });
  return res.insertId;
}

/** Buyurtmasi qolmagan rejalashtirilgan reysni o'chirish (kuryer almashtirilgan/qaytarilgan). */
export async function pruneEmptyTrip(tx: DbExecutor, tripId: number): Promise<void> {
  await tx
    .delete(s.deliveryTrips)
    .where(
      and(
        eq(s.deliveryTrips.id, tripId),
        eq(s.deliveryTrips.status, 'PLANNED'),
        sql`NOT EXISTS (SELECT 1 FROM ${s.orders} WHERE ${s.orders.tripId} = ${tripId})`,
      ),
    );
}

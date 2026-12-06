import { and, eq } from "drizzle-orm";
import { coupons, courses, enrollments, purchases, users } from "~/db/schema";
import {
  toActor,
  toPerson,
  type Notification,
} from "~/lib/notifications.server";
import { getSeatAvailability, type Db } from "~/lib/refunds.server";

// ─── Seats ───
// A Student claiming a Seat on a Team Licence, and the Notification that tells
// the Team Licence's buyer. See GLOSSARY.md for the language.
//
// Every function takes the database first, so tests can hand in an in-memory
// one. Uses positional parameters (project convention).

export const SEAT_ON_HOLD =
  "This seat can't be claimed right now. Ask the person who shared it with you.";
export const SEAT_REFUNDED =
  "This seat is no longer available. Ask the person who shared it with you.";

export type ClaimSeatResult =
  | {
      ok: true;
      enrollment: typeof enrollments.$inferSelect;
      notifications: Notification[];
    }
  | { ok: false; error: string };

/**
 * A Student claims the Seat with this code and gets an Enrollment on its
 * course. Refused when the Seat is unknown, already claimed, on hold or
 * refunded, when the Student is already enrolled, or when the Student is in a
 * different country from the Team Licence's buyer.
 *
 * A claim that works tells the Team Licence's buyer, unless they claimed the
 * Seat themselves. Send the returned Notifications after the claim commits.
 */
export function claimSeat(
  db: Db,
  code: string,
  studentId: number,
  country: string
): ClaimSeatResult {
  const seat = db.select().from(coupons).where(eq(coupons.code, code)).get();
  if (!seat) {
    return { ok: false, error: "Seat not found" };
  }

  if (seat.redeemedByUserId !== null) {
    return { ok: false, error: "This Seat has already been claimed" };
  }

  const availability = getSeatAvailability(db, seat);
  if (availability === "on_hold") {
    return { ok: false, error: SEAT_ON_HOLD };
  }
  if (availability === "refunded") {
    return { ok: false, error: SEAT_REFUNDED };
  }

  const existingEnrollment = db
    .select()
    .from(enrollments)
    .where(
      and(
        eq(enrollments.userId, studentId),
        eq(enrollments.courseId, seat.courseId)
      )
    )
    .get();
  if (existingEnrollment) {
    return { ok: false, error: "You are already enrolled in this course" };
  }

  const purchase = db
    .select()
    .from(purchases)
    .where(eq(purchases.id, seat.purchaseId))
    .get();
  if (purchase?.country && purchase.country !== country) {
    return {
      ok: false,
      error:
        "This Seat can only be claimed from the same country as the purchaser",
    };
  }

  db.update(coupons)
    .set({
      redeemedByUserId: studentId,
      redeemedAt: new Date().toISOString(),
    })
    .where(eq(coupons.id, seat.id))
    .run();

  const enrollment = db
    .insert(enrollments)
    .values({ userId: studentId, courseId: seat.courseId })
    .returning()
    .get();

  return {
    ok: true,
    enrollment,
    notifications: seatClaimedNotifications(
      db,
      purchase?.userId,
      seat.purchaseId,
      studentId,
      seat.courseId
    ),
  };
}

function seatClaimedNotifications(
  db: Db,
  buyerId: number | undefined,
  teamLicencePurchaseId: number,
  studentId: number,
  courseId: number
): Notification[] {
  if (buyerId === undefined || buyerId === studentId) return [];

  const buyer = db.select().from(users).where(eq(users.id, buyerId)).get();
  const student = db.select().from(users).where(eq(users.id, studentId)).get();
  const course = db
    .select()
    .from(courses)
    .where(eq(courses.id, courseId))
    .get();
  if (!buyer || !student || !course) return [];

  return [
    {
      workflow: "seat-claimed",
      recipient: toPerson(buyer),
      actor: toActor(student),
      data: { courseTitle: course.title, teamLicencePurchaseId, url: "/team" },
    },
  ];
}

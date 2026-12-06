import { describe, it, expect, beforeEach } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { RefundStatus, UserRole } from "~/db/schema";
import { claimSeat, SEAT_ON_HOLD, SEAT_REFUNDED } from "./seats.server";

type TestDb = ReturnType<typeof createTestDb>;

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);
});

function addStudent(name: string) {
  return db
    .insert(schema.users)
    .values({
      name,
      email: `${name.toLowerCase()}@example.com`,
      role: UserRole.Student,
    })
    .returning()
    .get();
}

function buyTeamLicence(country: string | null = "GB") {
  const teamAdmin = addStudent("Tara");
  const team = db.insert(schema.teams).values({}).returning().get();
  const purchase = db
    .insert(schema.purchases)
    .values({
      userId: teamAdmin.id,
      courseId: base.course.id,
      amountPaid: 7900,
      country,
    })
    .returning()
    .get();
  const seat = db
    .insert(schema.coupons)
    .values({
      teamId: team.id,
      courseId: base.course.id,
      code: "SEAT-1",
      purchaseId: purchase.id,
    })
    .returning()
    .get();
  return { teamAdmin, purchase, seat };
}

function isEnrolled(studentId: number) {
  return db
    .select()
    .from(schema.enrollments)
    .all()
    .some((e) => e.userId === studentId && e.courseId === base.course.id);
}

describe("claimSeat", () => {
  it("gives the Student an Enrollment on the course", () => {
    buyTeamLicence();
    const student = addStudent("Sam");

    const result = claimSeat(db, {
      code: "SEAT-1",
      studentId: student.id,
      country: "GB",
    });

    expect(result).toMatchObject({
      ok: true,
      enrollment: { userId: student.id, courseId: base.course.id },
    });
  });

  it("notifies the Team Licence's buyer that a Seat was claimed, with the Student as the Actor", () => {
    const { teamAdmin, purchase } = buyTeamLicence();
    const student = addStudent("Sam");

    const result = claimSeat(db, {
      code: "SEAT-1",
      studentId: student.id,
      country: "GB",
    });

    expect(result.ok && result.notifications).toEqual([
      {
        workflow: "seat-claimed",
        recipient: {
          id: teamAdmin.id,
          name: "Tara",
          email: "tara@example.com",
        },
        actor: { id: student.id, name: "Sam" },
        data: {
          courseTitle: "Test Course",
          teamLicencePurchaseId: purchase.id,
          url: "/team",
        },
      },
    ]);
  });

  it("does not notify the buyer when they claim a Seat themselves", () => {
    const { teamAdmin } = buyTeamLicence();

    const result = claimSeat(db, {
      code: "SEAT-1",
      studentId: teamAdmin.id,
      country: "GB",
    });

    expect(result).toMatchObject({ ok: true, notifications: [] });
  });

  it("refuses a Seat on hold while its Team Licence has an Open Refund Request", () => {
    const { purchase } = buyTeamLicence();
    db.insert(schema.refunds)
      .values({ purchaseId: purchase.id, reason: "Team changed plans" })
      .run();
    const student = addStudent("Sam");

    const result = claimSeat(db, {
      code: "SEAT-1",
      studentId: student.id,
      country: "GB",
    });

    expect(result).toEqual({ ok: false, error: SEAT_ON_HOLD });
    expect(isEnrolled(student.id)).toBe(false);
  });

  it("refuses a Seat whose Team Licence was refunded", () => {
    const { purchase, seat } = buyTeamLicence();
    db.insert(schema.refunds)
      .values({
        purchaseId: purchase.id,
        reason: "Team changed plans",
        status: RefundStatus.Approved,
        amountRefunded: 7900,
      })
      .run();
    db.update(schema.coupons)
      .set({ refundedAt: new Date().toISOString() })
      .where(eq(schema.coupons.id, seat.id))
      .run();
    const student = addStudent("Sam");

    const result = claimSeat(db, {
      code: "SEAT-1",
      studentId: student.id,
      country: "GB",
    });

    expect(result).toEqual({ ok: false, error: SEAT_REFUNDED });
    expect(isEnrolled(student.id)).toBe(false);
  });

  it("refuses a Seat that is already claimed", () => {
    buyTeamLicence();
    const first = addStudent("Sam");
    const second = addStudent("Alex");
    claimSeat(db, { code: "SEAT-1", studentId: first.id, country: "GB" });

    const result = claimSeat(db, {
      code: "SEAT-1",
      studentId: second.id,
      country: "GB",
    });

    expect(result).toEqual({
      ok: false,
      error: "Coupon has already been redeemed",
    });
    expect(isEnrolled(second.id)).toBe(false);
  });

  it("refuses a Student who is already enrolled on the course", () => {
    buyTeamLicence();
    const student = addStudent("Sam");
    db.insert(schema.enrollments)
      .values({ userId: student.id, courseId: base.course.id })
      .run();

    const result = claimSeat(db, {
      code: "SEAT-1",
      studentId: student.id,
      country: "GB",
    });

    expect(result).toEqual({
      ok: false,
      error: "You are already enrolled in this course",
    });
    const second = addStudent("Alex");
    expect(
      claimSeat(db, { code: "SEAT-1", studentId: second.id, country: "GB" })
    ).toMatchObject({ ok: true });
  });

  it("refuses a Student in a different country from the buyer", () => {
    buyTeamLicence("GB");
    const student = addStudent("Sam");

    const result = claimSeat(db, {
      code: "SEAT-1",
      studentId: student.id,
      country: "IN",
    });

    expect(result).toEqual({
      ok: false,
      error:
        "This coupon can only be redeemed from the same country as the purchaser",
    });
    expect(isEnrolled(student.id)).toBe(false);
  });

  it("refuses a code that matches no Seat", () => {
    const student = addStudent("Sam");

    expect(
      claimSeat(db, { code: "NOPE", studentId: student.id, country: "GB" })
    ).toEqual({ ok: false, error: "Coupon not found" });
  });
});

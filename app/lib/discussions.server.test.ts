import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { MAX_COMMENT_LENGTH } from "~/lib/comments";
import { createComment } from "./discussions.server";

type TestDb = ReturnType<typeof createTestDb>;

let db: TestDb;
let base: ReturnType<typeof seedBaseData>;
let moduleId: number;
let lessonId: number;

beforeEach(() => {
  db = createTestDb();
  base = seedBaseData(db);

  moduleId = db
    .insert(schema.modules)
    .values({ courseId: base.course.id, title: "Basics", position: 1 })
    .returning()
    .get().id;

  lessonId = db
    .insert(schema.lessons)
    .values({ moduleId, title: "Lesson 1", position: 1 })
    .returning()
    .get().id;
});

describe("createComment", () => {
  it("creates a Discussion Question on a lesson", () => {
    const comment = createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "  How do closures work?  "
    );

    expect(comment).toMatchObject({
      userId: base.user.id,
      lessonId,
      parentId: null,
      body: "How do closures work?",
    });
  });

  it("creates a Discussion Reply under a Discussion Question", () => {
    const question = createComment(db, base.user.id, lessonId, null, "Why?");

    const reply = createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Because."
    );

    expect(reply).toMatchObject({
      userId: base.instructor.id,
      lessonId,
      parentId: question.id,
      body: "Because.",
    });
  });

  it("refuses a reply to a Discussion Reply, because replies are one level deep", () => {
    const question = createComment(db, base.user.id, lessonId, null, "Why?");
    const reply = createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Because."
    );

    expect(() =>
      createComment(db, base.user.id, lessonId, reply.id, "But why?")
    ).toThrow("Replies can only be one level deep");
  });

  it("refuses a reply whose Discussion Question is on a different lesson", () => {
    const otherLessonId = db
      .insert(schema.lessons)
      .values({
        moduleId,
        title: "Lesson 2",
        position: 2,
      })
      .returning()
      .get().id;
    const question = createComment(
      db,
      base.user.id,
      otherLessonId,
      null,
      "Why?"
    );

    expect(() =>
      createComment(db, base.instructor.id, lessonId, question.id, "Because.")
    ).toThrow("Parent comment belongs to a different lesson");
  });

  it("refuses an empty body", () => {
    expect(() =>
      createComment(db, base.user.id, lessonId, null, "   ")
    ).toThrow("Comment cannot be empty");
  });

  it("refuses a body longer than the limit", () => {
    expect(() =>
      createComment(
        db,
        base.user.id,
        lessonId,
        null,
        "a".repeat(MAX_COMMENT_LENGTH + 1)
      )
    ).toThrow(`Comment must be ${MAX_COMMENT_LENGTH} characters or fewer`);
  });
});

import { describe, it, expect, beforeEach } from "vitest";
import { createTestDb, seedBaseData } from "~/test/setup";
import * as schema from "~/db/schema";
import { MAX_COMMENT_LENGTH } from "~/lib/comments";
import {
  createComment,
  deleteComment,
  updateComment,
} from "./discussions.server";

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
    const { comment } = createComment(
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
    const { comment: question } = createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Why?"
    );

    const { comment: reply } = createComment(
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
    const { comment: question } = createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Why?"
    );
    const { comment: reply } = createComment(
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
    const { comment: question } = createComment(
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

describe("Discussion Notifications", () => {
  it("notifies the course's Instructor of a Student's Discussion Question", () => {
    const { notifications } = createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "How do closures work?"
    );

    expect(notifications).toEqual([
      {
        workflow: "new-discussion-question",
        recipient: {
          id: base.instructor.id,
          name: "Test Instructor",
          email: "instructor@example.com",
        },
        actor: { id: base.user.id, name: "Test User" },
        data: {
          courseTitle: base.course.title,
          lessonTitle: "Lesson 1",
          excerpt: "How do closures work?",
          url: `/courses/${base.course.slug}/lessons/${lessonId}`,
        },
      },
    ]);
  });

  it("does not notify the Instructor about their own top-level comment", () => {
    const { notifications } = createComment(
      db,
      base.instructor.id,
      lessonId,
      null,
      "Welcome to the lesson."
    );

    expect(notifications).toEqual([]);
  });

  it("notifies the author of a Discussion Question when someone replies", () => {
    const { comment: question } = createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Why?"
    );

    const { notifications } = createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Because."
    );

    expect(notifications).toEqual([
      {
        workflow: "discussion-reply",
        recipient: {
          id: base.user.id,
          name: "Test User",
          email: "test@example.com",
        },
        actor: { id: base.instructor.id, name: "Test Instructor" },
        data: {
          courseTitle: base.course.title,
          lessonTitle: "Lesson 1",
          excerpt: "Because.",
          url: `/courses/${base.course.slug}/lessons/${lessonId}`,
        },
      },
    ]);
  });

  it("does not notify anyone when the author replies in their own thread", () => {
    const { comment: question } = createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Why?"
    );

    const { notifications } = createComment(
      db,
      base.user.id,
      lessonId,
      question.id,
      "Never mind, I found it."
    );

    expect(notifications).toEqual([]);
  });

  it("notifies only the Discussion Question's author, not other repliers", () => {
    const otherStudent = db
      .insert(schema.users)
      .values({
        name: "Other Student",
        email: "other@example.com",
        role: schema.UserRole.Student,
      })
      .returning()
      .get();
    const { comment: question } = createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Why?"
    );
    createComment(db, otherStudent.id, lessonId, question.id, "Same question.");

    const { notifications } = createComment(
      db,
      base.instructor.id,
      lessonId,
      question.id,
      "Because."
    );

    expect(notifications.map((n) => n.recipient.id)).toEqual([base.user.id]);
  });

  it("sends no Notifications when a comment is edited or deleted", () => {
    const { comment: question } = createComment(
      db,
      base.user.id,
      lessonId,
      null,
      "Why?"
    );

    const edited = updateComment(db, question.id, base.user.id, "Why, though?");
    const deleted = deleteComment(db, question.id, base.user.id, false);

    expect(edited).not.toHaveProperty("notifications");
    expect(deleted).not.toHaveProperty("notifications");
  });

  it("uses about 140 characters of the comment as plain text for the excerpt", () => {
    const body =
      "## Closures\n\nWhy does **this** `counter()` keep its [value](https://example.com)? " +
      "I read the lesson twice and I still do not understand how the inner function remembers the variable after the outer one returns.";

    const { notifications } = createComment(
      db,
      base.user.id,
      lessonId,
      null,
      body
    );

    expect(notifications[0]?.data).toMatchObject({
      excerpt:
        "Closures Why does this counter() keep its value? I read the lesson twice and I still do not understand how the inner function remembers the…",
    });
  });
});

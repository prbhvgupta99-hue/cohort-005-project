import { eq } from "drizzle-orm";
import { marked, type Token } from "marked";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import { comments, courses, lessons, modules, users } from "~/db/schema";
import { MIN_COMMENT_LENGTH, MAX_COMMENT_LENGTH } from "~/lib/comments";
import type { Notification } from "~/lib/notifications.server";

// ─── Discussions ───
// Comments on a lesson: Discussion Questions (top level) and Discussion
// Replies (one level deep). See GLOSSARY.md.
//
// Every function takes the database first, so tests can hand in an in-memory
// one. Uses positional parameters (project convention).
//
// Validation failures throw a plain Error whose message is safe to show the
// person who posted.

export type Db = BetterSQLite3Database<typeof schema>;

export function getCommentById(db: Db, commentId: number) {
  return db.select().from(comments).where(eq(comments.id, commentId)).get();
}

export function getCourseForLesson(db: Db, lessonId: number) {
  return db
    .select({
      courseId: courses.id,
      courseTitle: courses.title,
      courseSlug: courses.slug,
      instructorId: courses.instructorId,
      lessonTitle: lessons.title,
    })
    .from(lessons)
    .innerJoin(modules, eq(lessons.moduleId, modules.id))
    .innerJoin(courses, eq(modules.courseId, courses.id))
    .where(eq(lessons.id, lessonId))
    .get();
}

function assertValidBody(body: string) {
  const trimmed = body.trim();
  if (trimmed.length < MIN_COMMENT_LENGTH) {
    throw new Error("Comment cannot be empty");
  }
  if (trimmed.length > MAX_COMMENT_LENGTH) {
    throw new Error(
      `Comment must be ${MAX_COMMENT_LENGTH} characters or fewer`
    );
  }
  return trimmed;
}

function getPerson(db: Db, userId: number) {
  return db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .get();
}

/**
 * Posts a Discussion Question (parentId null) or a Discussion Reply under one,
 * and returns the Notifications it causes for the caller to send once saved.
 */
export function createComment(
  db: Db,
  authorId: number,
  lessonId: number,
  parentId: number | null,
  body: string
) {
  const trimmed = assertValidBody(body);

  const course = getCourseForLesson(db, lessonId);
  if (!course) {
    throw new Error("Lesson not found");
  }

  const parent = parentId === null ? null : getCommentById(db, parentId);
  if (parentId !== null) {
    if (!parent) {
      throw new Error("Parent comment not found");
    }
    if (parent.lessonId !== lessonId) {
      throw new Error("Parent comment belongs to a different lesson");
    }
    if (parent.parentId !== null) {
      throw new Error("Replies can only be one level deep");
    }
  }

  const comment = db
    .insert(comments)
    .values({ userId: authorId, lessonId, parentId, body: trimmed })
    .returning()
    .get();

  const recipientId = parent ? parent.userId : course.instructorId;
  const author = getPerson(db, authorId);
  const recipient = getPerson(db, recipientId);
  const notifications: Notification[] = [];

  if (author && recipient && recipient.id !== author.id) {
    const data = {
      courseTitle: course.courseTitle,
      lessonTitle: course.lessonTitle,
      excerpt: toExcerpt(trimmed),
      url: `/courses/${course.courseSlug}/lessons/${lessonId}`,
    };
    notifications.push({
      workflow: parent ? "discussion-reply" : "new-discussion-question",
      recipient,
      actor: { id: author.id, name: author.name },
      data,
    });
  }

  return { comment, notifications };
}

export function updateComment(
  db: Db,
  commentId: number,
  userId: number,
  body: string
) {
  const trimmed = assertValidBody(body);

  const existing = getCommentById(db, commentId);
  if (!existing) {
    throw new Error("Comment not found");
  }
  if (existing.deletedAt !== null) {
    throw new Error("Comment has been deleted");
  }
  if (existing.userId !== userId) {
    throw new Error("You can only edit your own comments");
  }

  return db
    .update(comments)
    .set({ body: trimmed, editedAt: new Date().toISOString() })
    .where(eq(comments.id, commentId))
    .returning()
    .get();
}

export function deleteComment(
  db: Db,
  commentId: number,
  userId: number,
  isStaff: boolean
) {
  const existing = getCommentById(db, commentId);
  if (!existing) {
    throw new Error("Comment not found");
  }
  if (existing.userId !== userId && !isStaff) {
    throw new Error("You can only delete your own comments");
  }
  if (existing.deletedAt !== null) {
    return existing;
  }

  return db
    .update(comments)
    .set({ deletedAt: new Date().toISOString() })
    .where(eq(comments.id, commentId))
    .returning()
    .get();
}

const EXCERPT_LENGTH = 140;

/**
 * About 140 characters of a comment as plain text: markdown syntax removed,
 * whitespace collapsed, cut at a word boundary with an ellipsis.
 */
function toExcerpt(markdown: string) {
  const text = plainText(marked.lexer(markdown)).replace(/\s+/g, " ").trim();
  if (text.length <= EXCERPT_LENGTH) return text;

  const cut = text.slice(0, EXCERPT_LENGTH);
  const lastSpace = cut.lastIndexOf(" ");
  const head = lastSpace > 0 ? cut.slice(0, lastSpace) : cut.slice(0, -1);
  return `${head.replace(/[\s.,;:!?]+$/, "")}…`;
}

// Block tokens are separated by a space; inline tokens keep their own spacing.
const BLOCK_TOKENS = new Set([
  "heading",
  "paragraph",
  "code",
  "blockquote",
  "list_item",
  "table",
  "space",
  "hr",
]);

function plainText(tokens: Token[]): string {
  return tokens
    .map((token) => {
      const text = tokenText(token);
      return BLOCK_TOKENS.has(token.type) ? ` ${text} ` : text;
    })
    .join("");
}

function tokenText(token: Token): string {
  // Raw HTML is shown as literal text in comments, but is noise here.
  if (token.type === "html") return " ";
  if (token.type === "list") return plainText(token.items);
  if ("tokens" in token && token.tokens) return plainText(token.tokens);
  if ("text" in token && typeof token.text === "string") return token.text;
  return "";
}

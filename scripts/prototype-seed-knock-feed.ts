// PROTOTYPE — fills the Knock Development feed with the six v1 Notifications,
// using real users, courses and Questions from data.db. Throwaway.
//
// Needs one workflow in Knock Development with key `prototype-feed`: a single
// in-app feed step whose template is `**{{ title }}**` + `{{ detail }}` and
// whose action URL is `{{ url }}`. Run: npm run prototype:seed-feed
import Database from "better-sqlite3";
import { Knock } from "@knocklabs/node";

process.loadEnvFile();
const knock = new Knock({ apiKey: process.env.KNOCK_SECRET_API_KEY });
const db = new Database("data.db", { readonly: true });

type User = { id: number; name: string; email: string; role: string };
const user = (id: number) =>
  db.prepare("select id, name, email, role from users where id = ?").get(id) as User;
const recipient = (u: User) => ({ id: String(u.id), name: u.name, email: u.email });
const actor = (u: User) => ({ id: String(u.id), name: u.name });

// A Question with its lesson, course and Instructor.
const questions = db
  .prepare(
    `select q.id, q.user_id as authorId, substr(q.body, 1, 90) as body,
            l.id as lessonId, l.title as lessonTitle,
            c.slug, c.title as courseTitle, c.instructor_id as instructorId
     from comments q
     join lessons l on l.id = q.lesson_id
     join modules m on m.id = l.module_id
     join courses c on c.id = m.course_id
     where q.parent_id is null and q.deleted_at is null
     order by q.id limit 3`
  )
  .all() as {
  id: number;
  authorId: number;
  body: string;
  lessonId: number;
  lessonTitle: string;
  slug: string;
  courseTitle: string;
  instructorId: number;
}[];
const course = (id: number) =>
  db.prepare("select slug, title from courses where id = ?").get(id) as {
    slug: string;
    title: string;
  };

const admin = user(1);
const teamAdmin = user(10);
const [q1, q2] = questions;
const student = user(q1.authorId);
const instructor = user(q1.instructorId);
const ts = course(1);
const docker = course(5);

const sends: { to: User; by?: User; data: Record<string, string> }[] = [
  // 6 — Seat claimed (Team Admin, feed only). Three in a row: the burst case.
  ...[11, 12, 13].map((id) => ({
    to: teamAdmin,
    by: user(id),
    data: {
      kind: "seat_claimed",
      title: `${user(id).name} claimed a Seat`,
      detail: `${docker.title} · team licence`,
      course: docker.title,
      url: "/team",
    },
  })),
  // 5 — New Refund Request (every Platform Admin, feed only)
  {
    to: admin,
    by: student,
    data: {
      kind: "new_refund_request",
      title: `${student.name} requested a refund`,
      detail: `“The pace is too fast for me, I'd like to try again later.”`,
      course: ts.title,
      url: "/admin/refunds",
    },
  },
  // 4 — New Question on your lesson (Instructor)
  ...questions.map((q) => ({
    to: user(q.instructorId),
    by: user(q.authorId),
    data: {
      kind: "new_question",
      title: `${user(q.authorId).name} asked a Question on “${q.lessonTitle}”`,
      detail: q.body.replace(/\s+/g, " "),
      course: q.courseTitle,
      url: `/courses/${q.slug}/lessons/${q.lessonId}`,
    },
  })),
  // 2 — Refund Request received (buyer)
  {
    to: student,
    data: {
      kind: "refund_received",
      title: `We received your Refund Request for ${ts.title}`,
      detail: "A Platform Admin will review it. We'll let you know when it's decided.",
      course: ts.title,
      url: `/courses/${ts.slug}`,
    },
  },
  // 3 — Reply to your Question (Question's author)
  {
    to: student,
    by: instructor,
    data: {
      kind: "reply",
      title: `${instructor.name} replied to your Question on “${q1.lessonTitle}”`,
      detail: "You need to install it globally first: npm i -g typescript, or run it with npx tsc.",
      course: q1.courseTitle,
      url: `/courses/${q1.slug}/lessons/${q1.lessonId}`,
    },
  },
  // 1 — Refund Request decided (buyer), one declined to a Team Admin, one approved to the Student
  {
    to: teamAdmin,
    by: admin,
    data: {
      kind: "refund_decided",
      outcome: "declined",
      title: `Your Refund Request for ${docker.title} was declined`,
      detail: "Note from the Platform Admin: “3 of 5 Seats are already claimed, so the licence is outside the refund window.”",
      course: docker.title,
      url: `/courses/${docker.slug}`,
    },
  },
  {
    to: student,
    by: admin,
    data: {
      kind: "refund_decided",
      outcome: "approved",
      title: `Your Refund Request for ${ts.title} was approved`,
      detail: "Note from the Platform Admin: “Refunded in full. Sorry it wasn't the right fit.”",
      course: ts.title,
      url: `/courses/${ts.slug}`,
    },
  },
];
void q2;

for (const s of sends) {
  const res = await knock.workflows.trigger("prototype-feed", {
    recipients: [recipient(s.to)],
    actor: s.by ? actor(s.by) : undefined,
    data: s.data,
  });
  console.log(`${s.to.name.padEnd(18)} ← ${s.data.kind.padEnd(19)} ${res.workflow_run_id}`);
}
console.log(
  `\nLog in as: ${student.name} (Student), ${instructor.name} (Instructor), ${admin.name} (Platform Admin), ${teamAdmin.name} (Team Admin).`
);

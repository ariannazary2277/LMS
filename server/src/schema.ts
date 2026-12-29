import { integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

const ts = (name: string) =>
  integer(name, { mode: "timestamp_ms" }).notNull().$defaultFn(() => new Date());

export const users = sqliteTable("users", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  salt: text("salt").notNull(),
  fullName: text("full_name").notNull(),
  email: text("email").notNull(),
  role: text("role", { enum: ["student", "professor", "admin"] }).notNull(),
  code: text("code").notNull().default(""),
  status: text("status", { enum: ["active", "inactive", "pending", "rejected"] })
    .notNull()
    .default("active"),
  createdAt: ts("created_at"),
});

export const sessions = sqliteTable("sessions", {
  token: text("token").primaryKey(),
  userId: integer("user_id").notNull(),
  createdAt: ts("created_at"),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
});

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const courses = sqliteTable("courses", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  schedule: text("schedule").notNull().default(""),
  ownerId: integer("owner_id").notNull(),
  status: text("status", { enum: ["active", "inactive"] }).notNull().default("active"),
  createdAt: ts("created_at"),
});

export const enrollments = sqliteTable("enrollments", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  courseId: integer("course_id").notNull(),
  studentId: integer("student_id").notNull(),
  status: text("status", { enum: ["pending", "approved", "rejected"] })
    .notNull()
    .default("pending"),
  rejectReason: text("reject_reason").notNull().default(""),
  requestedAt: ts("requested_at"),
  decidedAt: integer("decided_at", { mode: "timestamp_ms" }),
});

export const materials = sqliteTable("materials", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  courseId: integer("course_id").notNull(),
  title: text("title").notNull(),
  body: text("body").notNull().default(""),
  status: text("status", { enum: ["draft", "published"] }).notNull().default("published"),
  fileKey: text("file_key"),
  fileName: text("file_name"),
  fileType: text("file_type"),
  fileSize: integer("file_size"),
  createdAt: ts("created_at"),
});

export const resources = sqliteTable("resources", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  category: text("category").notNull().default("عمومی"),
  tags: text("tags").notNull().default(""),
  uploaderId: integer("uploader_id").notNull(),
  status: text("status", { enum: ["pending", "active", "inactive"] })
    .notNull()
    .default("pending"),
  fileKey: text("file_key"),
  fileName: text("file_name"),
  fileType: text("file_type"),
  fileSize: integer("file_size"),
  externalUrl: text("external_url").notNull().default(""),
  downloadCount: integer("download_count").notNull().default(0),
  createdAt: ts("created_at"),
});

export const moderation = sqliteTable("moderation", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  resourceId: integer("resource_id").notNull(),
  adminId: integer("admin_id").notNull(),
  result: text("result").notNull(),
  reason: text("reason").notNull().default(""),
  createdAt: ts("created_at"),
});

export const logs = sqliteTable("logs", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id"),
  actorName: text("actor_name").notNull().default("سامانه"),
  type: text("type").notNull(),
  details: text("details").notNull().default(""),
  createdAt: ts("created_at"),
});

export const recoveryCodes = sqliteTable("recovery_codes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  userId: integer("user_id").notNull(),
  code: text("code").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  used: integer("used").notNull().default(0),
  createdAt: ts("created_at"),
});

export const exams = sqliteTable("exams", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  courseId: integer("course_id").notNull(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  durationMin: integer("duration_min").notNull().default(60),
  startsAt: integer("starts_at", { mode: "timestamp_ms" }),
  endsAt: integer("ends_at", { mode: "timestamp_ms" }),
  status: text("status", { enum: ["draft", "published", "closed"] })
    .notNull()
    .default("published"),
  createdAt: ts("created_at"),
});

export const questions = sqliteTable("questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  examId: integer("exam_id").notNull(),
  type: text("type", { enum: ["mcq", "descriptive"] }).notNull(),
  text: text("text").notNull(),
  optionsJson: text("options_json").notNull().default("[]"),
  correctIndex: integer("correct_index"),
  points: real("points").notNull().default(1),
});

export const attempts = sqliteTable("attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  examId: integer("exam_id").notNull(),
  studentId: integer("student_id").notNull(),
  startedAt: ts("started_at"),
  submittedAt: integer("submitted_at", { mode: "timestamp_ms" }),
  status: text("status", { enum: ["in_progress", "awaiting_grading", "graded"] })
    .notNull()
    .default("in_progress"),
  mcqScore: real("mcq_score"),
  totalScore: real("total_score"),
  maxScore: real("max_score").notNull().default(0),
});

export const answers = sqliteTable("answers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  attemptId: integer("attempt_id").notNull(),
  questionId: integer("question_id").notNull(),
  selectedIndex: integer("selected_index"),
  text: text("text").notNull().default(""),
  score: real("score"),
});

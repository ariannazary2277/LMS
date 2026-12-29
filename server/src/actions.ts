// سامانه مدیریت آموزش و کتابخانه مجازی دانشگاهی
// نگاشت یوزکیس‌ها به اکشن‌ها در README ریپازیتوری توضیح داده شده است.
import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { asc, desc, eq } from "drizzle-orm";
import * as schema from "./schema";

type User = typeof schema.users.$inferSelect;
type Db = ReturnType<Ctx["db"]>;

const ok = z.object({ ok: z.boolean(), message: z.string() });
const tokenField = z.string().min(1);
const fileField = z
  .object({
    dataBase64: z.string().max(8_000_000),
    fileName: z.string().min(1).max(200),
    fileType: z.string().max(120),
  })
  .nullable()
  .optional();

function db(ctx: Ctx) {
  return ctx.db<typeof schema>();
}

async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function randomToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashPassword(password: string, salt: string): Promise<string> {
  let hash = await sha256(`${salt}:${password}`);
  for (let i = 0; i < 2000; i++) hash = await sha256(`${hash}:${salt}`);
  return hash;
}

async function log(ctx: Ctx, user: User | null, type: string, details: string) {
  await db(ctx)
    .insert(schema.logs)
    .values({ userId: user?.id ?? null, actorName: user?.fullName ?? "سامانه", type, details });
}

async function getSetting(ctx: Ctx, key: string, fallback: string): Promise<string> {
  const [row] = await db(ctx).select().from(schema.settings).where(eq(schema.settings.key, key));
  return row?.value ?? fallback;
}

async function setSetting(ctx: Ctx, key: string, value: string) {
  const existing = await db(ctx).select().from(schema.settings).where(eq(schema.settings.key, key));
  if (existing.length) {
    await db(ctx).update(schema.settings).set({ value }).where(eq(schema.settings.key, key));
  } else {
    await db(ctx).insert(schema.settings).values({ key, value });
  }
}

async function userByToken(ctx: Ctx, token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const [session] = await db(ctx)
    .select()
    .from(schema.sessions)
    .where(eq(schema.sessions.token, token));
  if (!session || session.expiresAt.getTime() < Date.now()) return null;
  const [user] = await db(ctx).select().from(schema.users).where(eq(schema.users.id, session.userId));
  if (!user || user.status !== "active") return null;
  return user;
}

async function requireUser(ctx: Ctx, token: string): Promise<User> {
  const user = await userByToken(ctx, token);
  if (!user) throw new Error("نشست شما معتبر نیست؛ دوباره وارد شوید.");
  return user;
}

function requireRole(user: User, roles: User["role"][]) {
  if (!roles.includes(user.role)) throw new Error("برای این عملیات مجوز ندارید.");
}

async function createSession(ctx: Ctx, userId: number): Promise<string> {
  const token = randomToken();
  await db(ctx).insert(schema.sessions).values({
    token,
    userId,
    expiresAt: new Date(Date.now() + 30 * 24 * 3600 * 1000),
  });
  return token;
}

function publicUser(u: User) {
  return {
    id: u.id,
    username: u.username,
    fullName: u.fullName,
    email: u.email,
    role: u.role,
    code: u.code,
    status: u.status,
    createdAt: u.createdAt.toISOString(),
  };
}

async function storeFile(
  ctx: Ctx,
  file: { dataBase64: string; fileName: string; fileType: string } | null | undefined,
): Promise<{ fileKey: string; fileName: string; fileType: string; fileSize: number } | null> {
  if (!file) return null;
  const binary = atob(file.dataBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  if (bytes.length > 6 * 1024 * 1024) throw new Error("حجم فایل نباید بیشتر از ۶ مگابایت باشد.");
  const key = `files/${randomToken().slice(0, 16)}-${file.fileName}`;
  await ctx.blobs.put(key, bytes, { contentType: file.fileType || "application/octet-stream" });
  return { fileKey: key, fileName: file.fileName, fileType: file.fileType, fileSize: bytes.length };
}

const userSchema = z.object({
  id: z.number(),
  username: z.string(),
  fullName: z.string(),
  email: z.string(),
  role: z.enum(["student", "professor", "admin"]),
  code: z.string(),
  status: z.enum(["active", "inactive", "pending", "rejected"]),
  createdAt: z.string(),
});

const authResponse = z.object({
  token: z.string(),
  user: userSchema,
  message: z.string(),
});

const registerFields = {
  fullName: z.string().trim().min(2, "نام کامل را وارد کنید.").max(120),
  username: z
    .string()
    .trim()
    .min(3, "نام کاربری دست‌کم ۳ نویسه باشد.")
    .max(40)
    .regex(/^[a-zA-Z0-9_.-]+$/, "نام کاربری فقط شامل حروف انگلیسی، عدد و _ . - باشد."),
  email: z.string().trim().email("نشانی ایمیل معتبر نیست.").max(160),
  password: z.string().min(6, "رمز عبور دست‌کم ۶ نویسه باشد.").max(100),
  code: z.string().trim().max(40).default(""),
};

async function createUser(
  ctx: Ctx,
  args: { fullName: string; username: string; email: string; password: string; code: string },
  role: User["role"],
  status: User["status"],
): Promise<User> {
  const all = await db(ctx).select().from(schema.users);
  if (all.some((u) => u.username.toLowerCase() === args.username.toLowerCase()))
    throw new Error("این نام کاربری قبلاً ثبت شده است؛ نام دیگری انتخاب کنید.");
  if (all.some((u) => u.email.toLowerCase() === args.email.toLowerCase()))
    throw new Error("این ایمیل قبلاً ثبت شده است.");
  const salt = randomToken().slice(0, 24);
  const [user] = await db(ctx)
    .insert(schema.users)
    .values({
      username: args.username,
      fullName: args.fullName,
      email: args.email,
      code: args.code,
      role,
      status,
      salt,
      passwordHash: await hashPassword(args.password, salt),
    })
    .returning();
  if (!user) throw new Error("ساخت حساب انجام نشد.");
  return user;
}

export const Actions = {
  getState: defineAction({
    description: "وضعیت سامانه و داده‌های مجاز کاربر واردشده را برمی‌گرداند.",
    request: z.object({ token: z.string().optional() }),
    response: z.object({
      needsSetup: z.boolean(),
      user: userSchema.nullable(),
      settings: z.object({ registrationApproval: z.boolean(), directPublish: z.boolean() }),
      directory: z.array(
        z.object({ id: z.number(), fullName: z.string(), role: z.string(), code: z.string() }),
      ),
      users: z.array(userSchema),
      courses: z.array(z.record(z.string(), z.unknown())),
      enrollments: z.array(z.record(z.string(), z.unknown())),
      materials: z.array(z.record(z.string(), z.unknown())),
      resources: z.array(z.record(z.string(), z.unknown())),
      exams: z.array(z.record(z.string(), z.unknown())),
      questions: z.array(z.record(z.string(), z.unknown())),
      attempts: z.array(z.record(z.string(), z.unknown())),
      answers: z.array(z.record(z.string(), z.unknown())),
      logs: z.array(z.record(z.string(), z.unknown())),
      moderation: z.array(z.record(z.string(), z.unknown())),
    }),
    async handler(ctx, args) {
      const d = db(ctx);
      const allUsers = await d.select().from(schema.users).orderBy(asc(schema.users.id));
      const needsSetup = !allUsers.some((u) => u.role === "admin");
      const settings = {
        registrationApproval: (await getSetting(ctx, "registrationApproval", "0")) === "1",
        directPublish: (await getSetting(ctx, "directPublish", "0")) === "1",
      };
      const user = await userByToken(ctx, args.token);
      const empty = {
        needsSetup,
        user: null,
        settings,
        directory: [],
        users: [],
        courses: [],
        enrollments: [],
        materials: [],
        resources: [],
        exams: [],
        questions: [],
        attempts: [],
        answers: [],
        logs: [],
        moderation: [],
      };
      if (!user) return empty;

      const allCourses = await d.select().from(schema.courses).orderBy(desc(schema.courses.id));
      const allEnrollments = await d
        .select()
        .from(schema.enrollments)
        .orderBy(desc(schema.enrollments.id));
      const myCourseIds = new Set(
        allCourses.filter((c) => c.ownerId === user.id).map((c) => c.id),
      );
      const approvedCourseIds = new Set(
        allEnrollments
          .filter((e) => e.studentId === user.id && e.status === "approved")
          .map((e) => e.courseId),
      );
      const isAdmin = user.role === "admin";

      const courses = allCourses.filter(
        (c) => isAdmin || c.status === "active" || c.ownerId === user.id,
      );
      const enrollments = allEnrollments.filter(
        (e) => isAdmin || e.studentId === user.id || myCourseIds.has(e.courseId),
      );
      const allMaterials = await d
        .select()
        .from(schema.materials)
        .orderBy(desc(schema.materials.id));
      const materials = allMaterials.filter(
        (m) =>
          isAdmin ||
          myCourseIds.has(m.courseId) ||
          (approvedCourseIds.has(m.courseId) && m.status === "published"),
      );
      const allResources = await d
        .select()
        .from(schema.resources)
        .orderBy(desc(schema.resources.id));
      const resources = allResources.filter(
        (r) => isAdmin || r.status === "active" || r.uploaderId === user.id,
      );
      const allExams = await d.select().from(schema.exams).orderBy(desc(schema.exams.id));
      const exams = allExams.filter(
        (e) =>
          isAdmin ||
          myCourseIds.has(e.courseId) ||
          (approvedCourseIds.has(e.courseId) && e.status !== "draft"),
      );
      const examIds = new Set(exams.map((e) => e.id));
      const allQuestions = await d.select().from(schema.questions).orderBy(asc(schema.questions.id));
      const allAttempts = await d
        .select()
        .from(schema.attempts)
        .orderBy(desc(schema.attempts.id));
      const attempts = allAttempts.filter(
        (a) =>
          isAdmin ||
          a.studentId === user.id ||
          exams.some((e) => e.id === a.examId && myCourseIds.has(e.courseId)),
      );
      const gradedExamIds = new Set(
        attempts.filter((a) => a.studentId === user.id && a.status === "graded").map((a) => a.examId),
      );
      const questions = allQuestions
        .filter((q) => examIds.has(q.examId))
        .map((q) => ({
          id: q.id,
          examId: q.examId,
          type: q.type,
          text: q.text,
          options: JSON.parse(q.optionsJson) as string[],
          correctIndex:
            isAdmin || gradedExamIds.has(q.examId) ||
            exams.some((e) => e.id === q.examId && myCourseIds.has(e.courseId))
              ? q.correctIndex
              : null,
          points: q.points,
        }));
      const attemptIds = new Set(attempts.map((a) => a.id));
      const allAnswers = await d.select().from(schema.answers).orderBy(asc(schema.answers.id));
      const answers = allAnswers.filter((a) => attemptIds.has(a.attemptId));
      const logs = isAdmin
        ? await d.select().from(schema.logs).orderBy(desc(schema.logs.id)).limit(300)
        : [];
      const moderation = isAdmin
        ? await d.select().from(schema.moderation).orderBy(desc(schema.moderation.id)).limit(200)
        : [];

      const iso = (v: Date | null) => (v ? v.toISOString() : null);
      return {
        needsSetup,
        user: publicUser(user),
        settings,
        directory: allUsers.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          role: u.role,
          code: u.code,
        })),
        users: isAdmin ? allUsers.map(publicUser) : [],
        courses: courses.map((c) => ({ ...c, createdAt: iso(c.createdAt) })),
        enrollments: enrollments.map((e) => ({
          ...e,
          requestedAt: iso(e.requestedAt),
          decidedAt: iso(e.decidedAt),
        })),
        materials: materials.map((m) => ({ ...m, createdAt: iso(m.createdAt) })),
        resources: resources.map((r) => ({ ...r, createdAt: iso(r.createdAt) })),
        exams: exams.map((e) => ({
          ...e,
          startsAt: iso(e.startsAt),
          endsAt: iso(e.endsAt),
          createdAt: iso(e.createdAt),
        })),
        questions,
        attempts: attempts.map((a) => ({
          ...a,
          startedAt: iso(a.startedAt),
          submittedAt: iso(a.submittedAt),
        })),
        answers: answers.map((a) => ({ ...a })),
        logs: logs.map((l) => ({ ...l, createdAt: iso(l.createdAt) })),
        moderation: moderation.map((m) => ({ ...m, createdAt: iso(m.createdAt) })),
      };
    },
  }),

  setupAdmin: defineAction({
    description: "اولین حساب مدیر سامانه را می‌سازد.",
    request: z.object(registerFields),
    response: authResponse,
    async handler(ctx, args) {
      const all = await db(ctx).select().from(schema.users);
      if (all.some((u) => u.role === "admin"))
        throw new Error("مدیر سامانه قبلاً ساخته شده است.");
      const user = await createUser(ctx, args, "admin", "active");
      await log(ctx, user, "راه‌اندازی", "حساب مدیر سامانه ساخته شد.");
      ctx.invalidateQueries();
      return { token: await createSession(ctx, user.id), user: publicUser(user), message: "مدیر سامانه ساخته شد." };
    },
  }),

  register: defineAction({
    description: "ثبت‌نام آزاد دانشجو یا استاد با رمز دلخواه.",
    request: z.object({ ...registerFields, role: z.enum(["student", "professor"]) }),
    response: z.object({
      token: z.string().nullable(),
      user: userSchema,
      message: z.string(),
    }),
    async handler(ctx, args) {
      const approval = (await getSetting(ctx, "registrationApproval", "0")) === "1";
      const user = await createUser(ctx, args, args.role, approval ? "pending" : "active");
      await log(ctx, user, "ثبت‌نام", `حساب ${args.role === "student" ? "دانشجو" : "استاد"} ساخته شد.`);
      ctx.invalidateQueries();
      return {
        token: approval ? null : await createSession(ctx, user.id),
        user: publicUser(user),
        message: approval
          ? "درخواست ثبت‌نام شما ثبت شد و پس از تأیید مدیر فعال می‌شود."
          : "ثبت‌نام با موفقیت انجام شد.",
      };
    },
  }),

  login: defineAction({
    description: "ورود به سامانه با نام کاربری و رمز عبور.",
    request: z.object({
      username: z.string().trim().min(1, "نام کاربری را وارد کنید."),
      password: z.string().min(1, "رمز عبور را وارد کنید."),
    }),
    response: authResponse,
    async handler(ctx, args) {
      const all = await db(ctx).select().from(schema.users);
      const user = all.find((u) => u.username.toLowerCase() === args.username.toLowerCase());
      if (!user || (await hashPassword(args.password, user.salt)) !== user.passwordHash)
        throw new Error("نام کاربری یا رمز عبور اشتباه است.");
      if (user.status === "pending")
        throw new Error("حساب شما هنوز توسط مدیر تأیید نشده است.");
      if (user.status !== "active") throw new Error("حساب شما فعال نیست.");
      await log(ctx, user, "ورود", "ورود به سامانه");
      ctx.invalidateQueries();
      return { token: await createSession(ctx, user.id), user: publicUser(user), message: "خوش آمدید." };
    },
  }),

  logout: defineAction({
    description: "خروج از سامانه و باطل‌کردن نشست.",
    request: z.object({ token: tokenField }),
    response: ok,
    async handler(ctx, args) {
      const user = await userByToken(ctx, args.token);
      await db(ctx).delete(schema.sessions).where(eq(schema.sessions.token, args.token));
      if (user) await log(ctx, user, "خروج", "خروج از سامانه");
      ctx.invalidateQueries();
      return { ok: true, message: "خارج شدید." };
    },
  }),

  requestRecovery: defineAction({
    description: "کد بازیابی رمز عبور تولید می‌کند.",
    request: z.object({ identifier: z.string().trim().min(1, "نام کاربری یا ایمیل را وارد کنید.") }),
    response: z.object({ message: z.string(), code: z.string().nullable() }),
    async handler(ctx, args) {
      const all = await db(ctx).select().from(schema.users);
      const user = all.find(
        (u) =>
          u.username.toLowerCase() === args.identifier.toLowerCase() ||
          u.email.toLowerCase() === args.identifier.toLowerCase(),
      );
      if (!user)
        return { message: "اگر حسابی با این مشخصات باشد، کد بازیابی صادر می‌شود.", code: null };
      const code = String(Math.floor(100000 + Math.random() * 900000));
      await db(ctx).insert(schema.recoveryCodes).values({
        userId: user.id,
        code,
        expiresAt: new Date(Date.now() + 15 * 60 * 1000),
      });
      await log(ctx, user, "بازیابی رمز", "کد بازیابی رمز صادر شد.");
      // سرویس ایمیل/پیامک در این نسخه متصل نیست؛ کد در خود سامانه نمایش داده می‌شود.
      return { message: "کد بازیابی صادر شد و ۱۵ دقیقه اعتبار دارد.", code };
    },
  }),

  resetPassword: defineAction({
    description: "با کد بازیابی، رمز عبور جدید تعیین می‌کند.",
    request: z.object({
      identifier: z.string().trim().min(1),
      code: z.string().trim().min(6, "کد بازیابی را وارد کنید."),
      newPassword: z.string().min(6, "رمز جدید دست‌کم ۶ نویسه باشد.").max(100),
    }),
    response: ok,
    async handler(ctx, args) {
      const all = await db(ctx).select().from(schema.users);
      const user = all.find(
        (u) =>
          u.username.toLowerCase() === args.identifier.toLowerCase() ||
          u.email.toLowerCase() === args.identifier.toLowerCase(),
      );
      if (!user) throw new Error("کد بازیابی معتبر نیست.");
      const codes = await db(ctx)
        .select()
        .from(schema.recoveryCodes)
        .where(eq(schema.recoveryCodes.userId, user.id))
        .orderBy(desc(schema.recoveryCodes.id));
      const valid = codes.find(
        (c) => c.code === args.code && c.used === 0 && c.expiresAt.getTime() > Date.now(),
      );
      if (!valid) throw new Error("کد بازیابی اشتباه یا منقضی است.");
      const salt = randomToken().slice(0, 24);
      await db(ctx)
        .update(schema.users)
        .set({ salt, passwordHash: await hashPassword(args.newPassword, salt) })
        .where(eq(schema.users.id, user.id));
      await db(ctx)
        .update(schema.recoveryCodes)
        .set({ used: 1 })
        .where(eq(schema.recoveryCodes.id, valid.id));
      await db(ctx).delete(schema.sessions).where(eq(schema.sessions.userId, user.id));
      await log(ctx, user, "بازیابی رمز", "رمز عبور تغییر کرد.");
      ctx.invalidateQueries();
      return { ok: true, message: "رمز عبور تغییر کرد؛ با رمز جدید وارد شوید." };
    },
  }),

  updateProfile: defineAction({
    description: "پروفایل کاربر واردشده را ویرایش می‌کند.",
    request: z.object({
      token: tokenField,
      fullName: z.string().trim().min(2, "نام کامل را وارد کنید.").max(120),
      email: z.string().trim().email("ایمیل معتبر نیست.").max(160),
      code: z.string().trim().max(40),
    }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      const all = await db(ctx).select().from(schema.users);
      if (all.some((u) => u.id !== user.id && u.email.toLowerCase() === args.email.toLowerCase()))
        throw new Error("این ایمیل برای حساب دیگری ثبت شده است.");
      await db(ctx)
        .update(schema.users)
        .set({ fullName: args.fullName, email: args.email, code: args.code })
        .where(eq(schema.users.id, user.id));
      await log(ctx, user, "پروفایل", "اطلاعات پروفایل ویرایش شد.");
      ctx.invalidateQueries();
      return { ok: true, message: "پروفایل ذخیره شد." };
    },
  }),

  changePassword: defineAction({
    description: "رمز عبور کاربر واردشده را تغییر می‌دهد.",
    request: z.object({
      token: tokenField,
      currentPassword: z.string().min(1),
      newPassword: z.string().min(6, "رمز جدید دست‌کم ۶ نویسه باشد.").max(100),
    }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      if ((await hashPassword(args.currentPassword, user.salt)) !== user.passwordHash)
        throw new Error("رمز فعلی اشتباه است.");
      const salt = randomToken().slice(0, 24);
      await db(ctx)
        .update(schema.users)
        .set({ salt, passwordHash: await hashPassword(args.newPassword, salt) })
        .where(eq(schema.users.id, user.id));
      await log(ctx, user, "پروفایل", "رمز عبور تغییر کرد.");
      ctx.invalidateQueries();
      return { ok: true, message: "رمز عبور تغییر کرد." };
    },
  }),

  saveCourse: defineAction({
    description: "دوره جدید می‌سازد یا دوره استاد را ویرایش می‌کند.",
    request: z.object({
      token: tokenField,
      id: z.number().nullable().optional(),
      title: z.string().trim().min(2, "عنوان دوره را وارد کنید.").max(160),
      description: z.string().trim().max(2000).default(""),
      schedule: z.string().trim().max(200).default(""),
    }),
    response: z.object({ ok: z.boolean(), message: z.string(), id: z.number() }),
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      requireRole(user, ["professor"]);
      if (args.id) {
        const [course] = await db(ctx).select().from(schema.courses).where(eq(schema.courses.id, args.id));
        if (!course || course.ownerId !== user.id) throw new Error("این دوره متعلق به شما نیست.");
        await db(ctx)
          .update(schema.courses)
          .set({ title: args.title, description: args.description, schedule: args.schedule })
          .where(eq(schema.courses.id, args.id));
        await log(ctx, user, "دوره", `دوره «${args.title}» ویرایش شد.`);
        ctx.invalidateQueries();
        return { ok: true, message: "دوره ویرایش شد.", id: args.id };
      }
      const [course] = await db(ctx)
        .insert(schema.courses)
        .values({ title: args.title, description: args.description, schedule: args.schedule, ownerId: user.id })
        .returning();
      if (!course) throw new Error("ساخت دوره انجام نشد.");
      await log(ctx, user, "دوره", `دوره «${args.title}» ایجاد شد.`);
      ctx.invalidateQueries();
      return { ok: true, message: "دوره ایجاد شد.", id: course.id };
    },
  }),

  setCourseStatus: defineAction({
    description: "دوره را فعال یا غیرفعال می‌کند (حذف نرم برای حفظ سوابق).",
    request: z.object({
      token: tokenField,
      id: z.number(),
      status: z.enum(["active", "inactive"]),
    }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      const [course] = await db(ctx).select().from(schema.courses).where(eq(schema.courses.id, args.id));
      if (!course) throw new Error("دوره یافت نشد.");
      if (user.role !== "admin" && course.ownerId !== user.id)
        throw new Error("برای این عملیات مجوز ندارید.");
      await db(ctx).update(schema.courses).set({ status: args.status }).where(eq(schema.courses.id, args.id));
      await log(ctx, user, "دوره", `دوره «${course.title}» ${args.status === "active" ? "فعال" : "غیرفعال"} شد.`);
      ctx.invalidateQueries();
      return { ok: true, message: args.status === "active" ? "دوره فعال شد." : "دوره غیرفعال شد." };
    },
  }),

  requestEnrollment: defineAction({
    description: "دانشجو درخواست عضویت در دوره ثبت می‌کند.",
    request: z.object({ token: tokenField, courseId: z.number() }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      requireRole(user, ["student"]);
      const [course] = await db(ctx).select().from(schema.courses).where(eq(schema.courses.id, args.courseId));
      if (!course || course.status !== "active") throw new Error("این دوره فعال نیست.");
      const existing = await db(ctx)
        .select()
        .from(schema.enrollments)
        .where(eq(schema.enrollments.courseId, args.courseId));
      const mine = existing.find((e) => e.studentId === user.id);
      if (mine?.status === "approved") throw new Error("شما عضو این دوره هستید.");
      if (mine?.status === "pending") throw new Error("درخواست شما در انتظار بررسی است.");
      if (mine) {
        await db(ctx)
          .update(schema.enrollments)
          .set({ status: "pending", rejectReason: "", requestedAt: new Date(), decidedAt: null })
          .where(eq(schema.enrollments.id, mine.id));
      } else {
        await db(ctx).insert(schema.enrollments).values({ courseId: args.courseId, studentId: user.id });
      }
      await log(ctx, user, "عضویت", `درخواست عضویت در دوره «${course.title}» ثبت شد.`);
      ctx.invalidateQueries();
      return { ok: true, message: "درخواست عضویت ثبت شد و در انتظار تأیید استاد است." };
    },
  }),

  decideEnrollment: defineAction({
    description: "استاد درخواست عضویت دانشجو را تأیید یا رد می‌کند.",
    request: z.object({
      token: tokenField,
      id: z.number(),
      decision: z.enum(["approved", "rejected"]),
      reason: z.string().trim().max(300).default(""),
    }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      requireRole(user, ["professor"]);
      const [enrollment] = await db(ctx)
        .select()
        .from(schema.enrollments)
        .where(eq(schema.enrollments.id, args.id));
      if (!enrollment) throw new Error("درخواست یافت نشد.");
      const [course] = await db(ctx)
        .select()
        .from(schema.courses)
        .where(eq(schema.courses.id, enrollment.courseId));
      if (!course || course.ownerId !== user.id) throw new Error("این درخواست متعلق به دوره شما نیست.");
      if (enrollment.status !== "pending") throw new Error("این درخواست قبلاً تعیین تکلیف شده است.");
      await db(ctx)
        .update(schema.enrollments)
        .set({ status: args.decision, rejectReason: args.reason, decidedAt: new Date() })
        .where(eq(schema.enrollments.id, args.id));
      await log(
        ctx,
        user,
        "عضویت",
        `درخواست عضویت در دوره «${course.title}» ${args.decision === "approved" ? "تأیید" : "رد"} شد.`,
      );
      ctx.invalidateQueries();
      return { ok: true, message: args.decision === "approved" ? "عضویت تأیید شد." : "درخواست رد شد." };
    },
  }),

  saveMaterial: defineAction({
    description: "مطلب آموزشی دوره را منتشر یا به‌صورت پیش‌نویس ذخیره می‌کند.",
    request: z.object({
      token: tokenField,
      id: z.number().nullable().optional(),
      courseId: z.number(),
      title: z.string().trim().min(2, "عنوان مطلب را وارد کنید.").max(200),
      body: z.string().trim().max(20000).default(""),
      status: z.enum(["draft", "published"]),
      file: fileField,
    }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      requireRole(user, ["professor"]);
      const [course] = await db(ctx).select().from(schema.courses).where(eq(schema.courses.id, args.courseId));
      if (!course || course.ownerId !== user.id) throw new Error("این دوره متعلق به شما نیست.");
      const stored = await storeFile(ctx, args.file);
      if (args.id) {
        const [material] = await db(ctx)
          .select()
          .from(schema.materials)
          .where(eq(schema.materials.id, args.id));
        if (!material || material.courseId !== args.courseId) throw new Error("مطلب یافت نشد.");
        await db(ctx)
          .update(schema.materials)
          .set({
            title: args.title,
            body: args.body,
            status: args.status,
            ...(stored ?? {}),
          })
          .where(eq(schema.materials.id, args.id));
      } else {
        await db(ctx).insert(schema.materials).values({
          courseId: args.courseId,
          title: args.title,
          body: args.body,
          status: args.status,
          ...(stored ?? {}),
        });
      }
      await log(ctx, user, "مطلب آموزشی", `مطلب «${args.title}» در دوره «${course.title}» ذخیره شد.`);
      ctx.invalidateQueries();
      return { ok: true, message: args.status === "published" ? "مطلب منتشر شد." : "پیش‌نویس ذخیره شد." };
    },
  }),

  deleteMaterial: defineAction({
    description: "مطلب آموزشی را حذف می‌کند.",
    request: z.object({ token: tokenField, id: z.number() }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      const [material] = await db(ctx).select().from(schema.materials).where(eq(schema.materials.id, args.id));
      if (!material) throw new Error("مطلب یافت نشد.");
      const [course] = await db(ctx).select().from(schema.courses).where(eq(schema.courses.id, material.courseId));
      if (user.role !== "admin" && course?.ownerId !== user.id)
        throw new Error("برای حذف این مطلب مجوز ندارید.");
      if (material.fileKey) await ctx.blobs.delete(material.fileKey).catch(() => undefined);
      await db(ctx).delete(schema.materials).where(eq(schema.materials.id, args.id));
      await log(ctx, user, "مطلب آموزشی", `مطلب «${material.title}» حذف شد.`);
      ctx.invalidateQueries();
      return { ok: true, message: "مطلب حذف شد." };
    },
  }),

  saveResource: defineAction({
    description: "منبع جدید به کتابخانه مجازی ارسال می‌کند.",
    request: z.object({
      token: tokenField,
      title: z.string().trim().min(2, "عنوان منبع را وارد کنید.").max(200),
      description: z.string().trim().max(2000).default(""),
      category: z.string().trim().min(1).max(80).default("عمومی"),
      tags: z.string().trim().max(200).default(""),
      externalUrl: z.string().trim().max(500).default(""),
      file: fileField,
    }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      requireRole(user, ["student", "professor"]);
      if (args.externalUrl && !/^https?:\/\//i.test(args.externalUrl))
        throw new Error("نشانی منبع باید با http یا https شروع شود.");
      const stored = await storeFile(ctx, args.file);
      if (!stored && !args.externalUrl)
        throw new Error("فایل منبع یا نشانی اینترنتی آن را مشخص کنید.");
      const direct = (await getSetting(ctx, "directPublish", "0")) === "1";
      await db(ctx).insert(schema.resources).values({
        title: args.title,
        description: args.description,
        category: args.category,
        tags: args.tags,
        externalUrl: args.externalUrl,
        uploaderId: user.id,
        status: direct ? "active" : "pending",
        ...(stored ?? {}),
      });
      await log(ctx, user, "کتابخانه", `منبع «${args.title}» ارسال شد.`);
      ctx.invalidateQueries();
      return {
        ok: true,
        message: direct ? "منبع در کتابخانه منتشر شد." : "منبع ثبت شد و پس از بررسی مدیر منتشر می‌شود.",
      };
    },
  }),

  deleteResource: defineAction({
    description: "منبع کتابخانه را حذف می‌کند.",
    request: z.object({ token: tokenField, id: z.number() }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      const [resource] = await db(ctx).select().from(schema.resources).where(eq(schema.resources.id, args.id));
      if (!resource) throw new Error("منبع یافت نشد.");
      if (user.role !== "admin" && resource.uploaderId !== user.id)
        throw new Error("برای حذف این منبع مجوز ندارید.");
      if (resource.fileKey) await ctx.blobs.delete(resource.fileKey).catch(() => undefined);
      await db(ctx).delete(schema.resources).where(eq(schema.resources.id, args.id));
      await log(ctx, user, "کتابخانه", `منبع «${resource.title}» حذف شد.`);
      ctx.invalidateQueries();
      return { ok: true, message: "منبع حذف شد." };
    },
  }),

  moderateResource: defineAction({
    description: "مدیر منبع را تأیید، غیرفعال یا دوباره فعال می‌کند و سابقه نظارت ثبت می‌شود.",
    request: z.object({
      token: tokenField,
      id: z.number(),
      status: z.enum(["active", "inactive"]),
      reason: z.string().trim().max(300).default(""),
    }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      requireRole(user, ["admin"]);
      const [resource] = await db(ctx).select().from(schema.resources).where(eq(schema.resources.id, args.id));
      if (!resource) throw new Error("منبع یافت نشد.");
      await db(ctx).update(schema.resources).set({ status: args.status }).where(eq(schema.resources.id, args.id));
      await db(ctx).insert(schema.moderation).values({
        resourceId: args.id,
        adminId: user.id,
        result: args.status === "active" ? "تأیید و فعال‌سازی" : "غیرفعال‌سازی",
        reason: args.reason,
      });
      await log(
        ctx,
        user,
        "نظارت",
        `منبع «${resource.title}» ${args.status === "active" ? "تأیید" : "غیرفعال"} شد.${args.reason ? ` دلیل: ${args.reason}` : ""}`,
      );
      ctx.invalidateQueries();
      return { ok: true, message: args.status === "active" ? "منبع فعال شد." : "منبع غیرفعال شد." };
    },
  }),

  downloadFile: defineAction({
    description: "نشانی دریافت فایل مطلب یا منبع مجاز را برمی‌گرداند.",
    request: z.object({
      token: tokenField,
      kind: z.enum(["material", "resource"]),
      id: z.number(),
    }),
    response: z.object({ url: z.string(), fileName: z.string() }),
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      if (args.kind === "resource") {
        const [resource] = await db(ctx).select().from(schema.resources).where(eq(schema.resources.id, args.id));
        if (!resource?.fileKey) throw new Error("فایلی برای این منبع ثبت نشده است.");
        if (resource.status !== "active" && user.role !== "admin" && resource.uploaderId !== user.id)
          throw new Error("این منبع در دسترس نیست.");
        await db(ctx)
          .update(schema.resources)
          .set({ downloadCount: resource.downloadCount + 1 })
          .where(eq(schema.resources.id, args.id));
        ctx.invalidateQueries();
        return { url: await ctx.blobs.getUrl(resource.fileKey), fileName: resource.fileName ?? "resource" };
      }
      const [material] = await db(ctx).select().from(schema.materials).where(eq(schema.materials.id, args.id));
      if (!material?.fileKey) throw new Error("فایلی برای این مطلب ثبت نشده است.");
      const [course] = await db(ctx).select().from(schema.courses).where(eq(schema.courses.id, material.courseId));
      let allowed = user.role === "admin" || course?.ownerId === user.id;
      if (!allowed && material.status === "published") {
        const enrollments = await db(ctx)
          .select()
          .from(schema.enrollments)
          .where(eq(schema.enrollments.courseId, material.courseId));
        allowed = enrollments.some((e) => e.studentId === user.id && e.status === "approved");
      }
      if (!allowed) throw new Error("برای دریافت این فایل باید عضو دوره باشید.");
      return { url: await ctx.blobs.getUrl(material.fileKey), fileName: material.fileName ?? "material" };
    },
  }),

  saveExam: defineAction({
    description: "آزمون دوره را با سؤال‌های تستی و تشریحی تعریف یا ویرایش می‌کند.",
    request: z.object({
      token: tokenField,
      id: z.number().nullable().optional(),
      courseId: z.number(),
      title: z.string().trim().min(2, "عنوان آزمون را وارد کنید.").max(200),
      description: z.string().trim().max(2000).default(""),
      durationMin: z.number().int().min(1).max(600),
      startsAt: z.string().nullable().optional(),
      endsAt: z.string().nullable().optional(),
      status: z.enum(["draft", "published", "closed"]),
      questions: z
        .array(
          z.object({
            type: z.enum(["mcq", "descriptive"]),
            text: z.string().trim().min(2, "متن سؤال را وارد کنید.").max(2000),
            options: z.array(z.string().trim().max(500)).max(6).default([]),
            correctIndex: z.number().int().nullable().optional(),
            points: z.number().min(0.25).max(100),
          }),
        )
        .min(1, "دست‌کم یک سؤال تعریف کنید.")
        .max(100),
    }),
    response: z.object({ ok: z.boolean(), message: z.string(), id: z.number() }),
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      requireRole(user, ["professor"]);
      const [course] = await db(ctx).select().from(schema.courses).where(eq(schema.courses.id, args.courseId));
      if (!course || course.ownerId !== user.id) throw new Error("این دوره متعلق به شما نیست.");
      for (const q of args.questions) {
        if (q.type === "mcq") {
          const opts = q.options.filter(Boolean);
          if (opts.length < 2) throw new Error("سؤال تستی دست‌کم دو گزینه نیاز دارد.");
          if (q.correctIndex == null || q.correctIndex < 0 || q.correctIndex >= opts.length)
            throw new Error("گزینه درست سؤال تستی را مشخص کنید.");
        }
      }
      const startsAt = args.startsAt ? new Date(args.startsAt) : null;
      const endsAt = args.endsAt ? new Date(args.endsAt) : null;
      if (startsAt && endsAt && endsAt <= startsAt)
        throw new Error("زمان پایان آزمون باید بعد از زمان شروع باشد.");
      let examId = args.id ?? null;
      if (examId) {
        const [exam] = await db(ctx).select().from(schema.exams).where(eq(schema.exams.id, examId));
        if (!exam || exam.courseId !== args.courseId) throw new Error("آزمون یافت نشد.");
        const attempts = await db(ctx).select().from(schema.attempts).where(eq(schema.attempts.examId, examId));
        if (attempts.length) throw new Error("پس از شروع شرکت دانشجویان، آزمون قابل ویرایش نیست؛ آن را ببندید.");
        await db(ctx)
          .update(schema.exams)
          .set({
            title: args.title,
            description: args.description,
            durationMin: args.durationMin,
            startsAt,
            endsAt,
            status: args.status,
          })
          .where(eq(schema.exams.id, examId));
        await db(ctx).delete(schema.questions).where(eq(schema.questions.examId, examId));
      } else {
        const [exam] = await db(ctx)
          .insert(schema.exams)
          .values({
            courseId: args.courseId,
            title: args.title,
            description: args.description,
            durationMin: args.durationMin,
            startsAt,
            endsAt,
            status: args.status,
          })
          .returning();
        if (!exam) throw new Error("ساخت آزمون انجام نشد.");
        examId = exam.id;
      }
      for (const q of args.questions) {
        await db(ctx).insert(schema.questions).values({
          examId,
          type: q.type,
          text: q.text,
          optionsJson: JSON.stringify(q.type === "mcq" ? q.options.filter(Boolean) : []),
          correctIndex: q.type === "mcq" ? (q.correctIndex ?? null) : null,
          points: q.points,
        });
      }
      await log(ctx, user, "آزمون", `آزمون «${args.title}» در دوره «${course.title}» ذخیره شد.`);
      ctx.invalidateQueries();
      return { ok: true, message: "آزمون ذخیره شد.", id: examId };
    },
  }),

  deleteExam: defineAction({
    description: "آزمون بدون شرکت‌کننده را حذف یا آزمون دارای سابقه را می‌بندد.",
    request: z.object({ token: tokenField, id: z.number() }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      const [exam] = await db(ctx).select().from(schema.exams).where(eq(schema.exams.id, args.id));
      if (!exam) throw new Error("آزمون یافت نشد.");
      const [course] = await db(ctx).select().from(schema.courses).where(eq(schema.courses.id, exam.courseId));
      if (user.role !== "admin" && course?.ownerId !== user.id)
        throw new Error("برای این عملیات مجوز ندارید.");
      const attempts = await db(ctx).select().from(schema.attempts).where(eq(schema.attempts.examId, args.id));
      if (attempts.length) {
        await db(ctx).update(schema.exams).set({ status: "closed" }).where(eq(schema.exams.id, args.id));
        await log(ctx, user, "آزمون", `آزمون «${exam.title}» بسته شد.`);
        ctx.invalidateQueries();
        return { ok: true, message: "آزمون دارای سابقه شرکت است و بسته شد." };
      }
      await db(ctx).delete(schema.questions).where(eq(schema.questions.examId, args.id));
      await db(ctx).delete(schema.exams).where(eq(schema.exams.id, args.id));
      await log(ctx, user, "آزمون", `آزمون «${exam.title}» حذف شد.`);
      ctx.invalidateQueries();
      return { ok: true, message: "آزمون حذف شد." };
    },
  }),

  startAttempt: defineAction({
    description: "شرکت دانشجو در آزمون را با بررسی عضویت و زمان‌بندی آغاز می‌کند.",
    request: z.object({ token: tokenField, examId: z.number() }),
    response: z.object({ ok: z.boolean(), message: z.string(), attemptId: z.number() }),
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      requireRole(user, ["student"]);
      const [exam] = await db(ctx).select().from(schema.exams).where(eq(schema.exams.id, args.examId));
      if (!exam || exam.status !== "published") throw new Error("این آزمون در دسترس نیست.");
      const enrollments = await db(ctx)
        .select()
        .from(schema.enrollments)
        .where(eq(schema.enrollments.courseId, exam.courseId));
      if (!enrollments.some((e) => e.studentId === user.id && e.status === "approved"))
        throw new Error("برای شرکت در آزمون باید عضو تأییدشده دوره باشید.");
      const now = Date.now();
      if (exam.startsAt && now < exam.startsAt.getTime())
        throw new Error("زمان شروع آزمون هنوز نرسیده است.");
      if (exam.endsAt && now > exam.endsAt.getTime()) throw new Error("مهلت شرکت در آزمون تمام شده است.");
      const attempts = await db(ctx).select().from(schema.attempts).where(eq(schema.attempts.examId, args.examId));
      const mine = attempts.find((a) => a.studentId === user.id);
      if (mine?.status === "in_progress")
        return { ok: true, message: "شرکت شما ادامه پیدا می‌کند.", attemptId: mine.id };
      if (mine) throw new Error("شما قبلاً در این آزمون شرکت کرده‌اید.");
      const questions = await db(ctx).select().from(schema.questions).where(eq(schema.questions.examId, args.examId));
      const [attempt] = await db(ctx)
        .insert(schema.attempts)
        .values({
          examId: args.examId,
          studentId: user.id,
          maxScore: questions.reduce((sum, q) => sum + q.points, 0),
        })
        .returning();
      if (!attempt) throw new Error("شروع آزمون انجام نشد.");
      await log(ctx, user, "آزمون", `شرکت در آزمون «${exam.title}» آغاز شد.`);
      ctx.invalidateQueries();
      return { ok: true, message: "آزمون آغاز شد.", attemptId: attempt.id };
    },
  }),

  saveAnswer: defineAction({
    description: "پاسخ دانشجو را در حین آزمون ذخیره می‌کند.",
    request: z.object({
      token: tokenField,
      attemptId: z.number(),
      questionId: z.number(),
      selectedIndex: z.number().int().nullable().optional(),
      text: z.string().max(10000).default(""),
    }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      const [attempt] = await db(ctx).select().from(schema.attempts).where(eq(schema.attempts.id, args.attemptId));
      if (!attempt || attempt.studentId !== user.id || attempt.status !== "in_progress")
        throw new Error("این پاسخ‌نامه قابل ویرایش نیست.");
      const existing = await db(ctx)
        .select()
        .from(schema.answers)
        .where(eq(schema.answers.attemptId, args.attemptId));
      const found = existing.find((a) => a.questionId === args.questionId);
      if (found) {
        await db(ctx)
          .update(schema.answers)
          .set({ selectedIndex: args.selectedIndex ?? null, text: args.text })
          .where(eq(schema.answers.id, found.id));
      } else {
        await db(ctx).insert(schema.answers).values({
          attemptId: args.attemptId,
          questionId: args.questionId,
          selectedIndex: args.selectedIndex ?? null,
          text: args.text,
        });
      }
      ctx.invalidateQueries();
      return { ok: true, message: "پاسخ ذخیره شد." };
    },
  }),

  submitAttempt: defineAction({
    description: "آزمون را تحویل می‌دهد و سؤال‌های تستی را خودکار تصحیح می‌کند.",
    request: z.object({ token: tokenField, attemptId: z.number() }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      const [attempt] = await db(ctx).select().from(schema.attempts).where(eq(schema.attempts.id, args.attemptId));
      if (!attempt || attempt.studentId !== user.id) throw new Error("پاسخ‌نامه یافت نشد.");
      if (attempt.status !== "in_progress") throw new Error("این آزمون قبلاً تحویل داده شده است.");
      const questions = await db(ctx)
        .select()
        .from(schema.questions)
        .where(eq(schema.questions.examId, attempt.examId));
      const answers = await db(ctx)
        .select()
        .from(schema.answers)
        .where(eq(schema.answers.attemptId, args.attemptId));
      let mcqScore = 0;
      let hasDescriptive = false;
      for (const q of questions) {
        const answer = answers.find((a) => a.questionId === q.id);
        if (q.type === "mcq") {
          const score = answer?.selectedIndex === q.correctIndex ? q.points : 0;
          mcqScore += score;
          if (answer)
            await db(ctx).update(schema.answers).set({ score }).where(eq(schema.answers.id, answer.id));
        } else {
          hasDescriptive = true;
        }
      }
      await db(ctx)
        .update(schema.attempts)
        .set({
          submittedAt: new Date(),
          mcqScore,
          totalScore: hasDescriptive ? null : mcqScore,
          status: hasDescriptive ? "awaiting_grading" : "graded",
        })
        .where(eq(schema.attempts.id, args.attemptId));
      const [exam] = await db(ctx).select().from(schema.exams).where(eq(schema.exams.id, attempt.examId));
      await log(ctx, user, "آزمون", `آزمون «${exam?.title ?? ""}» تحویل داده شد.`);
      ctx.invalidateQueries();
      return {
        ok: true,
        message: hasDescriptive
          ? "آزمون تحویل داده شد و در انتظار تصحیح سؤال‌های تشریحی است."
          : "آزمون تحویل داده شد و نتیجه ثبت شد.",
      };
    },
  }),

  gradeAttempt: defineAction({
    description: "استاد نمره سؤال‌های تشریحی را ثبت و نتیجه نهایی را اعلام می‌کند.",
    request: z.object({
      token: tokenField,
      attemptId: z.number(),
      scores: z.array(z.object({ questionId: z.number(), score: z.number().min(0).max(100) })),
    }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      requireRole(user, ["professor"]);
      const [attempt] = await db(ctx).select().from(schema.attempts).where(eq(schema.attempts.id, args.attemptId));
      if (!attempt || attempt.status !== "awaiting_grading")
        throw new Error("این پاسخ‌نامه در انتظار تصحیح نیست.");
      const [exam] = await db(ctx).select().from(schema.exams).where(eq(schema.exams.id, attempt.examId));
      const [course] = exam
        ? await db(ctx).select().from(schema.courses).where(eq(schema.courses.id, exam.courseId))
        : [undefined];
      if (!course || course.ownerId !== user.id) throw new Error("این آزمون متعلق به دوره شما نیست.");
      const questions = await db(ctx)
        .select()
        .from(schema.questions)
        .where(eq(schema.questions.examId, attempt.examId));
      const answers = await db(ctx)
        .select()
        .from(schema.answers)
        .where(eq(schema.answers.attemptId, args.attemptId));
      let descriptiveScore = 0;
      for (const q of questions.filter((item) => item.type === "descriptive")) {
        const given = args.scores.find((s) => s.questionId === q.id);
        if (!given) throw new Error("برای همه سؤال‌های تشریحی نمره ثبت کنید.");
        if (given.score > q.points)
          throw new Error(`نمره سؤال نمی‌تواند بیشتر از ${q.points} باشد.`);
        descriptiveScore += given.score;
        const answer = answers.find((a) => a.questionId === q.id);
        if (answer)
          await db(ctx).update(schema.answers).set({ score: given.score }).where(eq(schema.answers.id, answer.id));
        else
          await db(ctx).insert(schema.answers).values({
            attemptId: args.attemptId,
            questionId: q.id,
            text: "",
            score: given.score,
          });
      }
      await db(ctx)
        .update(schema.attempts)
        .set({ totalScore: (attempt.mcqScore ?? 0) + descriptiveScore, status: "graded" })
        .where(eq(schema.attempts.id, args.attemptId));
      await log(ctx, user, "آزمون", `تصحیح آزمون «${exam?.title ?? ""}» کامل و نتیجه اعلام شد.`);
      ctx.invalidateQueries();
      return { ok: true, message: "نمره ثبت و نتیجه نهایی اعلام شد." };
    },
  }),

  adminSetUserStatus: defineAction({
    description: "مدیر وضعیت حساب کاربر یا درخواست ثبت‌نام را تغییر می‌دهد.",
    request: z.object({
      token: tokenField,
      userId: z.number(),
      status: z.enum(["active", "inactive", "pending", "rejected"]),
    }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      requireRole(user, ["admin"]);
      if (args.userId === user.id) throw new Error("نمی‌توانید وضعیت حساب خودتان را تغییر دهید.");
      const [target] = await db(ctx).select().from(schema.users).where(eq(schema.users.id, args.userId));
      if (!target) throw new Error("کاربر یافت نشد.");
      await db(ctx).update(schema.users).set({ status: args.status }).where(eq(schema.users.id, args.userId));
      if (args.status !== "active")
        await db(ctx).delete(schema.sessions).where(eq(schema.sessions.userId, args.userId));
      await log(ctx, user, "مدیریت کاربران", `وضعیت حساب ${target.fullName} به «${args.status}» تغییر کرد.`);
      ctx.invalidateQueries();
      return { ok: true, message: "وضعیت حساب به‌روز شد." };
    },
  }),

  saveSettings: defineAction({
    description: "مدیر سیاست‌های ثبت‌نام و انتشار منابع را تنظیم می‌کند.",
    request: z.object({
      token: tokenField,
      registrationApproval: z.boolean(),
      directPublish: z.boolean(),
    }),
    response: ok,
    async handler(ctx, args) {
      const user = await requireUser(ctx, args.token);
      requireRole(user, ["admin"]);
      await setSetting(ctx, "registrationApproval", args.registrationApproval ? "1" : "0");
      await setSetting(ctx, "directPublish", args.directPublish ? "1" : "0");
      await log(ctx, user, "تنظیمات", "سیاست‌های سامانه به‌روز شد.");
      ctx.invalidateQueries();
      return { ok: true, message: "تنظیمات ذخیره شد." };
    },
  }),
} satisfies ActionsModule;

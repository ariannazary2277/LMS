import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim, fileToBase64 } from "@hatch/space-sdk/client";
import {
  BookOpen, BookMarked, ClipboardList, Download, FileText, GraduationCap,
  LayoutDashboard, Library, LogOut, Pencil, Plus, Search, Settings, ShieldCheck,
  Timer, Trash2, Upload, UserRound, Users, X, Check, Clock3, ExternalLink,
} from "lucide-react";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";

const FIELDS = actionFields<typeof Actions>();

type State = ApiResponse<typeof api, "getState">;
type Me = NonNullable<State["user"]>;
type FullUser = State["users"][number];

interface Course { id: number; title: string; description: string; schedule: string; ownerId: number; status: string; createdAt: string }
interface Enrollment { id: number; courseId: number; studentId: number; status: string; rejectReason: string; requestedAt: string }
interface Material { id: number; courseId: number; title: string; body: string; status: string; fileName: string | null; fileSize: number | null; createdAt: string }
interface Resource { id: number; title: string; description: string; category: string; tags: string; uploaderId: number; status: string; fileName: string | null; fileSize: number | null; externalUrl: string; downloadCount: number; createdAt: string }
interface Exam { id: number; courseId: number; title: string; description: string; durationMin: number; startsAt: string | null; endsAt: string | null; status: string }
interface Question { id: number; examId: number; type: string; text: string; options: string[]; correctIndex: number | null; points: number }
interface Attempt { id: number; examId: number; studentId: number; startedAt: string; submittedAt: string | null; status: string; mcqScore: number | null; totalScore: number | null; maxScore: number }
interface Answer { id: number; attemptId: number; questionId: number; selectedIndex: number | null; text: string; score: number | null }
interface LogRow { id: number; actorName: string; type: string; details: string; createdAt: string }

const fa = (n: number) => n.toLocaleString("fa-IR");
const fmtDate = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso)) : "—";
const roleLabel = (r: string) => (r === "student" ? "دانشجو" : r === "professor" ? "استاد" : "مدیر سامانه");
const statusLabel = (s: string) =>
  ({ active: "فعال", inactive: "غیرفعال", pending: "در انتظار بررسی", rejected: "ردشده", approved: "تأییدشده", draft: "پیش‌نویس", published: "منتشرشده", closed: "بسته", in_progress: "در حال برگزاری", awaiting_grading: "در انتظار تصحیح", graded: "نتیجه اعلام‌شده" })[s] ?? s;
const fileSize = (n: number | null) => (n == null ? "" : n > 1048576 ? `${fa(Math.round((n / 1048576) * 10) / 10)} مگابایت` : `${fa(Math.max(1, Math.round(n / 1024)))} کیلوبایت`);

const inputCls = "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-base text-[var(--text)] outline-none focus:border-[var(--accent2)]";
const btnCls = "inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2 font-semibold text-[var(--on-accent)] disabled:opacity-50";
const ghostCls = "inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--text)] disabled:opacity-50";
const cardCls = "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-[var(--dim)]">{label}</span>
      {children}
    </label>
  );
}

function Badge({ children, tone = "dim" }: { children: ReactNode; tone?: "dim" | "ok" | "warn" | "danger" }) {
  const colors = {
    dim: "bg-[var(--surface2)] text-[var(--dim)]",
    ok: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    warn: "bg-amber-500/15 text-[var(--warn)]",
    danger: "bg-red-500/15 text-[var(--danger)]",
  }[tone];
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-semibold ${colors}`}>{children}</span>;
}

function statusTone(s: string): "ok" | "warn" | "danger" | "dim" {
  if (["active", "approved", "published", "graded"].includes(s)) return "ok";
  if (["pending", "awaiting_grading", "in_progress", "draft"].includes(s)) return "warn";
  if (["inactive", "rejected", "closed"].includes(s)) return "danger";
  return "dim";
}

function Empty({ text }: { text: string }) {
  return <div className="rounded-2xl border border-dashed border-[var(--border)] p-8 text-center text-[var(--dim)]">{text}</div>;
}

type View = "dashboard" | "courses" | "library" | "exams" | "requests" | "admin" | "profile";

export function App() {
  const queryClient = useQueryClient();
  const [token, setToken] = useState<string>(() => localStorage.getItem("lms-token") ?? "");
  const [view, setView] = useState<View>("dashboard");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [selectedCourse, setSelectedCourse] = useState<number | null>(null);
  const [activeAttempt, setActiveAttempt] = useState<number | null>(null);

  const state = useQuery({
    queryKey: ["lms-state", token],
    queryFn: () => api.getState({ token: token || undefined }),
  });
  const data = state.data;
  const me = data?.user ?? null;

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["lms-state"] });

  async function act<T extends { message: string }>(fn: () => Promise<T>): Promise<T | null> {
    setBusy(true);
    try {
      const result = await fn();
      setNotice(result.message);
      await invalidate();
      return result;
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "عملیات انجام نشد؛ دوباره تلاش کنید.");
      return null;
    } finally {
      setBusy(false);
    }
  }

  function saveToken(t: string | null) {
    if (t) localStorage.setItem("lms-token", t);
    else localStorage.removeItem("lms-token");
    setToken(t ?? "");
    setView("dashboard");
  }

  if (state.isPending) {
    return (
      <div dir="rtl" className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-[var(--dim)]">
        در حال بارگذاری سامانه…
      </div>
    );
  }
  if (state.error || !data) {
    return (
      <div dir="rtl" className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[var(--bg)] p-6 text-center text-[var(--text)]">
        <p>بارگذاری سامانه انجام نشد.</p>
        <button type="button" className={btnCls} onClick={() => state.refetch()}>تلاش دوباره</button>
      </div>
    );
  }

  if (!me) {
    return (
      <AuthScreen
        needsSetup={data.needsSetup}
        registrationApproval={data.settings.registrationApproval}
        busy={busy}
        notice={notice}
        setNotice={setNotice}
        act={act}
        saveToken={saveToken}
      />
    );
  }

  const courses = data.courses as unknown as Course[];
  const enrollments = data.enrollments as unknown as Enrollment[];
  const materials = data.materials as unknown as Material[];
  const resources = data.resources as unknown as Resource[];
  const exams = data.exams as unknown as Exam[];
  const questions = data.questions as unknown as Question[];
  const attempts = data.attempts as unknown as Attempt[];
  const answers = data.answers as unknown as Answer[];
  const logs = data.logs as unknown as LogRow[];
  const nameOf = (id: number) => data.directory.find((u) => u.id === id)?.fullName ?? "کاربر";
  const courseOf = (id: number) => courses.find((c) => c.id === id);
  const pendingRequests = enrollments.filter(
    (e) => e.status === "pending" && courses.some((c) => c.id === e.courseId && c.ownerId === me.id),
  );

  const nav: { key: View; label: string; icon: ReactNode; badge?: number }[] = [
    { key: "dashboard", label: "داشبورد", icon: <LayoutDashboard size={20} /> },
    { key: "courses", label: "دوره‌ها", icon: <BookOpen size={20} /> },
    { key: "library", label: "کتابخانه", icon: <Library size={20} /> },
    { key: "exams", label: "آزمون‌ها", icon: <ClipboardList size={20} /> },
    ...(me.role === "professor"
      ? [{ key: "requests" as View, label: "درخواست‌های عضویت", icon: <Users size={20} />, badge: pendingRequests.length }]
      : []),
    ...(me.role === "admin"
      ? [{ key: "admin" as View, label: "مدیریت سامانه", icon: <ShieldCheck size={20} /> }]
      : []),
    { key: "profile", label: "پروفایل", icon: <UserRound size={20} /> },
  ];

  const ctx: Ctx = {
    token, me, data, courses, enrollments, materials, resources, exams, questions,
    attempts, answers, logs, nameOf, courseOf, act, busy, setView, setSelectedCourse,
    selectedCourse, setActiveAttempt, activeAttempt,
  };

  return (
    <div dir="rtl" className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <div className="mx-auto flex max-w-6xl gap-6 px-4 pb-28 pt-4 md:pb-10">
        <aside className="sticky top-4 hidden h-fit w-60 shrink-0 md:block">
          <div className={cardCls}>
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--accent)] font-bold text-[var(--on-accent)]">
                {me.fullName.slice(0, 1)}
              </span>
              <div className="min-w-0">
                <p className="truncate font-bold">{me.fullName}</p>
                <p className="text-sm text-[var(--dim)]">{roleLabel(me.role)}{me.code ? ` · ${me.code}` : ""}</p>
              </div>
            </div>
            <nav className="mt-5 space-y-1" aria-label="بخش‌های سامانه">
              {nav.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setView(item.key)}
                  className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-right font-medium ${view === item.key ? "bg-[var(--accent)] text-[var(--on-accent)]" : "text-[var(--text)] hover:bg-[var(--surface2)]"}`}
                >
                  {item.icon}
                  <span className="flex-1">{item.label}</span>
                  {item.badge ? <Badge tone="warn">{fa(item.badge)}</Badge> : null}
                </button>
              ))}
            </nav>
            <button
              type="button"
              className="mt-4 flex w-full items-center gap-3 rounded-xl px-3 py-2.5 font-medium text-[var(--danger)] hover:bg-[var(--surface2)]"
              onClick={async () => { await act(() => api.logout({ token })); saveToken(null); }}
            >
              <LogOut size={20} /> خروج
            </button>
          </div>
        </aside>

        <main className="min-w-0 flex-1">
          <header className="mb-4 flex items-center justify-between gap-3 md:hidden">
            <div>
              <p className="font-bold">{me.fullName}</p>
              <p className="text-sm text-[var(--dim)]">{roleLabel(me.role)}</p>
            </div>
            <button
              type="button"
              aria-label="خروج از سامانه"
              className={ghostCls}
              onClick={async () => { await act(() => api.logout({ token })); saveToken(null); }}
            >
              <LogOut size={18} /> خروج
            </button>
          </header>

          {notice && (
            <div role="status" className="mb-4 flex items-start justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
              <p>{notice}</p>
              <button type="button" aria-label="بستن پیام" onClick={() => setNotice("")}><X size={18} /></button>
            </div>
          )}

          {view === "dashboard" && <Dashboard ctx={ctx} />}
          {view === "courses" && <Courses ctx={ctx} />}
          {view === "library" && <LibraryView ctx={ctx} />}
          {view === "exams" && <Exams ctx={ctx} />}
          {view === "requests" && <Requests ctx={ctx} />}
          {view === "admin" && <Admin ctx={ctx} />}
          {view === "profile" && <Profile ctx={ctx} />}
        </main>
      </div>

      <nav aria-label="بخش‌های سامانه" className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--border)] bg-[var(--surface)] pb-safe md:hidden">
        <div className="flex">
          {nav.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setView(item.key)}
              className={`relative flex flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-medium ${view === item.key ? "text-[var(--accent2)]" : "text-[var(--dim)]"}`}
            >
              {item.icon}
              <span className="max-w-full truncate">{item.label}</span>
              {item.badge ? (
                <span className="absolute right-1/2 top-1 translate-x-5 rounded-full bg-[var(--warn)] px-1.5 text-[10px] font-bold text-white">{fa(item.badge)}</span>
              ) : null}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

interface Ctx {
  token: string;
  me: Me;
  data: State;
  courses: Course[];
  enrollments: Enrollment[];
  materials: Material[];
  resources: Resource[];
  exams: Exam[];
  questions: Question[];
  attempts: Attempt[];
  answers: Answer[];
  logs: LogRow[];
  nameOf: (id: number) => string;
  courseOf: (id: number) => Course | undefined;
  act: <T extends { message: string }>(fn: () => Promise<T>) => Promise<T | null>;
  busy: boolean;
  setView: (v: View) => void;
  setSelectedCourse: (id: number | null) => void;
  selectedCourse: number | null;
  setActiveAttempt: (id: number | null) => void;
  activeAttempt: number | null;
}

async function readFile(file: File | null) {
  if (!file) return null;
  const { dataBase64, mimeType } = await fileToBase64(file);
  return { dataBase64, fileName: file.name, fileType: mimeType || file.type };
}

async function download(ctx: Ctx, kind: "material" | "resource", id: number) {
  const result = await ctx.act(async () => {
    const r = await api.downloadFile({ token: ctx.token, kind, id });
    return { ...r, message: "دریافت فایل آغاز شد." };
  });
  if (result) window.open(result.url, "_blank");
}

function AuthScreen(props: {
  needsSetup: boolean;
  registrationApproval: boolean;
  busy: boolean;
  notice: string;
  setNotice: (s: string) => void;
  act: Ctx["act"];
  saveToken: (t: string | null) => void;
}) {
  const [tab, setTab] = useState<"login" | "register" | "recovery">(props.needsSetup ? "register" : "login");
  const [role, setRole] = useState<"student" | "professor">("student");
  const [form, setForm] = useState({ fullName: "", username: "", email: "", password: "", code: "" });
  const [identifier, setIdentifier] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [sentCode, setSentCode] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm({ ...form, [k]: e.target.value });

  return (
    <div dir="rtl" className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--bg)" />
      <main className="mx-auto grid max-w-5xl gap-8 px-4 pb-32 pt-10 md:grid-cols-2 md:items-center md:py-20">
        <section>
          <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent)] text-[var(--on-accent)]">
            <GraduationCap size={30} />
          </span>
          <h1 className="mt-5 text-2xl font-extrabold leading-snug md:text-3xl">سامانه آموزش و کتابخانه مجازی دانشگاه</h1>
          <p className="mt-3 leading-8 text-[var(--dim)]">
            دوره‌های آموزشی، مطالب درسی، کتابخانه مجازی و آزمون‌ها در یک سامانه؛ برای دانشجو، استاد و مدیر.
          </p>
          <ul className="mt-6 hidden space-y-3 text-[var(--dim)] md:block">
            <li className="flex gap-2"><BookOpen size={20} className="text-[var(--accent2)]" /> عضویت در دوره با تأیید استاد و دسترسی به مطالب آن</li>
            <li className="flex gap-2"><Library size={20} className="text-[var(--accent2)]" /> ارسال و دریافت منبع علمی توسط دانشجو و استاد</li>
            <li className="flex gap-2"><ClipboardList size={20} className="text-[var(--accent2)]" /> آزمون زمان‌دار با تصحیح خودکار سؤال‌های تستی</li>
          </ul>
        </section>

        <section className={cardCls + " p-6"}>
          {props.needsSetup ? (
            <>
              <h2 className="text-xl font-bold">راه‌اندازی سامانه</h2>
              <p className="mt-2 text-sm leading-7 text-[var(--dim)]">
                هنوز مدیر سامانه ساخته نشده است. اولین حساب، حساب مدیر خواهد بود؛ بعد از آن دانشجویان و استادان می‌توانند ثبت‌نام کنند.
              </p>
            </>
          ) : (
            <div className="mb-5 grid grid-cols-3 gap-1 rounded-xl bg-[var(--surface2)] p-1" role="tablist" aria-label="ورود و ثبت‌نام">
              {([["login", "ورود"], ["register", "ثبت‌نام"], ["recovery", "بازیابی رمز"]] as const).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={tab === key}
                  onClick={() => setTab(key)}
                  className={`rounded-lg py-2 font-semibold ${tab === key ? "bg-[var(--surface)] shadow-sm" : "text-[var(--dim)]"}`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}

          {props.notice && (
            <div role="status" className="mb-4 flex items-start justify-between gap-3 rounded-xl bg-[var(--surface2)] px-3 py-2 text-sm">
              <p>{props.notice}</p>
              <button type="button" aria-label="بستن پیام" onClick={() => props.setNotice("")}><X size={16} /></button>
            </div>
          )}

          {(props.needsSetup || tab === "register") && (
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                if (props.needsSetup) {
                  const r = await props.act(() => api.setupAdmin(form));
                  if (r) props.saveToken(r.token);
                } else {
                  const r = await props.act(() => api.register({ ...form, role }));
                  if (r?.token) props.saveToken(r.token);
                  else if (r) setTab("login");
                }
              }}
            >
              {!props.needsSetup && (
                <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="نوع حساب">
                  {([["student", "دانشجو"], ["professor", "استاد"]] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      role="radio"
                      aria-checked={role === key}
                      onClick={() => setRole(key)}
                      className={`rounded-xl border py-2.5 font-semibold ${role === key ? "border-[var(--accent2)] bg-emerald-500/10" : "border-[var(--border)] text-[var(--dim)]"}`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              <Field label="نام کامل"><input {...FIELDS.register.fullName} aria-label="نام کامل" className={inputCls} value={form.fullName} onChange={set("fullName")} required /></Field>
              <Field label="نام کاربری"><input {...FIELDS.register.username} aria-label="نام کاربری" dir="ltr" className={inputCls + " text-left"} value={form.username} onChange={set("username")} required autoComplete="username" /></Field>
              <Field label="ایمیل"><input {...FIELDS.register.email} aria-label="ایمیل" dir="ltr" type="email" className={inputCls + " text-left"} value={form.email} onChange={set("email")} required autoComplete="email" /></Field>
              {!props.needsSetup && (
                <Field label={role === "student" ? "شماره دانشجویی" : "کد استادی"}>
                  <input {...FIELDS.register.code} aria-label={role === "student" ? "شماره دانشجویی" : "کد استادی"} className={inputCls} value={form.code} onChange={set("code")} />
                </Field>
              )}
              <Field label="رمز عبور دلخواه"><input {...FIELDS.register.password} aria-label="رمز عبور" type="password" className={inputCls} value={form.password} onChange={set("password")} required autoComplete="new-password" /></Field>
              {props.registrationApproval && !props.needsSetup && (
                <p className="text-sm text-[var(--warn)]">ثبت‌نام پس از تأیید مدیر فعال می‌شود.</p>
              )}
              <button type="submit" disabled={props.busy} className={btnCls + " w-full"}>
                {props.needsSetup ? "ساخت حساب مدیر" : "ثبت‌نام"}
              </button>
            </form>
          )}

          {!props.needsSetup && tab === "login" && (
            <form
              className="space-y-3"
              onSubmit={async (e) => {
                e.preventDefault();
                const r = await props.act(() => api.login({ username: form.username, password: form.password }));
                if (r) props.saveToken(r.token);
              }}
            >
              <Field label="نام کاربری"><input {...FIELDS.login.username} aria-label="نام کاربری" dir="ltr" className={inputCls + " text-left"} value={form.username} onChange={set("username")} required autoComplete="username" /></Field>
              <Field label="رمز عبور"><input {...FIELDS.login.password} aria-label="رمز عبور" type="password" className={inputCls} value={form.password} onChange={set("password")} required autoComplete="current-password" /></Field>
              <button type="submit" disabled={props.busy} className={btnCls + " w-full"}>ورود به سامانه</button>
            </form>
          )}

          {!props.needsSetup && tab === "recovery" && (
            <div className="space-y-3">
              <Field label="نام کاربری یا ایمیل">
                <input {...FIELDS.requestRecovery.identifier} aria-label="نام کاربری یا ایمیل" className={inputCls} value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
              </Field>
              <button
                type="button"
                disabled={props.busy || !identifier.trim()}
                className={ghostCls + " w-full"}
                onClick={async () => {
                  const r = await props.act(() => api.requestRecovery({ identifier }));
                  if (r) setSentCode(r.code);
                }}
              >
                صدور کد بازیابی
              </button>
              {sentCode && (
                <p className="rounded-xl bg-[var(--surface2)] px-3 py-2 text-sm leading-7">
                  کد بازیابی شما: <strong dir="ltr">{sentCode}</strong>
                  <br />سرویس ایمیل و پیامک به این نسخه متصل نیست، پس کد همین‌جا نمایش داده می‌شود.
                </p>
              )}
              <Field label="کد بازیابی">
                <input {...FIELDS.resetPassword.code} aria-label="کد بازیابی" dir="ltr" inputMode="numeric" className={inputCls + " text-left"} value={recoveryCode} onChange={(e) => setRecoveryCode(e.target.value)} />
              </Field>
              <Field label="رمز عبور جدید">
                <input {...FIELDS.resetPassword.newPassword} aria-label="رمز عبور جدید" type="password" className={inputCls} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
              </Field>
              <button
                type="button"
                disabled={props.busy}
                className={btnCls + " w-full"}
                onClick={async () => {
                  const r = await props.act(() =>
                    api.resetPassword({ identifier, code: recoveryCode, newPassword }),
                  );
                  if (r) { setTab("login"); setSentCode(null); }
                }}
              >
                تعیین رمز جدید
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

function Dashboard({ ctx }: { ctx: Ctx }) {
  const { me, courses, enrollments, resources, exams, attempts } = ctx;
  const myCourses = me.role === "professor"
    ? courses.filter((c) => c.ownerId === me.id)
    : courses.filter((c) => enrollments.some((e) => e.courseId === c.id && e.studentId === me.id && e.status === "approved"));
  const pending = enrollments.filter((e) => e.status === "pending" && courses.some((c) => c.id === e.courseId && c.ownerId === me.id));
  const awaiting = attempts.filter((a) => a.status === "awaiting_grading" && exams.some((e) => e.id === a.examId && ctx.courseOf(e.courseId)?.ownerId === me.id));
  const stats: { label: string; value: number; view: View }[] = me.role === "admin"
    ? [
        { label: "کاربران", value: ctx.data.users.length, view: "admin" },
        { label: "دوره‌ها", value: courses.length, view: "courses" },
        { label: "منابع کتابخانه", value: resources.length, view: "library" },
        { label: "منابع در انتظار بررسی", value: resources.filter((r) => r.status === "pending").length, view: "admin" },
      ]
    : [
        { label: me.role === "professor" ? "دوره‌های من" : "دوره‌های عضو", value: myCourses.length, view: "courses" },
        { label: "منابع فعال کتابخانه", value: resources.filter((r) => r.status === "active").length, view: "library" },
        { label: "آزمون‌ها", value: exams.length, view: "exams" },
        me.role === "professor"
          ? { label: "درخواست‌های در انتظار", value: pending.length + awaiting.length, view: "requests" }
          : { label: "آزمون‌های شرکت‌شده", value: attempts.filter((a) => a.studentId === me.id && a.status !== "in_progress").length, view: "exams" },
      ];

  return (
    <div className="space-y-6">
      <section>
        <h1 className="text-2xl font-extrabold">سلام، {me.fullName}</h1>
        <p className="mt-1 text-[var(--dim)]">داشبورد {roleLabel(me.role)} · {fmtDate(new Date().toISOString())}</p>
      </section>
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="خلاصه">
        {stats.map((s) => (
          <button key={s.label} type="button" onClick={() => ctx.setView(s.view)} className={cardCls + " text-right"}>
            <span className="block text-3xl font-extrabold">{fa(s.value)}</span>
            <span className="mt-1 block text-sm text-[var(--dim)]">{s.label}</span>
          </button>
        ))}
      </section>

      {me.role === "professor" && (pending.length > 0 || awaiting.length > 0) && (
        <section className={cardCls}>
          <h2 className="font-bold">کارهای در انتظار شما</h2>
          <ul className="mt-3 space-y-2 text-[var(--dim)]">
            {pending.length > 0 && <li>{fa(pending.length)} درخواست عضویت در دوره‌های شما در انتظار بررسی است.</li>}
            {awaiting.length > 0 && <li>{fa(awaiting.length)} پاسخ‌نامه تشریحی در انتظار تصحیح است.</li>}
          </ul>
          <div className="mt-4 flex flex-wrap gap-2">
            {pending.length > 0 && <button type="button" className={btnCls} onClick={() => ctx.setView("requests")}>بررسی درخواست‌ها</button>}
            {awaiting.length > 0 && <button type="button" className={ghostCls} onClick={() => ctx.setView("exams")}>تصحیح آزمون‌ها</button>}
          </div>
        </section>
      )}

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">{me.role === "admin" ? "آخرین دوره‌ها" : "دوره‌های من"}</h2>
          <button type="button" className="font-semibold text-[var(--accent2)]" onClick={() => ctx.setView("courses")}>همه دوره‌ها</button>
        </div>
        {(me.role === "admin" ? courses.slice(0, 4) : myCourses.slice(0, 4)).length === 0 ? (
          <Empty text={me.role === "professor" ? "هنوز دوره‌ای نساخته‌اید؛ از بخش دوره‌ها اولین دوره را ایجاد کنید." : me.role === "student" ? "هنوز عضو دوره‌ای نیستید؛ از بخش دوره‌ها درخواست عضویت بفرستید." : "هنوز دوره‌ای در سامانه نیست."} />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {(me.role === "admin" ? courses.slice(0, 4) : myCourses.slice(0, 4)).map((c) => (
              <CourseCard key={c.id} ctx={ctx} course={c} />
            ))}
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">تازه‌های کتابخانه</h2>
          <button type="button" className="font-semibold text-[var(--accent2)]" onClick={() => ctx.setView("library")}>کتابخانه</button>
        </div>
        {resources.filter((r) => r.status === "active").length === 0 ? (
          <Empty text="هنوز منبعی در کتابخانه منتشر نشده است." />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {resources.filter((r) => r.status === "active").slice(0, 4).map((r) => (
              <ResourceCard key={r.id} ctx={ctx} resource={r} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function CourseCard({ ctx, course }: { ctx: Ctx; course: Course }) {
  const mine = ctx.enrollments.find((e) => e.courseId === course.id && e.studentId === ctx.me.id);
  const members = ctx.enrollments.filter((e) => e.courseId === course.id && e.status === "approved").length;
  return (
    <article className={cardCls}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-bold leading-7">{course.title}</h3>
        <Badge tone={statusTone(course.status)}>{statusLabel(course.status)}</Badge>
      </div>
      <p className="mt-1 line-clamp-2 text-sm leading-7 text-[var(--dim)]">{course.description || "توضیحی ثبت نشده است."}</p>
      <p className="mt-2 text-sm text-[var(--dim)]">
        استاد: {ctx.nameOf(course.ownerId)}{course.schedule ? ` · ${course.schedule}` : ""} · {fa(members)} دانشجو
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={btnCls}
          onClick={() => { ctx.setSelectedCourse(course.id); ctx.setView("courses"); }}
        >
          مشاهده دوره
        </button>
        {ctx.me.role === "student" && course.status === "active" && (
          mine?.status === "approved" ? <Badge tone="ok">عضو دوره</Badge>
          : mine?.status === "pending" ? <Badge tone="warn">در انتظار تأیید استاد</Badge>
          : (
            <button
              type="button"
              disabled={ctx.busy}
              className={ghostCls}
              onClick={() => ctx.act(() => api.requestEnrollment({ token: ctx.token, courseId: course.id }))}
            >
              {mine?.status === "rejected" ? "درخواست دوباره عضویت" : "درخواست عضویت"}
            </button>
          )
        )}
      </div>
      {mine?.status === "rejected" && mine.rejectReason && (
        <p className="mt-2 text-sm text-[var(--danger)]">دلیل رد درخواست: {mine.rejectReason}</p>
      )}
    </article>
  );
}

function Courses({ ctx }: { ctx: Ctx }) {
  const [query, setQuery] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Course | null>(null);
  const [form, setForm] = useState({ title: "", description: "", schedule: "" });
  const selected = ctx.courses.find((c) => c.id === ctx.selectedCourse) ?? null;
  const list = ctx.courses.filter(
    (c) => c.title.includes(query) || c.description.includes(query) || ctx.nameOf(c.ownerId).includes(query),
  );

  if (selected) return <CourseDetail ctx={ctx} course={selected} />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">دوره‌های آموزشی</h1>
        {ctx.me.role === "professor" && (
          <button type="button" className={btnCls} onClick={() => { setEditing(null); setForm({ title: "", description: "", schedule: "" }); setShowForm(!showForm); }}>
            <Plus size={18} /> ایجاد دوره
          </button>
        )}
      </div>

      {showForm && (
        <form
          className={cardCls + " space-y-3"}
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await ctx.act(() => api.saveCourse({ token: ctx.token, id: editing?.id ?? null, ...form }));
            if (r) setShowForm(false);
          }}
        >
          <h2 className="font-bold">{editing ? "ویرایش دوره" : "دوره جدید"}</h2>
          <Field label="عنوان دوره"><input {...FIELDS.saveCourse.title} aria-label="عنوان دوره" className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></Field>
          <Field label="توضیحات"><textarea {...FIELDS.saveCourse.description} aria-label="توضیحات دوره" className={inputCls} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label="زمان‌بندی (مثلاً شنبه‌ها ساعت ۱۰ تا ۱۲)"><input {...FIELDS.saveCourse.schedule} aria-label="زمان‌بندی دوره" className={inputCls} value={form.schedule} onChange={(e) => setForm({ ...form, schedule: e.target.value })} /></Field>
          <div className="flex gap-2">
            <button type="submit" disabled={ctx.busy} className={btnCls}>{editing ? "ذخیره تغییرات" : "ایجاد دوره"}</button>
            <button type="button" className={ghostCls} onClick={() => setShowForm(false)}>انصراف</button>
          </div>
        </form>
      )}

      <div className="relative">
        <Search size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
        <input aria-label="جست‌وجوی دوره" placeholder="جست‌وجو در دوره‌ها…" className={inputCls + " pr-10"} value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      {list.length === 0 ? <Empty text="دوره‌ای یافت نشد." /> : (
        <div className="grid gap-3 sm:grid-cols-2">
          {list.map((c) => (
            <div key={c.id} className="space-y-2">
              <CourseCard ctx={ctx} course={c} />
              {(c.ownerId === ctx.me.id || ctx.me.role === "admin") && (
                <div className="flex gap-2 px-1">
                  {c.ownerId === ctx.me.id && (
                    <button type="button" className={ghostCls} onClick={() => { setEditing(c); setForm({ title: c.title, description: c.description, schedule: c.schedule }); setShowForm(true); }}>
                      <Pencil size={16} /> ویرایش
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={ctx.busy}
                    className={ghostCls}
                    onClick={() => ctx.act(() => api.setCourseStatus({ token: ctx.token, id: c.id, status: c.status === "active" ? "inactive" : "active" }))}
                  >
                    {c.status === "active" ? "غیرفعال‌سازی دوره" : "فعال‌سازی دوره"}
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function CourseDetail({ ctx, course }: { ctx: Ctx; course: Course }) {
  const isOwner = course.ownerId === ctx.me.id;
  const isMember = ctx.enrollments.some((e) => e.courseId === course.id && e.studentId === ctx.me.id && e.status === "approved");
  const canSeeMaterials = isOwner || isMember || ctx.me.role === "admin";
  const materials = ctx.materials.filter((m) => m.courseId === course.id);
  const members = ctx.enrollments.filter((e) => e.courseId === course.id && e.status === "approved");
  const courseExams = ctx.exams.filter((e) => e.courseId === course.id);
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Material | null>(null);
  const [form, setForm] = useState({ title: "", body: "", status: "published" as "draft" | "published" });
  const [file, setFile] = useState<File | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  return (
    <div className="space-y-5">
      <button type="button" className="font-semibold text-[var(--accent2)]" onClick={() => ctx.setSelectedCourse(null)}>← بازگشت به دوره‌ها</button>
      <section className={cardCls}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <h1 className="text-2xl font-extrabold">{course.title}</h1>
          <Badge tone={statusTone(course.status)}>{statusLabel(course.status)}</Badge>
        </div>
        <p className="mt-2 leading-8 text-[var(--dim)]">{course.description || "توضیحی ثبت نشده است."}</p>
        <p className="mt-2 text-sm text-[var(--dim)]">استاد: {ctx.nameOf(course.ownerId)}{course.schedule ? ` · زمان‌بندی: ${course.schedule}` : ""}</p>
        {ctx.me.role === "student" && !isMember && (
          <div className="mt-4">
            <CourseCard ctx={ctx} course={course} />
          </div>
        )}
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">مطالب آموزشی</h2>
          {isOwner && (
            <button type="button" className={btnCls} onClick={() => { setEditing(null); setForm({ title: "", body: "", status: "published" }); setFile(null); setShowForm(!showForm); }}>
              <Plus size={18} /> انتشار مطلب
            </button>
          )}
        </div>
        {!canSeeMaterials ? (
          <Empty text="مطالب این دوره فقط برای دانشجویان عضو دوره قابل مشاهده است." />
        ) : (
          <>
            {showForm && isOwner && (
              <form
                className={cardCls + " mb-3 space-y-3"}
                onSubmit={async (e) => {
                  e.preventDefault();
                  const stored = await readFile(file);
                  const r = await ctx.act(() =>
                    api.saveMaterial({ token: ctx.token, id: editing?.id ?? null, courseId: course.id, ...form, file: stored }),
                  );
                  if (r) setShowForm(false);
                }}
              >
                <Field label="عنوان مطلب"><input {...FIELDS.saveMaterial.title} aria-label="عنوان مطلب" className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></Field>
                <Field label="متن مطلب"><textarea {...FIELDS.saveMaterial.body} aria-label="متن مطلب" className={inputCls} rows={5} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></Field>
                <Field label="فایل پیوست (اختیاری، حداکثر ۶ مگابایت)">
                  <input aria-label="فایل پیوست مطلب" type="file" className={inputCls} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
                </Field>
                <Field label="وضعیت انتشار">
                  <select {...FIELDS.saveMaterial.status} aria-label="وضعیت انتشار مطلب" className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as "draft" | "published" })}>
                    <option value="published">منتشرشده</option>
                    <option value="draft">پیش‌نویس</option>
                  </select>
                </Field>
                <div className="flex gap-2">
                  <button type="submit" disabled={ctx.busy} className={btnCls}>ذخیره مطلب</button>
                  <button type="button" className={ghostCls} onClick={() => setShowForm(false)}>انصراف</button>
                </div>
              </form>
            )}
            {materials.length === 0 ? <Empty text="هنوز مطلبی در این دوره منتشر نشده است." /> : (
              <div className="space-y-3">
                {materials.map((m) => (
                  <article key={m.id} className={cardCls}>
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="font-bold">{m.title}</h3>
                      <span className="flex items-center gap-2 text-sm text-[var(--dim)]">
                        {m.status === "draft" && <Badge tone="warn">پیش‌نویس</Badge>}
                        {fmtDate(m.createdAt)}
                      </span>
                    </div>
                    {m.body && <p className="mt-2 whitespace-pre-wrap leading-8 text-[var(--dim)]">{m.body}</p>}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {m.fileName && (
                        <button type="button" className={ghostCls} onClick={() => download(ctx, "material", m.id)}>
                          <Download size={16} /> {m.fileName} {m.fileSize ? `(${fileSize(m.fileSize)})` : ""}
                        </button>
                      )}
                      {isOwner && (
                        <>
                          <button type="button" className={ghostCls} onClick={() => { setEditing(m); setForm({ title: m.title, body: m.body, status: m.status as "draft" | "published" }); setFile(null); setShowForm(true); }}>
                            <Pencil size={16} /> ویرایش
                          </button>
                          {confirmDelete === m.id ? (
                            <>
                              <button type="button" disabled={ctx.busy} className={ghostCls + " !text-[var(--danger)]"} onClick={async () => { await ctx.act(() => api.deleteMaterial({ token: ctx.token, id: m.id })); setConfirmDelete(null); }}>
                                تأیید حذف مطلب
                              </button>
                              <button type="button" className={ghostCls} onClick={() => setConfirmDelete(null)}>انصراف</button>
                            </>
                          ) : (
                            <button type="button" className={ghostCls} onClick={() => setConfirmDelete(m.id)}>
                              <Trash2 size={16} /> حذف
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <div className={cardCls}>
          <h2 className="font-bold">دانشجویان عضو ({fa(members.length)})</h2>
          {members.length === 0 ? <p className="mt-2 text-sm text-[var(--dim)]">هنوز دانشجویی عضو نشده است.</p> : (
            <ul className="mt-2 space-y-1 text-[var(--dim)]">
              {members.map((e) => <li key={e.id}>{ctx.nameOf(e.studentId)}</li>)}
            </ul>
          )}
        </div>
        <div className={cardCls}>
          <h2 className="font-bold">آزمون‌های دوره ({fa(courseExams.length)})</h2>
          {courseExams.length === 0 ? <p className="mt-2 text-sm text-[var(--dim)]">آزمونی تعریف نشده است.</p> : (
            <ul className="mt-2 space-y-2">
              {courseExams.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-2">
                  <span>{e.title}</span>
                  <Badge tone={statusTone(e.status)}>{statusLabel(e.status)}</Badge>
                </li>
              ))}
            </ul>
          )}
          <button type="button" className={ghostCls + " mt-3"} onClick={() => ctx.setView("exams")}>رفتن به آزمون‌ها</button>
        </div>
      </section>
    </div>
  );
}

function ResourceCard({ ctx, resource }: { ctx: Ctx; resource: Resource }) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  return (
    <article className={cardCls}>
      <div className="flex items-start justify-between gap-2">
        <h3 className="font-bold leading-7">{resource.title}</h3>
        <Badge tone={statusTone(resource.status)}>{statusLabel(resource.status)}</Badge>
      </div>
      <p className="mt-1 line-clamp-2 text-sm leading-7 text-[var(--dim)]">{resource.description || "توضیحی ثبت نشده است."}</p>
      <p className="mt-2 text-sm text-[var(--dim)]">
        {resource.category} · ارسال‌کننده: {ctx.nameOf(resource.uploaderId)} · {fmtDate(resource.createdAt)}
        {resource.downloadCount > 0 ? ` · ${fa(resource.downloadCount)} بار دریافت` : ""}
      </p>
      {resource.tags && <p className="mt-1 text-sm text-[var(--dim)]">برچسب‌ها: {resource.tags}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {resource.fileName && (
          <button type="button" className={btnCls} onClick={() => download(ctx, "resource", resource.id)}>
            <Download size={16} /> دریافت فایل {resource.fileSize ? `(${fileSize(resource.fileSize)})` : ""}
          </button>
        )}
        {resource.externalUrl && (
          <a href={resource.externalUrl} target="_blank" rel="noreferrer" className={ghostCls}>
            <ExternalLink size={16} /> نشانی منبع
          </a>
        )}
        {(resource.uploaderId === ctx.me.id || ctx.me.role === "admin") && (
          confirmDelete ? (
            <>
              <button type="button" disabled={ctx.busy} className={ghostCls + " !text-[var(--danger)]"} onClick={() => ctx.act(() => api.deleteResource({ token: ctx.token, id: resource.id }))}>
                تأیید حذف منبع
              </button>
              <button type="button" className={ghostCls} onClick={() => setConfirmDelete(false)}>انصراف</button>
            </>
          ) : (
            <button type="button" className={ghostCls} onClick={() => setConfirmDelete(true)}>
              <Trash2 size={16} /> حذف
            </button>
          )
        )}
      </div>
    </article>
  );
}

function LibraryView({ ctx }: { ctx: Ctx }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("همه");
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", description: "", category: "کتاب", tags: "", externalUrl: "" });
  const [file, setFile] = useState<File | null>(null);
  const categories = useMemo(
    () => ["همه", ...new Set(ctx.resources.map((r) => r.category))],
    [ctx.resources],
  );
  const list = ctx.resources.filter(
    (r) =>
      (category === "همه" || r.category === category) &&
      (r.title.includes(query) || r.description.includes(query) || r.tags.includes(query) || ctx.nameOf(r.uploaderId).includes(query)),
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">کتابخانه مجازی</h1>
        {ctx.me.role !== "admin" && (
          <button type="button" className={btnCls} onClick={() => setShowForm(!showForm)}>
            <Upload size={18} /> ارسال منبع
          </button>
        )}
      </div>

      {showForm && (
        <form
          className={cardCls + " space-y-3"}
          onSubmit={async (e) => {
            e.preventDefault();
            const stored = await readFile(file);
            const r = await ctx.act(() => api.saveResource({ token: ctx.token, ...form, file: stored }));
            if (r) { setShowForm(false); setForm({ title: "", description: "", category: "کتاب", tags: "", externalUrl: "" }); setFile(null); }
          }}
        >
          <h2 className="font-bold">منبع جدید</h2>
          <Field label="عنوان منبع"><input {...FIELDS.saveResource.title} aria-label="عنوان منبع" className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></Field>
          <Field label="توضیحات"><textarea {...FIELDS.saveResource.description} aria-label="توضیحات منبع" className={inputCls} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="دسته‌بندی">
              <select {...FIELDS.saveResource.category} aria-label="دسته‌بندی منبع" className={inputCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {["کتاب", "جزوه", "مقاله", "اسلاید", "ویدئو", "عمومی"].map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Field>
            <Field label="برچسب‌ها"><input {...FIELDS.saveResource.tags} aria-label="برچسب‌های منبع" className={inputCls} value={form.tags} onChange={(e) => setForm({ ...form, tags: e.target.value })} placeholder="مثلاً شبکه، CCNA" /></Field>
          </div>
          <Field label="فایل منبع (حداکثر ۶ مگابایت)">
            <input aria-label="فایل منبع" type="file" className={inputCls} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </Field>
          <Field label="یا نشانی اینترنتی منبع">
            <input {...FIELDS.saveResource.externalUrl} aria-label="نشانی اینترنتی منبع" dir="ltr" className={inputCls + " text-left"} value={form.externalUrl} onChange={(e) => setForm({ ...form, externalUrl: e.target.value })} placeholder="https://…" />
          </Field>
          {!ctx.data.settings.directPublish && (
            <p className="text-sm text-[var(--dim)]">منبع پس از بررسی مدیر در کتابخانه منتشر می‌شود.</p>
          )}
          <div className="flex gap-2">
            <button type="submit" disabled={ctx.busy} className={btnCls}>ارسال منبع</button>
            <button type="button" className={ghostCls} onClick={() => setShowForm(false)}>انصراف</button>
          </div>
        </form>
      )}

      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search size={18} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[var(--dim)]" />
          <input aria-label="جست‌وجوی منابع" placeholder="جست‌وجو در منابع…" className={inputCls + " pr-10"} value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select aria-label="فیلتر دسته‌بندی" className={inputCls + " sm:w-44"} value={category} onChange={(e) => setCategory(e.target.value)}>
          {categories.map((c) => <option key={c} value={c}>{c === "همه" ? "همه دسته‌ها" : c}</option>)}
        </select>
      </div>

      {list.length === 0 ? <Empty text="منبعی یافت نشد." /> : (
        <div className="grid gap-3 sm:grid-cols-2">
          {list.map((r) => <ResourceCard key={r.id} ctx={ctx} resource={r} />)}
        </div>
      )}
    </div>
  );
}

interface QuestionDraft { type: "mcq" | "descriptive"; text: string; options: string[]; correctIndex: number | null; points: number }

function Exams({ ctx }: { ctx: Ctx }) {
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Exam | null>(null);
  const myCourses = ctx.courses.filter((c) => c.ownerId === ctx.me.id && c.status === "active");
  const [form, setForm] = useState({ courseId: 0, title: "", description: "", durationMin: 60, startsAt: "", endsAt: "", status: "published" as Exam["status"] });
  const [drafts, setDrafts] = useState<QuestionDraft[]>([
    { type: "mcq", text: "", options: ["", ""], correctIndex: 0, points: 1 },
  ]);
  const activeAttempt = ctx.attempts.find((a) => a.id === ctx.activeAttempt && a.status === "in_progress");

  if (activeAttempt) return <TakeExam ctx={ctx} attempt={activeAttempt} />;

  const openForm = (exam: Exam | null) => {
    setEditing(exam);
    if (exam) {
      setForm({
        courseId: exam.courseId, title: exam.title, description: exam.description,
        durationMin: exam.durationMin,
        startsAt: exam.startsAt ? exam.startsAt.slice(0, 16) : "",
        endsAt: exam.endsAt ? exam.endsAt.slice(0, 16) : "",
        status: exam.status,
      });
      setDrafts(ctx.questions.filter((q) => q.examId === exam.id).map((q) => ({
        type: q.type as "mcq" | "descriptive", text: q.text,
        options: q.options.length ? q.options : ["", ""], correctIndex: q.correctIndex, points: q.points,
      })));
    } else {
      setForm({ courseId: myCourses[0]?.id ?? 0, title: "", description: "", durationMin: 60, startsAt: "", endsAt: "", status: "published" });
      setDrafts([{ type: "mcq", text: "", options: ["", ""], correctIndex: 0, points: 1 }]);
    }
    setShowForm(true);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">آزمون‌ها</h1>
        {ctx.me.role === "professor" && (
          <button type="button" className={btnCls} disabled={myCourses.length === 0} onClick={() => openForm(null)}>
            <Plus size={18} /> تعریف آزمون
          </button>
        )}
      </div>
      {ctx.me.role === "professor" && myCourses.length === 0 && (
        <Empty text="برای تعریف آزمون، اول یک دوره فعال بسازید." />
      )}

      {showForm && (
        <form
          className={cardCls + " space-y-4"}
          onSubmit={async (e) => {
            e.preventDefault();
            const r = await ctx.act(() =>
              api.saveExam({
                token: ctx.token, id: editing?.id ?? null, courseId: form.courseId,
                title: form.title, description: form.description, durationMin: form.durationMin,
                startsAt: form.startsAt ? new Date(form.startsAt).toISOString() : null,
                endsAt: form.endsAt ? new Date(form.endsAt).toISOString() : null,
                status: form.status as "draft" | "published" | "closed",
                questions: drafts,
              }),
            );
            if (r) setShowForm(false);
          }}
        >
          <h2 className="font-bold">{editing ? "ویرایش آزمون" : "آزمون جدید"}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="دوره">
              <select {...FIELDS.saveExam.courseId} aria-label="دوره آزمون" className={inputCls} value={form.courseId} onChange={(e) => setForm({ ...form, courseId: Number(e.target.value) })}>
                {myCourses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
              </select>
            </Field>
            <Field label="عنوان آزمون"><input {...FIELDS.saveExam.title} aria-label="عنوان آزمون" className={inputCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required /></Field>
            <Field label="مدت آزمون (دقیقه)">
              <input {...FIELDS.saveExam.durationMin} aria-label="مدت آزمون به دقیقه" type="number" className={inputCls} value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: Number(e.target.value) })} required />
            </Field>
            <Field label="وضعیت">
              <select {...FIELDS.saveExam.status} aria-label="وضعیت آزمون" className={inputCls} value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                <option value="published">منتشرشده</option>
                <option value="draft">پیش‌نویس</option>
                <option value="closed">بسته</option>
              </select>
            </Field>
            <Field label="شروع شرکت (اختیاری)">
              <input {...FIELDS.saveExam.startsAt} aria-label="زمان شروع آزمون" type="datetime-local" className={inputCls} value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} />
            </Field>
            <Field label="پایان مهلت شرکت (اختیاری)">
              <input {...FIELDS.saveExam.endsAt} aria-label="زمان پایان آزمون" type="datetime-local" className={inputCls} value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} />
            </Field>
          </div>
          <Field label="توضیحات"><textarea {...FIELDS.saveExam.description} aria-label="توضیحات آزمون" className={inputCls} rows={2} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>

          <div className="space-y-3">
            <h3 className="font-bold">سؤال‌ها (مجموع: {fa(drafts.reduce((s, q) => s + (q.points || 0), 0))} نمره)</h3>
            {drafts.map((q, i) => (
              <div key={i} className="space-y-3 rounded-xl border border-[var(--border)] p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <strong>سؤال {fa(i + 1)}</strong>
                  <select {...FIELDS.saveExam.questions.type}
                    aria-label={`نوع سؤال ${i + 1}`}
                    className={inputCls + " w-36"}
                    value={q.type}
                    onChange={(e) => setDrafts(drafts.map((d, j) => j === i ? { ...d, type: e.target.value as "mcq" | "descriptive" } : d))}
                  >
                    <option value="mcq">تستی</option>
                    <option value="descriptive">تشریحی</option>
                  </select>
                  <label className="flex items-center gap-1 text-sm text-[var(--dim)]">
                    نمره
                    <input {...FIELDS.saveExam.questions.points}
                      aria-label={`نمره سؤال ${i + 1}`}
                      type="number" step={0.25} className={inputCls + " w-24"}
                      value={q.points}
                      onChange={(e) => setDrafts(drafts.map((d, j) => j === i ? { ...d, points: Number(e.target.value) } : d))}
                    />
                  </label>
                  {drafts.length > 1 && (
                    <button type="button" className={ghostCls} onClick={() => setDrafts(drafts.filter((_, j) => j !== i))}>
                      <Trash2 size={16} /> حذف سؤال
                    </button>
                  )}
                </div>
                <textarea {...FIELDS.saveExam.questions.text}
                  aria-label={`متن سؤال ${i + 1}`}
                  className={inputCls} rows={2} placeholder="متن سؤال…"
                  value={q.text}
                  onChange={(e) => setDrafts(drafts.map((d, j) => j === i ? { ...d, text: e.target.value } : d))}
                  required
                />
                {q.type === "mcq" && (
                  <div className="space-y-2">
                    {q.options.map((opt, oi) => (
                      <div key={oi} className="flex items-center gap-2">
                        <input
                          type="radio"
                          name={`correct-${i}`}
                          aria-label={`گزینه ${oi + 1} سؤال ${i + 1} پاسخ درست است`}
                          checked={q.correctIndex === oi}
                          onChange={() => setDrafts(drafts.map((d, j) => j === i ? { ...d, correctIndex: oi } : d))}
                        />
                        <input {...FIELDS.saveExam.questions.options}
                          aria-label={`گزینه ${oi + 1} سؤال ${i + 1}`}
                          className={inputCls} placeholder={`گزینه ${fa(oi + 1)}`}
                          value={opt}
                          onChange={(e) => setDrafts(drafts.map((d, j) => j === i ? { ...d, options: d.options.map((o, k) => k === oi ? e.target.value : o) } : d))}
                          required
                        />
                        {q.options.length > 2 && (
                          <button type="button" aria-label={`حذف گزینه ${oi + 1}`} className={ghostCls} onClick={() => setDrafts(drafts.map((d, j) => j === i ? { ...d, options: d.options.filter((_, k) => k !== oi), correctIndex: 0 } : d))}>
                            <X size={16} />
                          </button>
                        )}
                      </div>
                    ))}
                    <p className="text-sm text-[var(--dim)]">دایره کنار گزینه درست را انتخاب کنید.</p>
                    {q.options.length < 6 && (
                      <button type="button" className={ghostCls} onClick={() => setDrafts(drafts.map((d, j) => j === i ? { ...d, options: [...d.options, ""] } : d))}>
                        <Plus size={16} /> افزودن گزینه
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
            <button type="button" className={ghostCls} onClick={() => setDrafts([...drafts, { type: "mcq", text: "", options: ["", ""], correctIndex: 0, points: 1 }])}>
              <Plus size={16} /> افزودن سؤال
            </button>
          </div>

          <div className="flex gap-2">
            <button type="submit" disabled={ctx.busy} className={btnCls}>ذخیره آزمون</button>
            <button type="button" className={ghostCls} onClick={() => setShowForm(false)}>انصراف</button>
          </div>
        </form>
      )}

      {ctx.exams.length === 0 ? <Empty text="آزمونی در دسترس نیست." /> : (
        <div className="space-y-3">
          {ctx.exams.map((exam) => <ExamCard key={exam.id} ctx={ctx} exam={exam} onEdit={() => openForm(exam)} />)}
        </div>
      )}
    </div>
  );
}

function ExamCard({ ctx, exam, onEdit }: { ctx: Ctx; exam: Exam; onEdit: () => void }) {
  const course = ctx.courseOf(exam.courseId);
  const isOwner = course?.ownerId === ctx.me.id;
  const questions = ctx.questions.filter((q) => q.examId === exam.id);
  const myAttempt = ctx.attempts.find((a) => a.examId === exam.id && a.studentId === ctx.me.id);
  const examAttempts = ctx.attempts.filter((a) => a.examId === exam.id);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [grading, setGrading] = useState<number | null>(null);

  return (
    <article className={cardCls}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="font-bold">{exam.title}</h3>
          <p className="mt-1 text-sm text-[var(--dim)]">
            {course?.title} · {fa(questions.length)} سؤال · {fa(exam.durationMin)} دقیقه
            {exam.startsAt ? ` · شروع: ${fmtDate(exam.startsAt)}` : ""}
            {exam.endsAt ? ` · پایان مهلت: ${fmtDate(exam.endsAt)}` : ""}
          </p>
          {exam.description && <p className="mt-1 text-sm leading-7 text-[var(--dim)]">{exam.description}</p>}
        </div>
        <Badge tone={statusTone(exam.status)}>{statusLabel(exam.status)}</Badge>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {ctx.me.role === "student" && (
          myAttempt?.status === "in_progress" ? (
            <button type="button" className={btnCls} onClick={() => ctx.setActiveAttempt(myAttempt.id)}>
              <Timer size={18} /> ادامه آزمون
            </button>
          ) : myAttempt ? (
            <span className="flex flex-wrap items-center gap-2">
              <Badge tone={statusTone(myAttempt.status)}>{statusLabel(myAttempt.status)}</Badge>
              {myAttempt.totalScore != null && (
                <strong>نمره شما: {fa(myAttempt.totalScore)} از {fa(myAttempt.maxScore)}</strong>
              )}
              {myAttempt.status === "awaiting_grading" && myAttempt.mcqScore != null && (
                <span className="text-sm text-[var(--dim)]">نمره بخش تستی: {fa(myAttempt.mcqScore)}</span>
              )}
            </span>
          ) : exam.status === "published" ? (
            <button
              type="button"
              disabled={ctx.busy}
              className={btnCls}
              onClick={async () => {
                const r = await ctx.act(() => api.startAttempt({ token: ctx.token, examId: exam.id }));
                if (r) ctx.setActiveAttempt(r.attemptId);
              }}
            >
              <Timer size={18} /> شروع آزمون
            </button>
          ) : <Badge tone="danger">آزمون بسته است</Badge>
        )}
        {isOwner && (
          <>
            <button type="button" className={ghostCls} onClick={onEdit}><Pencil size={16} /> ویرایش</button>
            {confirmDelete ? (
              <>
                <button type="button" disabled={ctx.busy} className={ghostCls + " !text-[var(--danger)]"} onClick={async () => { await ctx.act(() => api.deleteExam({ token: ctx.token, id: exam.id })); setConfirmDelete(false); }}>
                  تأیید حذف یا بستن آزمون
                </button>
                <button type="button" className={ghostCls} onClick={() => setConfirmDelete(false)}>انصراف</button>
              </>
            ) : (
              <button type="button" className={ghostCls} onClick={() => setConfirmDelete(true)}><Trash2 size={16} /> حذف / بستن</button>
            )}
            <span className="text-sm text-[var(--dim)]">{fa(examAttempts.filter((a) => a.status !== "in_progress").length)} شرکت‌کننده</span>
          </>
        )}
      </div>

      {isOwner && examAttempts.length > 0 && (
        <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-3">
          <h4 className="font-bold">پاسخ‌نامه‌ها</h4>
          {examAttempts.map((a) => (
            <div key={a.id} className="rounded-xl bg-[var(--surface2)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>{ctx.nameOf(a.studentId)}</span>
                <span className="flex items-center gap-2">
                  <Badge tone={statusTone(a.status)}>{statusLabel(a.status)}</Badge>
                  {a.totalScore != null && <strong>{fa(a.totalScore)} از {fa(a.maxScore)}</strong>}
                  {a.status === "awaiting_grading" && (
                    <button type="button" className={ghostCls} onClick={() => setGrading(grading === a.id ? null : a.id)}>
                      تصحیح تشریحی
                    </button>
                  )}
                </span>
              </div>
              {grading === a.id && <GradeForm ctx={ctx} exam={exam} attempt={a} done={() => setGrading(null)} />}
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function GradeForm({ ctx, exam, attempt, done }: { ctx: Ctx; exam: Exam; attempt: Attempt; done: () => void }) {
  const descriptive = ctx.questions.filter((q) => q.examId === exam.id && q.type === "descriptive");
  const [scores, setScores] = useState<Record<number, string>>({});
  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        const r = await ctx.act(() =>
          api.gradeAttempt({
            token: ctx.token, attemptId: attempt.id,
            scores: descriptive.map((q) => ({ questionId: q.id, score: Number(scores[q.id] ?? 0) })),
          }),
        );
        if (r) done();
      }}
    >
      <p className="text-sm text-[var(--dim)]">نمره بخش تستی: {fa(attempt.mcqScore ?? 0)}</p>
      {descriptive.map((q, i) => {
        const answer = ctx.answers.find((a) => a.attemptId === attempt.id && a.questionId === q.id);
        return (
          <div key={q.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
            <p className="font-semibold">سؤال {fa(i + 1)} ({fa(q.points)} نمره): {q.text}</p>
            <p className="mt-2 whitespace-pre-wrap leading-8 text-[var(--dim)]">{answer?.text || "بدون پاسخ"}</p>
            <label className="mt-2 flex items-center gap-2 text-sm">
              نمره این سؤال
              <input {...FIELDS.gradeAttempt.scores.score}
                aria-label={`نمره سؤال تشریحی ${i + 1}`}
                type="number" step={0.25} required
                className={inputCls + " w-28"}
                value={scores[q.id] ?? ""}
                onChange={(e) => setScores({ ...scores, [q.id]: e.target.value })}
              />
              از {fa(q.points)}
            </label>
          </div>
        );
      })}
      <button type="submit" disabled={ctx.busy} className={btnCls}>ثبت نمره و اعلام نتیجه</button>
    </form>
  );
}

function TakeExam({ ctx, attempt }: { ctx: Ctx; attempt: Attempt }) {
  const exam = ctx.exams.find((e) => e.id === attempt.examId);
  const questions = ctx.questions.filter((q) => q.examId === attempt.examId);
  const [local, setLocal] = useState<Record<number, { selectedIndex: number | null; text: string }>>({});
  const [remaining, setRemaining] = useState<number | null>(null);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const submittedRef = useRef(false);
  const timers = useRef<Record<number, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    const init: Record<number, { selectedIndex: number | null; text: string }> = {};
    for (const a of ctx.answers.filter((x) => x.attemptId === attempt.id)) {
      init[a.questionId] = { selectedIndex: a.selectedIndex, text: a.text };
    }
    setLocal((prev) => ({ ...init, ...prev }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt.id]);

  const submit = async () => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    const r = await ctx.act(() => api.submitAttempt({ token: ctx.token, attemptId: attempt.id }));
    if (r) ctx.setActiveAttempt(null);
    else submittedRef.current = false;
  };

  useEffect(() => {
    if (!exam) return;
    const deadline = new Date(attempt.startedAt).getTime() + exam.durationMin * 60 * 1000;
    const tick = () => {
      const left = Math.max(0, Math.floor((deadline - Date.now()) / 1000));
      setRemaining(left);
      if (left <= 0) void submit();
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam?.id, attempt.id]);

  if (!exam) return <Empty text="آزمون یافت نشد." />;
  const mm = remaining == null ? "--" : fa(Math.floor(remaining / 60));
  const ss = remaining == null ? "--" : fa(remaining % 60).padStart(2, "۰");

  const save = (questionId: number, value: { selectedIndex: number | null; text: string }) => {
    setLocal((prev) => ({ ...prev, [questionId]: value }));
    clearTimeout(timers.current[questionId]);
    timers.current[questionId] = setTimeout(() => {
      void api.saveAnswer({ token: ctx.token, attemptId: attempt.id, questionId, ...value }).catch(() => undefined);
    }, 600);
  };

  return (
    <div className="space-y-5">
      <div className="sticky top-2 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3">
        <div>
          <h1 className="font-extrabold">{exam.title}</h1>
          <p className="text-sm text-[var(--dim)]">پاسخ‌ها به‌صورت خودکار ذخیره می‌شوند.</p>
        </div>
        <span className={`flex items-center gap-2 rounded-xl px-3 py-2 font-extrabold ${remaining != null && remaining < 120 ? "bg-red-500/15 text-[var(--danger)]" : "bg-[var(--surface2)]"}`}>
          <Clock3 size={18} /> {mm}:{ss}
        </span>
      </div>

      {questions.map((q, i) => {
        const value = local[q.id] ?? { selectedIndex: null, text: "" };
        return (
          <section key={q.id} className={cardCls}>
            <p className="font-bold leading-8">سؤال {fa(i + 1)} <span className="text-sm font-medium text-[var(--dim)]">({fa(q.points)} نمره · {q.type === "mcq" ? "تستی" : "تشریحی"})</span></p>
            <p className="mt-1 whitespace-pre-wrap leading-8">{q.text}</p>
            {q.type === "mcq" ? (
              <div className="mt-3 space-y-2" role="radiogroup" aria-label={`گزینه‌های سؤال ${i + 1}`}>
                {q.options.map((opt, oi) => (
                  <label key={oi} className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 ${value.selectedIndex === oi ? "border-[var(--accent2)] bg-emerald-500/10" : "border-[var(--border)]"}`}>
                    <input
                      type="radio"
                      name={`q-${q.id}`}
                      aria-label={`گزینه ${oi + 1} سؤال ${i + 1}`}
                      checked={value.selectedIndex === oi}
                      onChange={() => save(q.id, { selectedIndex: oi, text: "" })}
                    />
                    <span>{opt}</span>
                  </label>
                ))}
              </div>
            ) : (
              <textarea {...FIELDS.saveAnswer.text}
                aria-label={`پاسخ تشریحی سؤال ${i + 1}`}
                className={inputCls + " mt-3"}
                rows={5}
                placeholder="پاسخ خود را بنویسید…"
                value={value.text}
                onChange={(e) => save(q.id, { selectedIndex: null, text: e.target.value })}
              />
            )}
          </section>
        );
      })}

      <div className="flex flex-wrap gap-2 pb-4">
        {confirmSubmit ? (
          <>
            <button type="button" disabled={ctx.busy} className={btnCls} onClick={() => void submit()}>
              <Check size={18} /> تأیید تحویل آزمون
            </button>
            <button type="button" className={ghostCls} onClick={() => setConfirmSubmit(false)}>ادامه پاسخ‌گویی</button>
          </>
        ) : (
          <button type="button" className={btnCls} onClick={() => setConfirmSubmit(true)}>تحویل آزمون</button>
        )}
        <p className="w-full text-sm text-[var(--dim)]">با تمام‌شدن زمان، آزمون به‌صورت خودکار تحویل داده می‌شود.</p>
      </div>
    </div>
  );
}

function Requests({ ctx }: { ctx: Ctx }) {
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const mine = ctx.enrollments.filter((e) => ctx.courseOf(e.courseId)?.ownerId === ctx.me.id);
  const pending = mine.filter((e) => e.status === "pending");
  const decided = mine.filter((e) => e.status !== "pending");

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold">درخواست‌های عضویت</h1>
      {pending.length === 0 ? <Empty text="درخواست در انتظار بررسی ندارید." /> : (
        <div className="space-y-3">
          {pending.map((e) => (
            <article key={e.id} className={cardCls}>
              <p className="font-bold">{ctx.nameOf(e.studentId)}</p>
              <p className="mt-1 text-sm text-[var(--dim)]">
                دوره: {ctx.courseOf(e.courseId)?.title} · درخواست: {fmtDate(e.requestedAt)}
              </p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <input {...FIELDS.decideEnrollment.reason}
                  aria-label={`دلیل رد درخواست ${ctx.nameOf(e.studentId)}`}
                  className={inputCls + " flex-1"}
                  placeholder="دلیل رد (اختیاری)"
                  value={reasons[e.id] ?? ""}
                  onChange={(ev) => setReasons({ ...reasons, [e.id]: ev.target.value })}
                />
                <button type="button" disabled={ctx.busy} className={btnCls} onClick={() => ctx.act(() => api.decideEnrollment({ token: ctx.token, id: e.id, decision: "approved", reason: "" }))}>
                  <Check size={18} /> تأیید عضویت
                </button>
                <button type="button" disabled={ctx.busy} className={ghostCls} onClick={() => ctx.act(() => api.decideEnrollment({ token: ctx.token, id: e.id, decision: "rejected", reason: reasons[e.id] ?? "" }))}>
                  <X size={18} /> رد درخواست
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
      {decided.length > 0 && (
        <section>
          <h2 className="mb-3 text-lg font-bold">تصمیم‌های قبلی</h2>
          <div className="space-y-2">
            {decided.map((e) => (
              <div key={e.id} className={cardCls + " flex flex-wrap items-center justify-between gap-2 py-3"}>
                <span>{ctx.nameOf(e.studentId)} · {ctx.courseOf(e.courseId)?.title}</span>
                <Badge tone={statusTone(e.status)}>{statusLabel(e.status)}</Badge>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Admin({ ctx }: { ctx: Ctx }) {
  const [tab, setTab] = useState<"users" | "courses" | "resources" | "logs" | "settings">("users");
  const [query, setQuery] = useState("");
  const [logQuery, setLogQuery] = useState("");
  const [reasons, setReasons] = useState<Record<number, string>>({});
  const [settings, setSettings] = useState(ctx.data.settings);
  useEffect(() => setSettings(ctx.data.settings), [ctx.data.settings]);
  const users = ctx.data.users.filter(
    (u) => u.fullName.includes(query) || u.username.includes(query) || u.email.includes(query),
  );
  const pendingUsers = ctx.data.users.filter((u) => u.status === "pending");
  const pendingResources = ctx.resources.filter((r) => r.status === "pending");

  const tabs = [
    ["users", `کاربران${pendingUsers.length ? ` (${fa(pendingUsers.length)} درخواست)` : ""}`],
    ["courses", "دوره‌ها"],
    ["resources", `نظارت بر منابع${pendingResources.length ? ` (${fa(pendingResources.length)})` : ""}`],
    ["logs", "گزارش فعالیت‌ها"],
    ["settings", "تنظیمات"],
  ] as const;

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold">مدیریت سامانه</h1>
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="بخش‌های مدیریت">
        {tabs.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`rounded-xl px-3 py-2 font-semibold ${tab === key ? "bg-[var(--accent)] text-[var(--on-accent)]" : "border border-[var(--border)] bg-[var(--surface)]"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "users" && (
        <div className="space-y-3">
          <input aria-label="جست‌وجوی کاربر" placeholder="جست‌وجوی کاربر…" className={inputCls} value={query} onChange={(e) => setQuery(e.target.value)} />
          {users.length === 0 ? <Empty text="کاربری یافت نشد." /> : users.map((u: FullUser) => (
            <article key={u.id} className={cardCls}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold">{u.fullName} <span className="text-sm font-medium text-[var(--dim)]">({roleLabel(u.role)})</span></p>
                  <p className="mt-1 text-sm text-[var(--dim)]" dir="ltr">{u.username} · {u.email}</p>
                  <p className="text-sm text-[var(--dim)]">{u.code ? `کد: ${u.code} · ` : ""}ثبت‌نام: {fmtDate(u.createdAt)}</p>
                </div>
                <Badge tone={statusTone(u.status)}>{statusLabel(u.status)}</Badge>
              </div>
              {u.id !== ctx.me.id && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {u.status === "pending" && (
                    <>
                      <button type="button" disabled={ctx.busy} className={btnCls} onClick={() => ctx.act(() => api.adminSetUserStatus({ token: ctx.token, userId: u.id, status: "active" }))}>
                        تأیید ثبت‌نام
                      </button>
                      <button type="button" disabled={ctx.busy} className={ghostCls} onClick={() => ctx.act(() => api.adminSetUserStatus({ token: ctx.token, userId: u.id, status: "rejected" }))}>
                        رد ثبت‌نام
                      </button>
                    </>
                  )}
                  {u.status === "active" && (
                    <button type="button" disabled={ctx.busy} className={ghostCls} onClick={() => ctx.act(() => api.adminSetUserStatus({ token: ctx.token, userId: u.id, status: "inactive" }))}>
                      غیرفعال‌سازی حساب
                    </button>
                  )}
                  {(u.status === "inactive" || u.status === "rejected") && (
                    <button type="button" disabled={ctx.busy} className={ghostCls} onClick={() => ctx.act(() => api.adminSetUserStatus({ token: ctx.token, userId: u.id, status: "active" }))}>
                      فعال‌سازی حساب
                    </button>
                  )}
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {tab === "courses" && (
        ctx.courses.length === 0 ? <Empty text="دوره‌ای در سامانه نیست." /> : (
          <div className="grid gap-3 sm:grid-cols-2">
            {ctx.courses.map((c) => (
              <div key={c.id} className="space-y-2">
                <CourseCard ctx={ctx} course={c} />
                <button
                  type="button"
                  disabled={ctx.busy}
                  className={ghostCls}
                  onClick={() => ctx.act(() => api.setCourseStatus({ token: ctx.token, id: c.id, status: c.status === "active" ? "inactive" : "active" }))}
                >
                  {c.status === "active" ? "غیرفعال‌سازی دوره" : "فعال‌سازی دوره"}
                </button>
              </div>
            ))}
          </div>
        )
      )}

      {tab === "resources" && (
        ctx.resources.length === 0 ? <Empty text="منبعی در کتابخانه نیست." /> : (
          <div className="space-y-3">
            {ctx.resources.map((r) => (
              <div key={r.id} className="space-y-2">
                <ResourceCard ctx={ctx} resource={r} />
                <div className="flex flex-col gap-2 px-1 sm:flex-row">
                  <input {...FIELDS.moderateResource.reason}
                    aria-label={`دلیل نظارت بر منبع ${r.title}`}
                    className={inputCls + " flex-1"}
                    placeholder="دلیل اقدام نظارتی (در سابقه نظارت ثبت می‌شود)"
                    value={reasons[r.id] ?? ""}
                    onChange={(e) => setReasons({ ...reasons, [r.id]: e.target.value })}
                  />
                  {r.status !== "active" && (
                    <button type="button" disabled={ctx.busy} className={btnCls} onClick={() => ctx.act(() => api.moderateResource({ token: ctx.token, id: r.id, status: "active", reason: reasons[r.id] ?? "" }))}>
                      تأیید و فعال‌سازی
                    </button>
                  )}
                  {r.status === "active" && (
                    <button type="button" disabled={ctx.busy} className={ghostCls} onClick={() => ctx.act(() => api.moderateResource({ token: ctx.token, id: r.id, status: "inactive", reason: reasons[r.id] ?? "" }))}>
                      غیرفعال‌سازی منبع
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {tab === "logs" && (
        <div className="space-y-3">
          <input aria-label="جست‌وجو در گزارش فعالیت‌ها" placeholder="جست‌وجو در گزارش‌ها…" className={inputCls} value={logQuery} onChange={(e) => setLogQuery(e.target.value)} />
          {ctx.logs.filter((l) => l.details.includes(logQuery) || l.actorName.includes(logQuery) || l.type.includes(logQuery)).length === 0 ? (
            <Empty text="گزارشی یافت نشد." />
          ) : (
            <div className={cardCls + " divide-y divide-[var(--border)] p-0"}>
              {ctx.logs
                .filter((l) => l.details.includes(logQuery) || l.actorName.includes(logQuery) || l.type.includes(logQuery))
                .map((l) => (
                  <div key={l.id} className="flex flex-wrap items-start justify-between gap-2 px-4 py-3">
                    <div>
                      <p><strong>{l.actorName}</strong> · {l.details}</p>
                      <p className="text-sm text-[var(--dim)]">{l.type}</p>
                    </div>
                    <span className="text-sm text-[var(--dim)]">{fmtDate(l.createdAt)}</span>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {tab === "settings" && (
        <form
          className={cardCls + " space-y-4"}
          onSubmit={async (e) => {
            e.preventDefault();
            await ctx.act(() => api.saveSettings({ token: ctx.token, ...settings }));
          }}
        >
          <h2 className="flex items-center gap-2 font-bold"><Settings size={20} /> سیاست‌های سامانه</h2>
          <label className="flex cursor-pointer items-start gap-3">
            <input {...FIELDS.saveSettings.registrationApproval}
              type="checkbox"
              aria-label="تأیید ثبت‌نام توسط مدیر"
              className="mt-1 h-5 w-5"
              checked={settings.registrationApproval}
              onChange={(e) => setSettings({ ...settings, registrationApproval: e.target.checked })}
            />
            <span>
              <strong>تأیید ثبت‌نام توسط مدیر</strong>
              <span className="block text-sm leading-7 text-[var(--dim)]">اگر فعال باشد، حساب دانشجو و استاد پس از تأیید مدیر فعال می‌شود؛ در غیر این صورت ثبت‌نام آزاد است.</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-start gap-3">
            <input {...FIELDS.saveSettings.directPublish}
              type="checkbox"
              aria-label="انتشار مستقیم منابع کتابخانه"
              className="mt-1 h-5 w-5"
              checked={settings.directPublish}
              onChange={(e) => setSettings({ ...settings, directPublish: e.target.checked })}
            />
            <span>
              <strong>انتشار مستقیم منابع کتابخانه</strong>
              <span className="block text-sm leading-7 text-[var(--dim)]">اگر فعال باشد، منبع ارسالی بلافاصله منتشر می‌شود؛ در غیر این صورت تا بررسی مدیر «در انتظار بررسی» می‌ماند.</span>
            </span>
          </label>
          <button type="submit" disabled={ctx.busy} className={btnCls}>ذخیره تنظیمات</button>
        </form>
      )}
    </div>
  );
}

function Profile({ ctx }: { ctx: Ctx }) {
  const [form, setForm] = useState({ fullName: ctx.me.fullName, email: ctx.me.email, code: ctx.me.code });
  const [passwords, setPasswords] = useState({ currentPassword: "", newPassword: "" });
  useEffect(() => {
    setForm({ fullName: ctx.me.fullName, email: ctx.me.email, code: ctx.me.code });
  }, [ctx.me.fullName, ctx.me.email, ctx.me.code]);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-extrabold">پروفایل</h1>
      <section className={cardCls}>
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-[var(--accent)] text-xl font-bold text-[var(--on-accent)]">
            {ctx.me.fullName.slice(0, 1)}
          </span>
          <div>
            <p className="text-lg font-bold">{ctx.me.fullName}</p>
            <p className="text-sm text-[var(--dim)]">{roleLabel(ctx.me.role)} · <span dir="ltr">{ctx.me.username}</span></p>
          </div>
        </div>
      </section>

      <form
        className={cardCls + " space-y-3"}
        onSubmit={async (e) => {
          e.preventDefault();
          await ctx.act(() => api.updateProfile({ token: ctx.token, ...form }));
        }}
      >
        <h2 className="font-bold">اطلاعات حساب</h2>
        <Field label="نام کامل"><input {...FIELDS.updateProfile.fullName} aria-label="نام کامل" className={inputCls} value={form.fullName} onChange={(e) => setForm({ ...form, fullName: e.target.value })} required /></Field>
        <Field label="ایمیل"><input {...FIELDS.updateProfile.email} aria-label="ایمیل" dir="ltr" type="email" className={inputCls + " text-left"} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></Field>
        <Field label={ctx.me.role === "student" ? "شماره دانشجویی" : ctx.me.role === "professor" ? "کد استادی" : "کد"}>
          <input {...FIELDS.updateProfile.code} aria-label="کد کاربری" className={inputCls} value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} />
        </Field>
        <button type="submit" disabled={ctx.busy} className={btnCls}>ذخیره پروفایل</button>
      </form>

      <form
        className={cardCls + " space-y-3"}
        onSubmit={async (e) => {
          e.preventDefault();
          const r = await ctx.act(() => api.changePassword({ token: ctx.token, ...passwords }));
          if (r) setPasswords({ currentPassword: "", newPassword: "" });
        }}
      >
        <h2 className="font-bold">تغییر رمز عبور</h2>
        <Field label="رمز فعلی"><input {...FIELDS.changePassword.currentPassword} aria-label="رمز فعلی" type="password" className={inputCls} value={passwords.currentPassword} onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })} required /></Field>
        <Field label="رمز جدید"><input {...FIELDS.changePassword.newPassword} aria-label="رمز جدید" type="password" className={inputCls} value={passwords.newPassword} onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })} required /></Field>
        <button type="submit" disabled={ctx.busy} className={btnCls}>تغییر رمز</button>
      </form>

      <p className="flex items-center gap-2 text-sm text-[var(--dim)]">
        <BookMarked size={16} /> عضو سامانه از {fmtDate(ctx.me.createdAt)}
        <FileText size={16} className="hidden" />
      </p>
    </div>
  );
}

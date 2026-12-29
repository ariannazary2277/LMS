DROP TABLE IF EXISTS entry_details;
--> statement-breakpoint
DROP TABLE IF EXISTS entries;
--> statement-breakpoint
CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, salt TEXT NOT NULL, full_name TEXT NOT NULL, email TEXT NOT NULL, role TEXT NOT NULL, code TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL, expires_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE courses (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', schedule TEXT NOT NULL DEFAULT '', owner_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE enrollments (id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER NOT NULL, student_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', reject_reason TEXT NOT NULL DEFAULT '', requested_at INTEGER NOT NULL, decided_at INTEGER);
--> statement-breakpoint
CREATE TABLE materials (id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'published', file_key TEXT, file_name TEXT, file_type TEXT, file_size INTEGER, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE resources (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT 'عمومی', tags TEXT NOT NULL DEFAULT '', uploader_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'pending', file_key TEXT, file_name TEXT, file_type TEXT, file_size INTEGER, external_url TEXT NOT NULL DEFAULT '', download_count INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE moderation (id INTEGER PRIMARY KEY AUTOINCREMENT, resource_id INTEGER NOT NULL, admin_id INTEGER NOT NULL, result TEXT NOT NULL, reason TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE logs (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER, actor_name TEXT NOT NULL DEFAULT 'سامانه', type TEXT NOT NULL, details TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE recovery_codes (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, code TEXT NOT NULL, expires_at INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE exams (id INTEGER PRIMARY KEY AUTOINCREMENT, course_id INTEGER NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', duration_min INTEGER NOT NULL DEFAULT 60, starts_at INTEGER, ends_at INTEGER, status TEXT NOT NULL DEFAULT 'published', created_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE questions (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER NOT NULL, type TEXT NOT NULL, text TEXT NOT NULL, options_json TEXT NOT NULL DEFAULT '[]', correct_index INTEGER, points REAL NOT NULL DEFAULT 1);
--> statement-breakpoint
CREATE TABLE attempts (id INTEGER PRIMARY KEY AUTOINCREMENT, exam_id INTEGER NOT NULL, student_id INTEGER NOT NULL, started_at INTEGER NOT NULL, submitted_at INTEGER, status TEXT NOT NULL DEFAULT 'in_progress', mcq_score REAL, total_score REAL, max_score REAL NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE answers (id INTEGER PRIMARY KEY AUTOINCREMENT, attempt_id INTEGER NOT NULL, question_id INTEGER NOT NULL, selected_index INTEGER, text TEXT NOT NULL DEFAULT '', score REAL);

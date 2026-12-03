-- Riwayat pelanggaran ujian CBT per kejadian (jenis keluar layar, platform,
-- durasi) untuk ditampilkan ke pengawas. Server juga membuatnya otomatis bila
-- belum ada (ensureExamSecuritySchema di server/router/cbt/RouterExam.js).

ALTER TABLE cbt.c_exam_attendance
    ADD COLUMN IF NOT EXISTS away_reason varchar(32);

CREATE TABLE IF NOT EXISTS cbt.c_exam_violation_log (
    id bigserial PRIMARY KEY,
    exam_id integer NOT NULL REFERENCES cbt.c_exam(id) ON DELETE CASCADE,
    student_id integer NOT NULL REFERENCES public.u_students(user_id) ON DELETE CASCADE,
    reason varchar(32) NOT NULL DEFAULT 'unknown',
    platform varchar(16) NOT NULL DEFAULT 'web',
    user_agent text,
    started_at timestamptz NOT NULL DEFAULT NOW(),
    ended_at timestamptz,
    counted boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_exam_violation_log_student
    ON cbt.c_exam_violation_log (exam_id, student_id, started_at DESC);

-- Paling banyak satu kejadian terbuka per siswa per ujian.
CREATE UNIQUE INDEX IF NOT EXISTS uq_exam_violation_log_open
    ON cbt.c_exam_violation_log (exam_id, student_id)
    WHERE ended_at IS NULL;

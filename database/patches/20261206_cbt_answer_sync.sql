-- Sinkron jawaban CBT dari perangkat siswa.
-- Juga ditambahkan otomatis oleh ensureExamSecuritySchema (server/router/cbt/RouterExam.js).

-- Nomor urut perubahan jawaban dari perangkat: kiriman yang lebih lama
-- (kirim ulang, dua tab, pindah perangkat) tidak menimpa jawaban yang lebih baru.
ALTER TABLE cbt.c_student_answer
    ADD COLUMN IF NOT EXISTS client_seq bigint;

-- Jumlah jawaban yang masih tertunda di perangkat siswa (dilaporkan bersama
-- ping koneksi, tampil di tab Kehadiran).
ALTER TABLE cbt.c_exam_attendance
    ADD COLUMN IF NOT EXISTS net_pending_answers integer;

-- Jawaban susulan: tiba setelah waktu ujian + masa tenggang habis atau setelah
-- ujian ditutup, atau diimpor pengawas dari file cadangan siswa.
-- Tidak dinilai sampai guru menerimanya.
-- source: late | import. decision: NULL (menunggu) | accepted | rejected | superseded.
CREATE TABLE IF NOT EXISTS cbt.c_student_answer_late (
    id bigserial PRIMARY KEY,
    exam_id integer NOT NULL REFERENCES cbt.c_exam(id) ON DELETE CASCADE,
    student_id integer NOT NULL REFERENCES public.u_students(user_id) ON DELETE CASCADE,
    question_id integer NOT NULL REFERENCES cbt.c_question(id) ON DELETE CASCADE,
    attempt_id integer,
    answer_json jsonb,
    score_obtained numeric(6,2),
    client_seq bigint NOT NULL DEFAULT 0,
    answered_at timestamptz,
    source varchar(16) NOT NULL DEFAULT 'late',
    received_at timestamptz NOT NULL DEFAULT NOW(),
    decision varchar(16),
    decided_by integer REFERENCES public.u_users(id) ON DELETE SET NULL,
    decided_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_student_answer_late
    ON cbt.c_student_answer_late (exam_id, student_id, question_id, client_seq);

CREATE INDEX IF NOT EXISTS idx_student_answer_late_pending
    ON cbt.c_student_answer_late (exam_id, student_id)
    WHERE decision IS NULL;

-- Soal Benar / Salah dengan beberapa pernyataan. Tiap pernyataan disimpan
-- sebagai satu baris c_question_options (content = pernyataan, is_correct =
-- kunci, score_point = poin pernyataan). Opsi soal lain tetap NULL.
-- Server juga menambahkannya otomatis bila belum ada
-- (ensureOptionScoreColumn di server/router/cbt/trueFalse.js).

ALTER TABLE cbt.c_question_options
    ADD COLUMN IF NOT EXISTS score_point numeric(6,2);

-- Kualitas koneksi siswa saat ujian (indikator sinyal di tab Kehadiran).
-- Juga ditambahkan otomatis oleh ensureExamSecuritySchema (RouterExam.js).
ALTER TABLE cbt.c_exam_attendance
    ADD COLUMN IF NOT EXISTS net_rtt_ms integer,
    ADD COLUMN IF NOT EXISTS net_quality varchar(16),
    ADD COLUMN IF NOT EXISTS net_updated_at timestamptz;

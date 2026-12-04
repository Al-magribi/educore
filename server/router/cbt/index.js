import { Router } from "express";
import bank from "./RouterBank.js";
import question from "./RouterQuestion.js";
import exam from "./RouterExam.js";
import examAi from "./RouterExamAi.js";
import questionAi from "./RouterQuestionAi.js";
import mobile from "./mobile/index.js";
import { ensureOptionScoreColumn } from "./trueFalse.js";

const RouterCbt = Router();

// Kolom poin pernyataan Benar/Salah (c_question_options.score_point) dibaca
// oleh hampir semua route CBT; pastikan ada sekali per proses.
RouterCbt.use((req, res, next) => {
  ensureOptionScoreColumn().then(() => next(), next);
});

RouterCbt.use(bank);
RouterCbt.use(question);
RouterCbt.use(exam);
RouterCbt.use(examAi);
RouterCbt.use(questionAi);
// Aplikasi Android siswa: /api/cbt/mobile/* (mobile/docs/RANCANGAN.md §4.6).
RouterCbt.use("/mobile", mobile);

export default RouterCbt;

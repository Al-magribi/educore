import { Router } from "express";
import dashboard from "./RouterDash.js";
import alquran from "./RouterAlquran.js";
import target from "./RouterTarget.js";
import halaqoh from "./RouterHalaqoh.js";
import report from "./RouterReport.js";
import mobile from "./mobile/index.js";

const RouterTahfiz = Router();

// Aplikasi Android orang tua: /api/tahfiz/mobile/*. Dipasang lebih dulu agar
// tidak tertangkap router lain.
RouterTahfiz.use("/mobile", mobile);
RouterTahfiz.use(dashboard);
RouterTahfiz.use(alquran);
RouterTahfiz.use(target);
RouterTahfiz.use(halaqoh);
RouterTahfiz.use(report);

export default RouterTahfiz;

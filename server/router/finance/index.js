import { Router } from "express";
import monthly from "./RouterMonthly.js";
import others from "./RouterOthers.js";
import transaction from "./RouterTransaction.js";
import parentTransaction from "./RouterParentTransaction.js";
import dashboard from "./RouterDash.js";
import saving from "./RouterSaving.js";
import contribution from "./RouterContribution.js";
import setting from "./RouterSetting.js";
import scholarship from "./RouterScholarship.js";
import expense from "./RouterExpense.js";
import honorarium from "./RouterHonorarium.js";
import honorariumPayroll from "./RouterHonorariumPayroll.js";
import report from "./RouterReport.js";
import financeStaff from "./RouterFinanceStaff.js";
import mobile from "./mobile/index.js";

const RouterFinance = Router();

// Aplikasi Android orang tua: /api/finance/mobile/*. Dipasang lebih dulu agar
// tidak tertangkap router lain.
RouterFinance.use("/mobile", mobile);
RouterFinance.use(dashboard);
RouterFinance.use(monthly);
RouterFinance.use(others);
RouterFinance.use(transaction);
RouterFinance.use(parentTransaction);
RouterFinance.use(saving);
RouterFinance.use(contribution);
RouterFinance.use(setting);
RouterFinance.use(scholarship);
RouterFinance.use(expense);
RouterFinance.use(honorarium);
RouterFinance.use(honorariumPayroll);
RouterFinance.use(report);
RouterFinance.use(financeStaff);

export default RouterFinance;

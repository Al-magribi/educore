import { Router } from "express";
import lms from "./RouterLms.js";
import Attendance from "./RouterAttendance.js";
import AttendanceTelegram from "./RouterAttendanceTelegram.js";
import AttendanceHoliday from "./RouterAttendanceHoliday.js";
import ClassAttendance from "./RouterClassAttendance.js";
import grading from "./RouterGrading.js";
import recap from "./RouterRecap.js";
import leger from "./RouterLeger.js";
import parent from "./RouterParent.js";
import point from "./RouterPoint.js";
import task from "./RouterTask.js";
import schedule from "./RouterSchedule.js";
import duty from "./RouterDuty.js";
import journal from "./RouterJournal.js";
import staffAssignment from "./RouterStaffAssignment.js";
import teachingModule from "./RouterTeachingModule.js";
import tu from "./RouterTu.js";
import mobile from "./mobile/index.js";

const RouterLms = Router();

// Aplikasi Android siswa & orang tua: /api/lms/mobile/*. Dipasang lebih dulu
// agar tidak tertangkap route berparameter di router lain.
RouterLms.use("/mobile", mobile);
RouterLms.use(lms);
RouterLms.use(Attendance);
RouterLms.use(AttendanceTelegram);
RouterLms.use(AttendanceHoliday);
RouterLms.use(ClassAttendance);
RouterLms.use(grading);
RouterLms.use(recap);
RouterLms.use(leger);
RouterLms.use(parent);
RouterLms.use(point);
RouterLms.use(task);
RouterLms.use(schedule);
RouterLms.use(duty);
RouterLms.use(journal);
RouterLms.use(staffAssignment);
RouterLms.use(teachingModule);
RouterLms.use(tu);

export default RouterLms;

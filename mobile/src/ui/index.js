// Komponen UI bersama (mobile/CLAUDE.md §4). Pakai ini sebelum menulis StyleSheet sendiri.
export { default as AppText } from "./AppText";
export { default as AttendanceSummary, attendanceRate } from "./AttendanceSummary";
export { default as AttendanceTodayCard, describeAttendance } from "./AttendanceTodayCard";
export { default as BrandLogo } from "./BrandLogo";
export { default as Button } from "./Button";
export { default as Card } from "./Card";
export { default as ChildSwitcher, displayName, initialsOf } from "./ChildSwitcher";
export { default as InlineAlert } from "./InlineAlert";
export { default as OfflineBanner } from "./OfflineBanner";
export { default as ProgressBar } from "./ProgressBar";
export { default as SchoolLogo } from "./SchoolLogo";
export { default as Screen } from "./Screen";
export { default as ScreenHeader } from "./ScreenHeader";
export { default as SegmentedSwitch } from "./SegmentedSwitch";
export { default as Skeleton, SkeletonBlock } from "./Skeleton";
export { EmptyState, ErrorState } from "./StateView";
export { ATTENDANCE_STATUS, default as StatusBadge, getStatusMeta } from "./StatusBadge";
export { default as TextField } from "./TextField";

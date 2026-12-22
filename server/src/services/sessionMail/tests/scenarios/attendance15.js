export default {
  templateKey: "attendance_milestone_15",
  eventType: "attendance_milestone",
  label: "Fifteen submitted sessions",
  description: "Simulates a fifteen-session positive streak.",
  data: {
    attendanceStreak: 15,
    milestone: 15,
    attendanceCount: 15,
    sessionNumber: 15,
    missedCount: 0,
    consecutiveMissedCount: 0,
  },
};

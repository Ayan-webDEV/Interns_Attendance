export default {
  templateKey: "attendance_milestone_4",
  eventType: "attendance_milestone",
  label: "Four submitted sessions",
  description: "Simulates a four-session positive streak.",
  data: {
    attendanceStreak: 4,
    milestone: 4,
    attendanceCount: 4,
    sessionNumber: 4,
    missedCount: 0,
    consecutiveMissedCount: 0,
  },
};

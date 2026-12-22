export default {
  templateKey: "missed_consecutive_4",
  eventType: "attendance_four_consecutive_missed",
  label: "Four consecutive missed sessions",
  description: "Simulates four consecutive missed sessions.",
  data: {
    missedCount: 4,
    consecutiveMissedCount: 4,
    attendanceStreak: 0,
    sessionNumber: 8,
    rejectionReason: "Sample attendance review scenario.",
  },
};

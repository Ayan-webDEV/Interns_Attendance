export default {
  templateKey: "missed_session_2",
  eventType: "attendance_second_missed",
  label: "Second missed session warning",
  description: "Simulates two consecutive missed sessions.",
  data: {
    missedCount: 2,
    consecutiveMissedCount: 2,
    attendanceStreak: 0,
    sessionNumber: 6,
    rejectionReason: "Sample rejection reason for testing.",
  },
};

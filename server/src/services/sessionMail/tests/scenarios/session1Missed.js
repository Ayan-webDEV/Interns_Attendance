export default {
  templateKey: "missed_session_1",
  eventType: "attendance_first_missed",
  label: "First missed session warning",
  description: "Simulates an intern missing their first session.",
  data: {
    missedCount: 1,
    consecutiveMissedCount: 1,
    attendanceStreak: 4,
    sessionNumber: 5,
    rejectionReason: "",
  },
};

export default {
  templateKey: "internship_completed",
  eventType: "internship_completed",

  label: "Internship completion & certification",

  description:
    "Tests congratulations, personal internship details, actual attendance statistics, certification instructions, policy links and Contact Admin.",

  data: {
    completionDate: "20 December 2026",

    whatsappGroupName: "QA Test Group",

    whatsappGroupCode: "QA-TEST-2026",

    groupCode: "QA-TEST-2026",

    groupName: "QA Test Group",
    domain: "Web Development",
    workMode: "Remote",
    internshipDuration: "3 months",

    // Synthetic attendance records for TESTING ONLY.
    // The test runner will calculate the statistics from these records.
    // Real completion emails use the intern's actual MongoDB records.
    testAttendanceRecords: [
      {
        dateKey: "2026-12-15",
        sessionNumber: 1,
        status: "approved",
      },
      {
        dateKey: "2026-12-15",
        sessionNumber: 2,
        status: "approved",
      },
      {
        dateKey: "2026-12-16",
        sessionNumber: 1,
        status: "missed",
      },
      {
        dateKey: "2026-12-16",
        sessionNumber: 2,
        status: "rejected",
      },
    ],
  },
};

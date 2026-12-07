import dotenv from "dotenv";

dotenv.config();

// ==========================================
// BREVO CONFIGURATION
// ==========================================

const API_URL = "https://api.brevo.com/v3";

const CONFIG = {
  // apiKey: process.env.BREVO_API_KEY,
  apiKey: process.env.AssessmentBrevo2_API_KEY,

  sender: {
    // name: process.env.BREVO_SENDER_NAME,
    // email: process.env.BREVO_SENDER_EMAIL,
    name: process.env.AssessmentBrevo2_SENDER_NAME,
    email: process.env.AssessmentBrevo2_SENDER_EMAIL,
  },

  // replyTo: process.env.BREVO_REPLY_TO,
  replyTo: process.env.AssessmentBrevo2_REPLY_TO,

  receiver: process.env.TEST_RECEIVER_EMAIL,
};

const HEADERS = {
  "api-key": CONFIG.apiKey || "",
  accept: "application/json",
  "content-type": "application/json",
};

// ==========================================
// VALIDATE CONFIGURATION
// ==========================================

function validateConfig() {
  const required = [
    "BREVO_API_KEY",
    "BREVO_SENDER_NAME",
    "BREVO_SENDER_EMAIL",
    "TEST_RECEIVER_EMAIL",
  ];

  const missing = required.filter((key) => !process.env[key]?.trim());

  if (missing.length > 0) {
    console.error("\n❌ MISSING ENVIRONMENT VARIABLES:");

    missing.forEach((key) => {
      console.error(`   - ${key}`);
    });

    process.exit(1);
  }
}

// ==========================================
// STEP 1: CHECK BREVO API CONNECTION
// ==========================================

async function checkConnection() {
  console.log("\n======================================");
  console.log("       BREVO API CONNECTION TEST");
  console.log("======================================");

  try {
    console.log("\n🔄 Checking API credentials...");

    const response = await fetch(`${API_URL}/account`, {
      method: "GET",
      headers: HEADERS,
      signal: AbortSignal.timeout(15000),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("\n❌ BREVO CONNECTION FAILED");
      console.error("HTTP Status:", response.status);
      console.error("Error:", data);

      return false;
    }

    console.log("\n✅ BREVO API CONNECTED!");
    console.log("Account:", data.email || "Verified");
    console.log("Company:", data.companyName || "N/A");

    return true;
  } catch (error) {
    console.error("\n❌ CONNECTION ERROR:", error.message);
    return false;
  }
}

// ==========================================
// STEP 2: SEND TEST EMAIL
// ==========================================

async function sendTestEmail() {
  console.log("\n======================================");
  console.log("          TEST EMAIL SENDING");
  console.log("======================================");

  const emailData = {
    sender: CONFIG.sender,

    to: [
      {
        email: CONFIG.receiver,
      },
    ],

    ...(CONFIG.replyTo
      ? {
          replyTo: {
            email: CONFIG.replyTo,
          },
        }
      : {}),

    subject: "VELOOP Official - Brevo API Test",

    htmlContent: `
      <!DOCTYPE html>
      <html>
        <body style="
          font-family: Arial, sans-serif;
          padding: 20px;
          background: #f5f5f5;
        ">
          <div style="
            max-width: 500px;
            margin: auto;
            background: white;
            padding: 30px;
            border-radius: 12px;
          ">
            <h2 style="color: #2563eb;">
              VELOOP Official
            </h2>

            <h3>VELoop Consultancy Test for Assessment mail is successfull!</h3>

            <p>Hello,</p>

            <p>
              This is a test email from your MERN
              application using the Brevo API.
            </p>

            <p>
              Your API connection and email request
              have been successfully tested.
            </p>

            <hr />

            <p style="color: #888; font-size: 12px;">
              VELOOP Official | Automated Test
            </p>
          </div>
        </body>
      </html>
    `,
  };

  try {
    console.log("\n🔄 Sending test email...");
    console.log("Sender:", CONFIG.sender.email);
    console.log("Receiver:", CONFIG.receiver);

    const response = await fetch(`${API_URL}/smtp/email`, {
      method: "POST",
      headers: HEADERS,
      body: JSON.stringify(emailData),
      signal: AbortSignal.timeout(20000),
    });

    const data = await response.json();

    if (!response.ok) {
      console.error("\n❌ EMAIL SENDING FAILED");
      console.error("HTTP Status:", response.status);
      console.error("Brevo Response:", data);

      return false;
    }

    console.log("\n✅ EMAIL ACCEPTED BY BREVO!");
    console.log("Message ID:", data.messageId);
    console.log("Sender:", CONFIG.sender.email);
    console.log("Receiver:", CONFIG.receiver);

    console.log("\n📩 Check your inbox and spam folder.");

    return true;
  } catch (error) {
    console.error("\n❌ EMAIL ERROR:", error.message);
    return false;
  }
}

// ==========================================
// STEP 3: MAIN EXECUTION
// ==========================================

async function main() {
  console.log("\n");
  console.log("======================================");
  console.log("       VELOOP BREVO TESTER");
  console.log("======================================");

  validateConfig();

  console.log("\nSender:", CONFIG.sender.email);
  console.log("Receiver:", CONFIG.receiver);

  const connected = await checkConnection();

  if (!connected) {
    console.log("\n❌ TEST STOPPED: API connection failed.");
    process.exitCode = 1;
    return;
  }

  const emailSent = await sendTestEmail();

  console.log("\n======================================");

  if (emailSent) {
    console.log("       TEST COMPLETED SUCCESSFULLY");
  } else {
    console.log("       TEST COMPLETED WITH ERRORS");
    process.exitCode = 1;
  }

  console.log("======================================\n");
}

// ==========================================
// EXECUTE
// ==========================================

main().catch((error) => {
  console.error("\n❌ UNEXPECTED ERROR:", error);
  process.exitCode = 1;
});

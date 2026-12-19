import mongoose from "mongoose";

let sessionMailConnection = null;
let connectionPromise = null;

export async function connectSessionMailDB() {
  const uri = String(process.env.SESSION_MONGODB_URI || "").trim();

  if (!uri || uri.includes("YOUR_USERNAME")) {
    console.warn(
      "[SessionMailDB] SESSION_MONGODB_URI not configured. Feature disabled.",
    );
    return null;
  }

  if (sessionMailConnection?.readyState === 1) {
    return sessionMailConnection;
  }

  if (connectionPromise) {
    return connectionPromise;
  }

  connectionPromise = (async () => {
    const connection = mongoose.createConnection(uri, {
      serverSelectionTimeoutMS: 15000,
      connectTimeoutMS: 15000,
      maxPoolSize: 10,
      minPoolSize: 0,
      autoIndex: process.env.NODE_ENV !== "production",
    });

    connection.on("connected", () => {
      console.log(`[SessionMailDB] Connected: ${connection.name}`);
    });

    connection.on("error", (error) => {
      console.error("[SessionMailDB] Connection error:", error.message);
    });

    connection.on("disconnected", () => {
      console.warn("[SessionMailDB] Disconnected.");
    });

    await connection.asPromise();

    sessionMailConnection = connection;

    return connection;
  })();

  try {
    return await connectionPromise;
  } catch (error) {
    connectionPromise = null;
    sessionMailConnection = null;
    throw error;
  }
}

export function getSessionMailConnection() {
  if (!sessionMailConnection || sessionMailConnection.readyState !== 1) {
    const error = new Error("Session mail database is unavailable.");

    error.status = 503;
    error.code = "SESSION_MAIL_DB_UNAVAILABLE";

    throw error;
  }

  return sessionMailConnection;
}

export async function disconnectSessionMailDB() {
  if (sessionMailConnection) {
    await sessionMailConnection.close();

    sessionMailConnection = null;
    connectionPromise = null;
  }
}

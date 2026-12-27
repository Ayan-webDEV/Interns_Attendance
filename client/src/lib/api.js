// const API_URL = (
//   import.meta.env.API_URL || "https://interns-attendance-mig.onrender.com/api"
// ).replace(/\/$/, "");
// export async function api(path, { token, ...options } = {}) {
//   const res = await fetch(`${API_URL}${path}`, {
//     ...options,
//     headers: {
//       "Content-Type": "application/json",
//       ...(token ? { Authorization: `Bearer ${token}` } : {}),
//       ...(options.headers || {}),
//     },
//   });
//   const data = await res
//     .json()
//     .catch(() => ({ message: "Unexpected server response." }));
//   if (!res.ok)
//     throw new Error(data.message || `Request failed (${res.status})`);
//   return data;
// }
// export const apiUrl = API_URL;

// const API_URL = (
//   import.meta.env.API_URL ||
//   "https://interns-attendance-mig.onrender.com/api"
// ).replace(/\/$/, "");

// const API_URL = (
//   import.meta.env.API_URL ||
//   import.meta.env.VITE_API_URL ||
//   import.meta.env.API_URL ||
//   "https://interns-attendance-mig.onrender.com/api"
// ).replace(/\/$/, "");

function normalizeApiBaseUrl(value) {
  const baseUrl = String(value || "")
    .trim()
    .replace(/\/+$/, "");

  if (!baseUrl) return "";

  return /\/api$/i.test(baseUrl) ? baseUrl : `${baseUrl}/api`;
}

const API_URL = normalizeApiBaseUrl(
  import.meta.env.API_URL ||
    import.meta.env.VITE_API_URL ||
    (import.meta.env.DEV
      ? "http://localhost:5000"
      : "https://interns-attendance-mig.onrender.com"),
);

export async function api(path, { token, ...options } = {}) {
  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({
    message: "Unexpected server response.",
  }));

  if (!res.ok) {
    throw new Error(data.message || `Request failed (${res.status})`);
  }

  return data;
}

export const apiUrl = API_URL;

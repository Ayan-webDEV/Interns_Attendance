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

const API_URL = (
  import.meta.env.API_URL ||
  import.meta.env.VITE_API_URL ||
  import.meta.env.API_URL ||
  "https://interns-attendance-mig.onrender.com/api"
).replace(/\/$/, "");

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

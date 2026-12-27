// const API_URL =
//   // import.meta.env.API_URL || "https://interns-attendance.onrender.com/api"
//   (import.meta.env.API_URL || "http://localhost:5000/api").replace(/\/$/, "");
// export const tokenStore = {
//   get: () => localStorage.getItem("vlr_token"),
//   set: (v) => localStorage.setItem("vlr_token", v),
//   clear: () => localStorage.removeItem("vlr_token"),
// };
// export async function api(path, options = {}) {
//   const headers = {
//     ...(options.body instanceof FormData
//       ? {}
//       : { "Content-Type": "application/json" }),
//     ...(tokenStore.get()
//       ? { Authorization: `Bearer ${tokenStore.get()}` }
//       : {}),
//     ...(options.headers || {}),
//   };
//   const res = await fetch(`${API_URL}${path}`, {
//     ...options,
//     headers,
//     body:
//       options.body &&
//       !(options.body instanceof FormData) &&
//       typeof options.body !== "string"
//         ? JSON.stringify(options.body)
//         : options.body,
//   });
//   const type = res.headers.get("content-type") || "";
//   if (!res.ok) {
//     const data = type.includes("json")
//       ? await res.json().catch(() => ({}))
//       : { message: await res.text() };

//     const error = new Error(data.message || `Request failed (${res.status})`);
//     error.status = res.status;
//     // error.code = data.code || undefined;
//     // error.details = data.errors || undefined;
//     error.code = data.code || undefined;
//     error.details = data.errors || undefined;
//     error.data = data;
//     throw error;
//   }
//   if (type.includes("text/csv")) return res.blob();
//   return type.includes("json") ? res.json() : res.text();
// }
// export function saveBlob(blob, name = "VELOop-export.csv") {
//   const url = URL.createObjectURL(blob);
//   const a = document.createElement("a");
//   a.href = url;
//   a.download = name;
//   a.click();
//   URL.revokeObjectURL(url);
// }

// const API_URL = (
//   import.meta.env.API_URL ||
//   import.meta.env.VITE_API_URL ||
//   (import.meta.env.DEV
//     ? "http://localhost:5000/api"
//     : // : "https://interns-attendance.onrender.com/api")
//       "https://interns-attendance-mig.onrender.com/api")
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

export const tokenStore = {
  get: () => localStorage.getItem("vlr_token"),
  set: (value) => localStorage.setItem("vlr_token", value),
  clear: () => localStorage.removeItem("vlr_token"),
};

export async function api(path, options = {}) {
  const headers = {
    ...(options.body instanceof FormData
      ? {}
      : { "Content-Type": "application/json" }),
    ...(tokenStore.get()
      ? { Authorization: `Bearer ${tokenStore.get()}` }
      : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    body:
      options.body &&
      !(options.body instanceof FormData) &&
      typeof options.body !== "string"
        ? JSON.stringify(options.body)
        : options.body,
  });

  const type = res.headers.get("content-type") || "";

  if (!res.ok) {
    const data = type.includes("json")
      ? await res.json().catch(() => ({}))
      : { message: await res.text() };

    const error = new Error(data.message || `Request failed (${res.status})`);

    error.status = res.status;
    error.code = data.code || undefined;
    error.details = data.errors || undefined;
    error.data = data;

    throw error;
  }

  // if (
  //   type.includes("text/csv") ||
  //   type.includes("spreadsheetml") ||
  //   type.includes("application/octet-stream")
  // ) {
  //   return res.blob();
  // }
  if (
    type.includes("text/csv") ||
    type.includes("spreadsheetml") ||
    type.includes("application/octet-stream") ||
    type.includes("application/pdf")
  ) {
    return res.blob();
  }

  return type.includes("json") ? res.json() : res.text();
}

export function saveBlob(blob, name = "VELOop-export.xlsx") {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = name;

  document.body.appendChild(a);
  a.click();
  a.remove();

  URL.revokeObjectURL(url);
}

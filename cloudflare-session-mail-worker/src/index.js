function constantTimeEqual(left, right) {
  const a = new TextEncoder().encode(String(left || ""));
  const b = new TextEncoder().encode(String(right || ""));

  if (a.length !== b.length) return false;

  let difference = 0;

  for (let index = 0; index < a.length; index += 1) {
    difference |= a[index] ^ b[index];
  }

  return difference === 0;
}

async function callBackend(env, metadata = {}) {
  const apiBaseUrl = String(env.API_BASE_URL || "")
    .trim()
    .replace(/\/+$/, "");

  const workerSecret = String(env.WORKER_SECRET || "").trim();

  if (!apiBaseUrl) {
    throw new Error("Cloudflare API_BASE_URL is not configured.");
  }

  if (!workerSecret) {
    throw new Error("Cloudflare WORKER_SECRET is not configured.");
  }

  const response = await fetch(`${apiBaseUrl}/api/session-mails/worker/tick`, {
    method: "POST",

    headers: {
      "content-type": "application/json",
      "x-session-mail-worker-secret": workerSecret,
    },

    body: JSON.stringify({
      source: "cloudflare-cron",
      cron: metadata.cron || "",
      scheduledTime: metadata.scheduledTime || null,
      maxMessages: 12,
    }),
  });

  const responseText = await response.text();

  let responseData = {};

  try {
    responseData = responseText ? JSON.parse(responseText) : {};
  } catch {
    responseData = {
      message: responseText.slice(0, 1000),
    };
  }

  if (!response.ok) {
    throw new Error(
      `Backend returned HTTP ${response.status}: ${
        responseData.message || responseText.slice(0, 500)
      }`,
    );
  }

  return {
    status: response.status,
    data: responseData,
  };
}

export default {
  /**
   * Cloudflare scheduled invocation.
   * The Worker only triggers the backend; Brevo credentials never
   * leave the backend.
   */
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      callBackend(env, {
        cron: controller.cron,
        scheduledTime: controller.scheduledTime,
      })
        .then((result) => {
          console.log(
            "[VELoop Session Mail] Backend cycle completed:",
            JSON.stringify(result.data?.result || {}),
          );
        })
        .catch((error) => {
          console.error(
            "[VELoop Session Mail] Backend trigger failed:",
            error?.message || String(error),
          );
        }),
    );
  },

  /**
   * Small health endpoint and protected manual trigger.
   *
   * GET  /health
   * POST /run
   */
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/health") {
      return new Response(
        JSON.stringify({
          success: true,
          worker: "veloop-session-mail",
          status: "active",
        }),
        {
          headers: {
            "content-type": "application/json",
          },
        },
      );
    }

    if (request.method === "POST" && url.pathname === "/run") {
      const expected = String(env.WORKER_SECRET || "");
      const received = String(request.headers.get("x-worker-secret") || "");

      if (!expected || !constantTimeEqual(expected, received)) {
        return new Response(
          JSON.stringify({
            success: false,
            message: "Unauthorized Worker request.",
          }),
          {
            status: 401,
            headers: {
              "content-type": "application/json",
            },
          },
        );
      }

      try {
        const result = await callBackend(env, {
          cron: "manual-test",
          scheduledTime: Date.now(),
        });

        return new Response(
          JSON.stringify({
            success: true,
            message: "Backend session-mail cycle completed.",
            result: result.data,
          }),
          {
            status: 200,
            headers: {
              "content-type": "application/json",
            },
          },
        );
      } catch (error) {
        return new Response(
          JSON.stringify({
            success: false,
            message: error?.message || "Worker request failed.",
          }),
          {
            status: 502,
            headers: {
              "content-type": "application/json",
            },
          },
        );
      }
    }

    return new Response("Not found", {
      status: 404,
    });
  },
};

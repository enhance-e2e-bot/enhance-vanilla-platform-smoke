const port = 8169;
let accountCount = 0;
let detailCount = 0;

function json(data) {
  return new Response(JSON.stringify(data), {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "*",
      "Content-Type": "application/json"
    }
  });
}

function empty(status = 204) {
  return new Response(null, {
    status,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Headers": "*"
    }
  });
}

const server = Bun.serve({
  port,
  fetch(request, server) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return empty();

    if (url.pathname === "/api/account") {
      accountCount += 1;
      return json({
        label: `real backend platform account #${accountCount} · Québec 東京 Málaga`,
        route: url.searchParams.get("route"),
        sentinel: "backend-secret-platform-adversarial-8169"
      });
    }

    if (url.pathname === "/api/detail") {
      detailCount += 1;
      return json({
        label: `real backend platform detail #${detailCount} · Reykjavík Zürich 台北`,
        sentinel: "backend-secret-platform-adversarial-8169"
      });
    }

    if (url.pathname === "/events") {
      const stream = new ReadableStream({
        start(controller) {
          controller.enqueue("data: real backend platform event stream\n\n");
        }
      });
      return new Response(stream, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Content-Type": "text/event-stream"
        }
      });
    }

    if (url.pathname === "/socket") {
      if (server.upgrade(request)) return undefined;
      return new Response("upgrade failed", { status: 400 });
    }

    if (url.pathname === "/oauth/start") {
      return Response.redirect(
        "http://localhost:4257/callback?code=platform-secret-code-8169&API.KEY=platform-api-key-8169&state=platform-state-ok&plain=kept#refresh_token=platform-refresh-token-8169&plainHash=kept",
        302
      );
    }

    return new Response("not found", { status: 404 });
  },
  websocket: {
    open(ws) {
      ws.send("real backend platform websocket");
    }
  }
});

console.log(`Vanilla platform backend on http://localhost:${server.port}`);


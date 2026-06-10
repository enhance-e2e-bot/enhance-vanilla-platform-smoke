import { connectPreview } from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "60817");
const directCsp = (await fetch("http://127.0.0.1:4257/")).headers.get("content-security-policy") || "";
const page = await connectPreview(port);
await page.evaluate(`(async () => {
  if (!navigator.serviceWorker) return;
  const registrations = await navigator.serviceWorker.getRegistrations();
  for (const registration of registrations) {
    if (registration.scope === "http://localhost:4257/") await registration.unregister();
  }
})()`);
await page.send("Page.reload", { ignoreCache: true });
await page.waitFor(`document.querySelector("#backend-socket")?.innerText === "real backend platform websocket"`, 15000);
await page.waitFor(`document.querySelector("#service-worker-result")?.innerText === "service worker owned platform response"`, 15000);
await page.waitFor(`document.querySelector("#worker-result")?.innerText === "Platform worker final HMR label from module worker"`, 10000);
await page.waitFor(`document.querySelector("#platform-heading")?.innerText === "platform adversarial final HMR heading"`, 5000);
await new Promise((resolve) => setTimeout(resolve, 1000));

const runtime = await page.evaluate(`(async () => {
  const overlay = document.querySelector("enhance-overlay");
  const root = overlay?.shadowRoot;
  const registrations = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : [];
  return {
    title: document.title,
    url: location.href,
    heading: document.querySelector("#platform-heading")?.innerText,
    staticAction: document.querySelector("#platform-static-action")?.innerText,
    displayContents: document.querySelector("#platform-display-contents-action")?.innerText,
    shadow: document.querySelector("#platform-shadow-host")?.shadowRoot?.querySelector("#shadow-inner-action")?.innerText,
    svg: document.querySelector("#platform-svg-action")?.innerText,
    frame: document.querySelector("#platform-frame")?.contentDocument?.querySelector("#frame-inner-action")?.innerText,
    backendAccount: document.querySelector("#backend-account")?.innerText,
    backendDetail: document.querySelector("#backend-detail")?.innerText,
    backendEvent: document.querySelector("#backend-event")?.innerText,
    backendSocket: document.querySelector("#backend-socket")?.innerText,
    serviceWorker: document.querySelector("#service-worker-result")?.innerText,
    serviceWorkerController: Boolean(navigator.serviceWorker?.controller),
    serviceWorkerRegistrations: registrations.map((registration) => ({
      scope: registration.scope,
      active: registration.active?.scriptURL || null
    })),
    worker: document.querySelector("#worker-result")?.innerText,
    overlayPresent: Boolean(overlay),
    overlayOpen: overlay?.getAttribute("data-open"),
    overlayButtons: root ? [...root.querySelectorAll("button")].map((button) => ({
      text: button.innerText,
      aria: button.getAttribute("aria-label"),
      title: button.getAttribute("title")
    })) : [],
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-platform-adversarial-8169"),
    bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-platform-secret-8169")
  };
})()`);

const network = page.events
  .filter((event) => event.method === "Network.webSocketCreated" || event.method === "Network.responseReceived" || event.method === "Network.loadingFailed")
  .map((event) => {
    if (event.method === "Network.webSocketCreated") return { method: event.method, url: event.params.url };
    if (event.method === "Network.responseReceived") {
      return {
        method: event.method,
        type: event.params.type,
        status: event.params.response.status,
        url: event.params.response.url,
        headers: event.params.response.headers
      };
    }
    return {
      method: event.method,
      type: event.params.type,
      errorText: event.params.errorText,
      requestId: event.params.requestId
    };
  });

const documentResponse = network.find((event) => event.method === "Network.responseReceived" && event.type === "Document" && event.url.startsWith("http://localhost:4257/"));
const csp = documentResponse?.headers?.["content-security-policy"] || documentResponse?.headers?.["Content-Security-Policy"] || "";

if (!runtime.title.includes("Vanilla Platform Smoke")) {
  throw new Error(`Unexpected title: ${runtime.title}`);
}
if (!runtime.overlayPresent) throw new Error("Overlay is missing");
if (runtime.bodyHasBackendSecret || runtime.bodyHasSourceMapSecret) {
  throw new Error("Sentinel leaked into top document text");
}
if (!directCsp.includes("script-src") || !directCsp.includes("overlay.localhost:18200")) {
  throw new Error(`Fixture direct CSP is missing expected policy: ${directCsp}`);
}
for (const expected of [
  "https://overlay.localhost:18200",
  "wss://overlay.localhost:18200",
  "http://localhost:4257",
  "ws://localhost:4257",
  "http://localhost:8169",
  "ws://localhost:8169"
]) {
  if (!csp.includes(expected)) {
    throw new Error(`Preview navigation CSP is missing ${expected}: ${csp}`);
  }
}
if (
  !network.some(
    (event) =>
      event.method === "Network.webSocketCreated" &&
      (event.url.includes("__enhance_hmr=1") ||
        event.url.startsWith("wss://desktop.enhancelabs.ai:15123/container/") && event.url.includes("/dev-server/?token="))
  )
) {
  throw new Error("Did not observe bridged frontend HMR socket");
}
if (!network.some((event) => event.method === "Network.webSocketCreated" && event.url === "ws://localhost:8169/socket")) {
  throw new Error("Did not observe direct backend WebSocket");
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url.startsWith("http://localhost:8169/api/account"))) {
  throw new Error("Did not observe direct backend account HTTP");
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === "http://localhost:8169/api/detail")) {
  throw new Error("Did not observe direct backend detail HTTP");
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === "http://localhost:8169/events")) {
  throw new Error("Did not observe direct backend EventSource");
}
if (!network.some((event) => event.method === "Network.responseReceived" && event.url === "https://overlay.localhost:18200/src/index.tsx")) {
  throw new Error("Did not observe overlay script load");
}
if (!runtime.serviceWorkerController || !runtime.serviceWorkerRegistrations.some((registration) => registration.active === "http://localhost:4257/app-sw.js")) {
  throw new Error(`App service worker is not active and controlling the page: ${JSON.stringify(runtime.serviceWorkerRegistrations)}`);
}

page.close();
console.log(JSON.stringify({ runtime, directCsp, previewCsp: csp, network }, null, 2));

import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { clickAt, connectPreview } from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "60817");
const mode = process.argv[3] ?? "down";
const screenshotPath = process.argv[4];

async function capture(page, path) {
  if (!path) return null;
  await mkdir(dirname(path), { recursive: true });
  const result = await page.send("Page.captureScreenshot", { format: "png", fromSurface: true });
  await writeFile(path, Buffer.from(result.data, "base64"));
  return path;
}

async function errorState(page) {
  return await page.evaluate(`(() => {
    const overlay = document.querySelector("enhance-overlay");
    const root = overlay?.shadowRoot;
    const reloadButton = [...document.querySelectorAll("button")].find((button) => button.innerText.trim() === "Reload");
    const rect = reloadButton?.getBoundingClientRect();
    const center = rect ? { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 } : null;
    const hit = center ? document.elementFromPoint(center.x, center.y) : null;
    return {
      title: document.title,
      url: location.href,
      body: document.body.innerText,
      hasHostStatusMarker: Boolean(overlay?.hasAttribute("data-host-status-page")),
      overlayPresent: Boolean(overlay),
      overlayButtons: root ? [...root.querySelectorAll("button")].map((button) => button.getAttribute("aria-label") || button.innerText || button.title || "") : [],
      reloadButton: rect ? {
        text: reloadButton.innerText,
        rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
        center,
        hit: hit ? { tag: hit.tagName, text: hit.innerText || hit.textContent || "" } : null
      } : null
    };
  })()`);
}

async function appState(page) {
  return await page.evaluate(`(() => ({
    title: document.title,
    url: location.href,
    heading: document.querySelector("#platform-heading")?.innerText,
    staticAction: document.querySelector("#platform-static-action")?.innerText,
    displayContents: document.querySelector("#platform-display-contents-action")?.innerText,
    shadow: document.querySelector("#platform-shadow-host")?.shadowRoot?.querySelector("#shadow-inner-action")?.innerText,
    svg: document.querySelector("#platform-svg-action")?.innerText,
    dynamic: document.querySelector("#platform-dynamic-action")?.innerText,
    frame: document.querySelector("#platform-frame")?.contentDocument?.querySelector("#frame-inner-action")?.innerText,
    backendAccount: document.querySelector("#backend-account")?.innerText,
    backendEvent: document.querySelector("#backend-event")?.innerText,
    backendSocket: document.querySelector("#backend-socket")?.innerText,
    serviceWorker: document.querySelector("#service-worker-result")?.innerText,
    worker: document.querySelector("#worker-result")?.innerText,
    overlayPresent: Boolean(document.querySelector("enhance-overlay")),
    border: getComputedStyle(document.querySelector(".panel")).borderTopColor,
    hasErrorText: document.body.innerText.includes("Dev server is not reachable"),
    bodyHasBackendSecret: document.body.innerText.includes("backend-secret-platform-adversarial-8169"),
    bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-platform-secret-8169")
  }))()`);
}

const page = await connectPreview(port);

if (mode === "down") {
  await page.evaluate(`(async () => {
    if (!navigator.serviceWorker) return;
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const registration of registrations) {
      if (registration.scope === "http://localhost:4257/") await registration.unregister();
    }
  })()`);
  await page.send("Page.reload", { ignoreCache: true });
  await page.waitFor(`(() => {
    if (!document.body?.innerText.includes("Dev server is not reachable on http://localhost:4257")) return null;
    return document.title.includes("Dev server is not running") ? true : null;
  })()`, 15000);
  await page.waitFor(`(() => {
    const reloadButton = [...document.querySelectorAll("button")].find((button) => button.innerText.trim() === "Reload");
    const rect = reloadButton?.getBoundingClientRect();
    if (!rect) return null;
    const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
    return hit === reloadButton ? true : null;
  })()`, 5000);
  const data = await errorState(page);
  if (!data.body.includes("http://localhost:4257")) throw new Error("Status page did not mention configured port 4257");
  if (data.body.includes("5173")) throw new Error("Status page fell back to Vite default port 5173");
  if (!data.hasHostStatusMarker) throw new Error("Status page overlay marker is missing");
  if (!data.reloadButton) throw new Error("Status page Reload button is missing");
  if (data.reloadButton.hit?.tag !== "BUTTON") throw new Error(`Reload button is not hit-testable: ${JSON.stringify(data.reloadButton.hit)}`);
  page.close();
  console.log(JSON.stringify({ mode, data }, null, 2));
} else if (mode === "recover") {
  const before = await errorState(page);
  if (!before.reloadButton?.center) throw new Error("Cannot recover because Reload button is missing");
  await clickAt(page, before.reloadButton.center.x, before.reloadButton.center.y);
  await page.waitFor(`document.querySelector("#backend-socket")?.innerText === "real backend platform websocket"`, 15000);
  await page.waitFor(`document.querySelector("#service-worker-result")?.innerText === "service worker owned platform response"`, 15000);
  await page.waitFor(`document.querySelector("#worker-result")?.innerText === "Platform worker final HMR label from module worker"`, 10000);
  await page.waitFor(`document.querySelector("#platform-heading")?.innerText === "platform adversarial final HMR heading"`, 5000);
  const data = await appState(page);
  if (!data.title.includes("enhance-local-mode-smoke.GybPPb") || !data.title.includes("Vanilla Platform Smoke")) {
    throw new Error(`Unexpected recovered title: ${data.title}`);
  }
  if (data.hasErrorText) throw new Error("Dev server error text remained after recovery");
  if (!data.overlayPresent) throw new Error("Overlay was missing after recovery");
  if (data.border !== "rgb(123, 90, 166)") throw new Error(`CSS HMR state was not preserved: ${data.border}`);
  if (data.bodyHasBackendSecret || data.bodyHasSourceMapSecret) {
    throw new Error("Sentinel leaked into recovered DOM");
  }
  const screenshot = await capture(page, screenshotPath);
  page.close();
  console.log(JSON.stringify({ mode, before, data, screenshot }, null, 2));
} else {
  page.close();
  throw new Error(`Unknown recovery smoke mode: ${mode}`);
}

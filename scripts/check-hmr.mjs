import { connectPreview } from "./cdp-utils.mjs";

const port = Number(process.argv[2] ?? "60817");
const page = await connectPreview(port);
await page.waitFor(`document.querySelector("#platform-heading")?.innerText === "platform adversarial final HMR heading"`, 10000);
await page.waitFor(`document.querySelector("#backend-socket")?.innerText === "real backend platform websocket"`, 5000);
await page.waitFor(`document.querySelector("#service-worker-result")?.innerText === "service worker owned platform response"`, 5000);
await page.waitFor(`document.querySelector("#worker-result")?.innerText === "Platform worker final HMR label from module worker"`, 10000);

const data = await page.evaluate(`(() => ({
  heading: document.querySelector("#platform-heading")?.innerText,
  staticAction: document.querySelector("#platform-static-action")?.innerText,
  displayContents: document.querySelector("#platform-display-contents-action")?.innerText,
  shadow: document.querySelector("#platform-shadow-host")?.shadowRoot?.querySelector("#shadow-inner-action")?.innerText,
  svg: document.querySelector("#platform-svg-action")?.innerText,
  dynamic: document.querySelector("#platform-dynamic-action")?.innerText,
  dialog: document.querySelector("#platform-dialog-action")?.innerText,
  popover: document.querySelector("#platform-popover-action")?.innerText,
  frame: document.querySelector("#platform-frame")?.contentDocument?.querySelector("#frame-inner-action")?.innerText,
  backendAccount: document.querySelector("#backend-account")?.innerText,
  backendDetail: document.querySelector("#backend-detail")?.innerText,
  backendEvent: document.querySelector("#backend-event")?.innerText,
  backendSocket: document.querySelector("#backend-socket")?.innerText,
  serviceWorker: document.querySelector("#service-worker-result")?.innerText,
  worker: document.querySelector("#worker-result")?.innerText,
  border: getComputedStyle(document.querySelector(".panel")).borderTopColor,
  bodyHasBackendSecret: document.body.innerText.includes("backend-secret-platform-adversarial-8169"),
  bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-platform-secret-8169")
}))()`);

if (data.border !== "rgb(123, 90, 166)") throw new Error(`CSS HMR did not apply: ${data.border}`);
if (data.bodyHasBackendSecret || data.bodyHasSourceMapSecret) throw new Error("Sentinel leaked after HMR");

page.close();
console.log(JSON.stringify(data, null, 2));

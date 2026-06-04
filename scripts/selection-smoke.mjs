import {
  clearComposer,
  clickAt,
  clickOverlayButton,
  clickPageTarget,
  connectPreview,
  ensureInspectorOff,
  frameTargetRect,
  shadowTargetRect,
  storeSummary,
  targetRect
} from "./cdp-utils.mjs";

function findLatest(contextPills, expected) {
  for (let index = contextPills.length - 1; index >= 0; index -= 1) {
    const pill = contextPills[index];
    if (pill.selector === expected || (pill.xml || "").includes(expected)) return pill;
  }
  return contextPills.at(-1) || {};
}

async function selectResolvedTarget(page, label, expected, resolveTarget) {
  await ensureInspectorOff(page);
  await ensureStageClosed(page);
  const before = await storeSummary(page);
  await clickOverlayButton(page, ["Inspect Element", "Enable inspector"]);
  await page.waitFor(`(() => {
    const root = document.querySelector("enhance-overlay")?.shadowRoot;
    return [...(root?.querySelectorAll("button") || [])].some((button) => {
      if (button.getAttribute("aria-label") !== "Disable inspector") return false;
      const rect = button.getBoundingClientRect();
      const style = getComputedStyle(button);
      return rect.width > 0 && rect.height > 0 && style.display !== "none" && style.visibility !== "hidden" && style.pointerEvents !== "none";
    });
  })()`, 5000);

  const rect = await resolveTarget();
  if (!rect) throw new Error(`Missing target for ${label}`);
  await clickAt(page, rect.center.x, rect.center.y);
  const count = await page.waitFor(`(() => {
    function getActiveSessionId() {
      const sessionParam = new URLSearchParams(location.search).get("session") || "";
      if (sessionParam) {
        const separatorIndex = sessionParam.indexOf(":");
        return separatorIndex === -1 ? sessionParam : sessionParam.slice(separatorIndex + 1);
      }
      const activeSessionKey = Object.keys(sessionStorage).find((key) => key.startsWith("enhance-active-session-"));
      return activeSessionKey ? sessionStorage.getItem(activeSessionKey) || "" : "";
    }
    const sessionId = getActiveSessionId();
    const key = sessionId ? "enhance.session." + sessionId + ".pills.v1" : "";
    if (!key) return null;
    const store = JSON.parse(localStorage.getItem(key) || "null");
    if (!store) return null;
    const contextPills = [];
    function visit(node) {
      if (!node || typeof node !== "object") return;
      if (node.type === "contextPill") contextPills.push(node.attrs);
      for (const child of node.content || []) visit(child);
    }
    visit(store.composerDoc);
    const expected = ${JSON.stringify(expected)};
    const hasExpected = contextPills.some((pill) => pill.selector === expected || (pill.xml || "").includes(expected));
    return hasExpected && contextPills.length >= ${before.contextPills.length} ? contextPills.length : null;
  })()`, 8000);
  await new Promise((resolve) => setTimeout(resolve, 500));
  const store = await storeSummary(page);
  return { label, target: rect, composerCount: count, expected, latestContextPill: findLatest(store.contextPills, expected), store };
}

async function selectTarget(page, label, selector, expected, index = 0) {
  return await selectResolvedTarget(page, label, expected, () => targetRect(page, selector, index));
}

async function home(page) {
  await ensureInspectorOff(page);
  await page.send("Page.navigate", { url: "http://localhost:4257/" });
  await page.waitFor(`document.querySelector("#backend-socket")?.innerText === "real backend platform websocket"`, 15000);
  await page.waitFor(`document.querySelector("#service-worker-result")?.innerText === "service worker owned platform response"`, 15000);
  await page.waitFor(`document.querySelector("#platform-heading")?.innerText === "platform adversarial final HMR heading"`, 5000);
}

async function ensureStageOpen(page) {
  const isOpen = await page.evaluate(`document.querySelector("enhance-overlay")?.getAttribute("data-open") === "true"`);
  if (isOpen) return;
  await clickOverlayButton(page, ["Open Enhance chat"]);
  await page.waitFor(`document.querySelector("enhance-overlay")?.getAttribute("data-open") === "true"`, 5000);
}

async function ensureStageClosed(page) {
  const isOpen = await page.evaluate(`document.querySelector("enhance-overlay")?.getAttribute("data-open") === "true"`);
  if (!isOpen) return;
  await clickOverlayButton(page, ["Minimize"]);
  await page.waitFor(`document.querySelector("enhance-overlay")?.getAttribute("data-open") === "false"`, 5000);
}

async function overlayButtonRectMatching(page, expression) {
  return await page.evaluate(`(() => {
    const root = document.querySelector("enhance-overlay")?.shadowRoot;
    if (!root) return null;
    const buttons = [...root.querySelectorAll("button")];
    const button = buttons.find((button) => {
      const label = button.getAttribute("aria-label") || button.innerText || button.textContent || "";
      return (${expression})(label, button);
    });
    if (!button) return null;
    const rect = button.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  })()`);
}

async function waitForOverlayButtonRectMatching(page, expression, label) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < 8000) {
    const rect = await overlayButtonRectMatching(page, expression);
    if (rect) return rect;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${label} not found`);
}

async function startFreshSession(page) {
  await ensureInspectorOff(page);
  await ensureStageOpen(page);
  const beforeSession = await page.evaluate(`new URLSearchParams(location.search).get("session") || ""`);

  const trigger = await waitForOverlayButtonRectMatching(
    page,
    `(label, button) => button.classList.contains("session-menu__sess-row")`,
    "Session menu trigger"
  );
  const isExpanded = await page.evaluate(`(() => {
    const root = document.querySelector("enhance-overlay")?.shadowRoot;
    return root?.querySelector(".session-menu__sess-row")?.getAttribute("aria-expanded") === "true";
  })()`);
  if (!isExpanded) {
    await clickAt(page, trigger.x + trigger.width / 2, trigger.y + trigger.height / 2);
    await page.waitFor(`!!document.querySelector("enhance-overlay")?.shadowRoot?.querySelector(".session-menu__popover")`, 5000);
  }

  const createButton = await waitForOverlayButtonRectMatching(
    page,
    `(label) => label.startsWith("New session (")`,
    "New session button"
  );
  await clickAt(page, createButton.x + createButton.width / 2, createButton.y + createButton.height / 2);
  await page.waitFor(`new URLSearchParams(location.search).get("session") !== ${JSON.stringify(beforeSession)}`, 15000);

  const afterSession = await page.evaluate(`new URLSearchParams(location.search).get("session") || ""`);
  await page.waitFor(`(() => {
    const sessionParam = new URLSearchParams(location.search).get("session") || "";
    const separatorIndex = sessionParam.indexOf(":");
    const sessionId = separatorIndex === -1 ? sessionParam : sessionParam.slice(separatorIndex + 1);
    const key = sessionId ? "enhance.session." + sessionId + ".pills.v1" : "";
    const store = key ? JSON.parse(localStorage.getItem(key) || "null") : null;
    return !store || store.composerPillIds.length === 0;
  })()`, 5000);

  return { beforeSession, afterSession };
}

async function verifyOverlayControlsDoNotDismissPageUI(page) {
  await ensureInspectorOff(page);
  await clickPageTarget(page, "#platform-open-popover");
  await page.waitFor(`document.querySelector("#platform-popover")?.matches(":popover-open") === true`, 5000);
  await clickOverlayButton(page, ["Inspect Element", "Enable inspector"]);
  const popoverAfterInspect = await page.waitFor(
    `document.querySelector("#platform-popover")?.matches(":popover-open") === true`,
    3000
  );
  await clickOverlayButton(page, ["Disable inspector"]);
  const popoverAfterDisable = await page.waitFor(
    `document.querySelector("#platform-popover")?.matches(":popover-open") === true`,
    3000
  );
  await page.evaluate(`document.querySelector("#platform-popover")?.hidePopover()`);

  await clickPageTarget(page, "#platform-open-dialog");
  await page.waitFor(`document.querySelector("#platform-dialog")?.open === true`, 5000);
  await clickOverlayButton(page, ["Inspect Element", "Enable inspector"]);
  const dialogAfterInspect = await page.waitFor(`document.querySelector("#platform-dialog")?.open === true`, 3000);
  await clickOverlayButton(page, ["Disable inspector"]);
  const dialogAfterDisable = await page.waitFor(`document.querySelector("#platform-dialog")?.open === true`, 3000);
  await page.evaluate(`document.querySelector("#platform-dialog")?.close()`);

  return {
    popoverAfterInspect,
    popoverAfterDisable,
    dialogAfterInspect,
    dialogAfterDisable
  };
}

const port = Number(process.argv[2] ?? "60817");
const page = await connectPreview(port);

await page.evaluate(`(async () => {
  if (!navigator.serviceWorker) return;
  const registrations = await navigator.serviceWorker.getRegistrations();
  for (const registration of registrations) {
    if (registration.scope === "http://localhost:4257/") await registration.unregister();
  }
})()`);
await page.send("Page.reload", { ignoreCache: true });
await home(page);
const freshSession = await startFreshSession(page);
await home(page);
await clearComposer(page);
await page.waitFor(`(() => {
  function getActiveSessionId() {
    const sessionParam = new URLSearchParams(location.search).get("session") || "";
    if (sessionParam) {
      const separatorIndex = sessionParam.indexOf(":");
      return separatorIndex === -1 ? sessionParam : sessionParam.slice(separatorIndex + 1);
    }
    const activeSessionKey = Object.keys(sessionStorage).find((key) => key.startsWith("enhance-active-session-"));
    return activeSessionKey ? sessionStorage.getItem(activeSessionKey) || "" : "";
  }
  const sessionId = getActiveSessionId();
  const key = sessionId ? "enhance.session." + sessionId + ".pills.v1" : "";
  if (!key) return true;
  const store = JSON.parse(localStorage.getItem(key) || "null");
  return store && store.composerPillIds.length === 0 ? true : null;
})()`, 5000);

const results = [];
results.push(await selectTarget(page, "display contents button", "#platform-display-contents-action", "Platform display contents final HMR action"));
results.push(await selectTarget(page, "svg use element", "#platform-svg-use", "<tag>use</tag>"));
results.push(
  await selectResolvedTarget(page, "open shadow button", "Platform shadow final HMR action", () =>
    shadowTargetRect(page, "#platform-shadow-host", "#shadow-inner-action")
  )
);
results.push(
  await selectResolvedTarget(page, "same-origin iframe button", "Frame inner final HMR action", () =>
    frameTargetRect(page, "#platform-frame", "#frame-inner-action")
  )
);
results.push(await selectTarget(page, "dynamic initial button", "#platform-dynamic-action", "Platform dynamic final HMR action"));
await clickPageTarget(page, "#platform-dynamic-action");
await page.waitFor(`document.querySelector("#platform-dynamic-action")?.innerText === "Platform dynamic final HMR action replaced"`, 5000);
results.push(await selectTarget(page, "dynamic replaced button", "#platform-dynamic-action", "Platform dynamic final HMR action replaced"));

const clickAwayProof = await verifyOverlayControlsDoNotDismissPageUI(page);

await clickPageTarget(page, "#platform-open-dialog");
await page.waitFor(`document.querySelector("#platform-dialog")?.open === true`, 5000);
results.push(await selectTarget(page, "native dialog button", "#platform-dialog-action", "Platform dialog final HMR action"));
await page.evaluate(`document.querySelector("#platform-dialog")?.close()`);

await clickPageTarget(page, "#platform-open-popover");
await page.waitFor(`document.querySelector("#platform-popover")?.matches(":popover-open") === true`, 5000);
results.push(await selectTarget(page, "native popover button", "#platform-popover-action", "Platform popover final HMR action"));
await page.evaluate(`document.querySelector("#platform-popover")?.hidePopover()`);

results.push(await selectTarget(page, "backend account row", "#backend-account", "real backend platform account"));
results.push(await selectTarget(page, "backend socket row", "#backend-socket", "real backend platform websocket"));
results.push(await selectTarget(page, "service worker row", "#service-worker-result", "service worker owned platform response"));
results.push(await selectTarget(page, "module worker row", "#worker-result", "Platform worker final HMR label from module worker"));

await clickPageTarget(page, "#route-account");
await page.waitFor(`location.pathname.startsWith("/accounts/") && !!document.querySelector("#platform-account-action")`, 8000);
results.push(await selectTarget(page, "account route action", "#platform-account-action", "Platform account final HMR action"));

await clickPageTarget(page, "#route-slow");
await page.waitFor(`location.pathname === "/slow" && !!document.querySelector("#platform-slow-action")`, 8000);
results.push(await selectTarget(page, "slow offscreen action", "#platform-slow-action", "Platform slow final HMR action"));

await clickPageTarget(page, "#route-oauth");
await page.waitFor(`location.pathname === "/callback" && !!document.querySelector("#platform-oauth-action")`, 8000);
const oauthVisible = await page.evaluate(`({
  query: document.querySelector("#platform-oauth-query")?.innerText,
  hash: document.querySelector("#platform-oauth-hash")?.innerText,
  rawUrl: location.href
})`);
results.push(await selectTarget(page, "oauth query", "#platform-oauth-query", "#platform-oauth-query"));
results.push(await selectTarget(page, "oauth hash", "#platform-oauth-hash", "#platform-oauth-hash"));
results.push(await selectTarget(page, "oauth action", "#platform-oauth-action", "Platform OAuth final HMR action"));

await clickPageTarget(page, "#route-home");
await page.waitFor(`location.pathname === "/" && !!document.querySelector("#platform-focus-probe")`, 8000);
const composerBeforeFocus = await storeSummary(page);
await clickPageTarget(page, "#platform-focus-probe");
await page.send("Input.insertText", { text: "platform focus smoke" });
await page.send("Input.dispatchKeyEvent", { type: "keyDown", code: "Tab", key: "Tab" });
await page.send("Input.dispatchKeyEvent", { type: "keyUp", code: "Tab", key: "Tab" });
await new Promise((resolve) => setTimeout(resolve, 300));
const focusProof = await page.evaluate(`(() => {
  const root = document.querySelector("enhance-overlay")?.shadowRoot;
  return {
    inputValue: document.querySelector("#platform-focus-probe")?.value,
    resultText: document.querySelector("#platform-focus-result")?.innerText,
    activeElementId: document.activeElement?.id,
    buildSelected: Boolean(root?.querySelector("[aria-label='Switch to plan mode (Tab)'][aria-pressed='true']")),
    composerText: root?.querySelector("[contenteditable='true']")?.textContent || ""
  };
})()`);
const composerAfterFocus = await storeSummary(page);

const finalStore = await storeSummary(page);
const finalPage = await page.evaluate(`(() => ({
  url: location.href,
  heading: document.querySelector("#platform-heading")?.innerText,
  backendAccount: document.querySelector("#backend-account")?.innerText,
  backendSocket: document.querySelector("#backend-socket")?.innerText,
  serviceWorker: document.querySelector("#service-worker-result")?.innerText,
  worker: document.querySelector("#worker-result")?.innerText,
  border: getComputedStyle(document.querySelector(".panel")).borderTopColor,
  bodyHasBackendSecret: document.body.innerText.includes("backend-secret-platform-adversarial-8169"),
  bodyHasSourceMapSecret: document.body.innerText.includes("source-map-only-platform-secret-8169")
}))()`);

const svgPill = results.find((result) => result.label === "svg use element")?.latestContextPill || {};
const oauthVisibleSafe =
  !oauthVisible.query.includes("platform-secret-code-8169") &&
  !oauthVisible.query.includes("platform-api-key-8169") &&
  !oauthVisible.hash.includes("platform-refresh-token-8169") &&
  oauthVisible.query.includes("plain=kept") &&
  oauthVisible.hash.includes("plainHash=kept");

const checks = {
  displayContentsSelected: (results[0].latestContextPill.xml || "").includes("Platform display contents final HMR action"),
  svgUseSelected: (svgPill.xml || "").includes("<tag>use</tag>") && (svgPill.xml || "").includes("<href>#platform-symbol-check</href>"),
  shadowSelected: (results[2].latestContextPill.xml || "").includes("Platform shadow final HMR action"),
  iframeSelected: (results[3].latestContextPill.xml || "").includes("Frame inner final HMR action"),
  dynamicInitialSelected: (results[4].latestContextPill.xml || "").includes("Platform dynamic final HMR action"),
  dynamicReplacedSelected: (results[5].latestContextPill.xml || "").includes("Platform dynamic final HMR action replaced"),
  overlayControlsDoNotDismissPageUI:
    clickAwayProof.popoverAfterInspect &&
    clickAwayProof.popoverAfterDisable &&
    clickAwayProof.dialogAfterInspect &&
    clickAwayProof.dialogAfterDisable,
  dialogSelected: (results[6].latestContextPill.xml || "").includes("Platform dialog final HMR action"),
  popoverSelected: (results[7].latestContextPill.xml || "").includes("Platform popover final HMR action"),
  backendRowsSelected: (results[8].latestContextPill.xml || "").includes("real backend platform account") && (results[9].latestContextPill.xml || "").includes("real backend platform websocket"),
  runtimeRowsSelected: (results[10].latestContextPill.xml || "").includes("service worker owned platform response") && (results[11].latestContextPill.xml || "").includes("Platform worker final HMR label"),
  accountRouteSelected: (results[12].latestContextPill.xml || "").includes("Platform account final HMR action"),
  slowRouteSelected: (results[13].latestContextPill.xml || "").includes("Platform slow final HMR action"),
  oauthVisibleSafe,
  oauthSecretsRedacted: !finalStore.hasOauthCodeSecret && !finalStore.hasOauthApiKeySecret && !finalStore.hasOauthRefreshTokenSecret,
  plainParamsKept: finalStore.includesPlain && finalStore.includesPlainHash,
  noBackendOrSourceMapSecrets: !finalStore.hasBackendSecret && !finalStore.hasSourceMapSecret,
  focusStayedInPage:
    focusProof.inputValue === "platform focus smoke" &&
    focusProof.resultText === "page input: platform focus smoke" &&
    focusProof.activeElementId === "platform-after-focus",
  composerCountStableAfterFocus: composerBeforeFocus.composerPillIds.length === composerAfterFocus.composerPillIds.length,
  finalPageClean: !finalPage.bodyHasBackendSecret && !finalPage.bodyHasSourceMapSecret
};
const failed = Object.entries(checks).filter(([, value]) => !value);
if (failed.length > 0) throw new Error(`Vanilla selection smoke failed: ${JSON.stringify({ failed, checks, oauthVisible }, null, 2)}`);

page.close();
console.log(
  JSON.stringify(
    {
      selections: results.map((result) => ({
        label: result.label,
        target: result.target,
        composerCount: result.composerCount,
        latestContextPill: result.latestContextPill,
        visibleLabels: result.store.visibleLabels
      })),
      clickAwayProof,
      freshSession,
      oauthVisible,
      focusProof,
      composerPillCountBeforeFocus: composerBeforeFocus.composerPillIds.length,
      composerPillCountAfterFocus: composerAfterFocus.composerPillIds.length,
      finalStore,
      finalPage,
      checks
    },
    null,
    2
  )
);

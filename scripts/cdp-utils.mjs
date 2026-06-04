export class CdpClient {
  constructor(url) {
    this.url = url;
    this.nextId = 1;
    this.pending = new Map();
    this.events = [];
  }

  async connect() {
    this.ws = new WebSocket(this.url);
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const pending = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) pending.reject(new Error(JSON.stringify(message.error)));
        else pending.resolve(message.result);
        return;
      }
      this.events.push(message);
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  async evaluate(expression) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
      userGesture: true
    });
    if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
    return result.result.value;
  }

  async waitFor(expression, timeoutMs = 10000) {
    const startedAt = Date.now();
    while (Date.now() - startedAt < timeoutMs) {
      const value = await this.evaluate(expression);
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error(`Timed out waiting for ${expression}`);
  }

  close() {
    this.ws?.close();
  }
}

export async function connectDashboard() {
  const targets = await (await fetch("http://127.0.0.1:9223/json/list")).json();
  const target = targets.find((item) => item.type === "page" && item.url.startsWith("http://localhost:18100/"));
  if (!target) throw new Error(`Enhance dashboard target not found: ${JSON.stringify(targets)}`);
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();
  await client.send("Runtime.enable");
  return client;
}

export async function connectPreview(port) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find((item) => item.type === "page" && item.url.startsWith("http://localhost:4257"));
  if (!target) throw new Error(`Preview page target not found: ${JSON.stringify(targets)}`);
  const client = new CdpClient(target.webSocketDebuggerUrl);
  await client.connect();
  await client.send("Runtime.enable");
  await client.send("Network.enable").catch(() => {});
  await client.send("Page.enable").catch(() => {});
  await client.send("Input.setIgnoreInputEvents", { ignore: false }).catch(() => {});
  return client;
}

export async function clickAt(page, x, y) {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none" });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
}

export async function overlayButtonRect(page, labels) {
  return await page.evaluate(`(() => {
    const labels = new Set(${JSON.stringify(labels)});
    const root = document.querySelector("enhance-overlay")?.shadowRoot;
    if (!root) return null;
    for (const button of root.querySelectorAll("button")) {
      const label = button.getAttribute("aria-label") || button.innerText || button.getAttribute("title") || "";
      const style = getComputedStyle(button);
      if (labels.has(label)) {
        const rect = button.getBoundingClientRect();
        if (
          rect.width <= 0 ||
          rect.height <= 0 ||
          style.display === "none" ||
          style.visibility === "hidden" ||
          style.pointerEvents === "none"
        ) {
          continue;
        }
        return { label, x: rect.x, y: rect.y, width: rect.width, height: rect.height };
      }
    }
    return null;
  })()`);
}

export async function clickOverlayButton(page, labels) {
  let rect = null;
  const startedAt = Date.now();
  while (!rect && Date.now() - startedAt < 8000) {
    rect = await overlayButtonRect(page, labels);
    if (!rect) await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!rect) throw new Error(`Overlay button not found: ${labels.join(", ")}`);
  await clickAt(page, rect.x + rect.width / 2, rect.y + rect.height / 2);
  await new Promise((resolve) => setTimeout(resolve, 300));
  return rect;
}

export async function targetRect(page, selector, index = 0) {
  return await page.evaluate(`(() => {
    const nodes = [...document.querySelectorAll(${JSON.stringify(selector)})];
    const node = nodes[${index}];
    if (!node) return null;
    node.scrollIntoView({ block: "center", inline: "center" });
    const rect = node.getBoundingClientRect();
    const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    const hit = document.elementFromPoint(center.x, center.y);
    return {
      selector: ${JSON.stringify(selector)},
      index: ${index},
      text: node.innerText || node.textContent || node.getAttribute("aria-label") || "",
      tag: node.tagName,
      id: node.id,
      testId: node.getAttribute("data-testid"),
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      center,
      hit: hit ? {
        tag: hit.tagName,
        id: hit.id,
        text: hit.innerText || hit.textContent || hit.getAttribute("aria-label") || "",
        testId: hit.getAttribute("data-testid")
      } : null
    };
  })()`);
}

export async function shadowTargetRect(page, hostSelector, selector) {
  return await page.evaluate(`(() => {
    const host = document.querySelector(${JSON.stringify(hostSelector)});
    const node = host?.shadowRoot?.querySelector(${JSON.stringify(selector)});
    if (!node) return null;
    node.scrollIntoView({ block: "center", inline: "center" });
    const rect = node.getBoundingClientRect();
    const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    const hit = document.elementFromPoint(center.x, center.y);
    return {
      selector: ${JSON.stringify(selector)},
      hostSelector: ${JSON.stringify(hostSelector)},
      text: node.innerText || node.textContent || node.getAttribute("aria-label") || "",
      tag: node.tagName,
      id: node.id,
      testId: node.getAttribute("data-testid"),
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      center,
      hit: hit ? {
        tag: hit.tagName,
        id: hit.id,
        text: hit.innerText || hit.textContent || hit.getAttribute("aria-label") || "",
        testId: hit.getAttribute("data-testid")
      } : null
    };
  })()`);
}

export async function frameTargetRect(page, frameSelector, selector) {
  return await page.evaluate(`(() => {
    const frame = document.querySelector(${JSON.stringify(frameSelector)});
    const node = frame?.contentDocument?.querySelector(${JSON.stringify(selector)});
    if (!frame || !node) return null;
    frame.scrollIntoView({ block: "center", inline: "center" });
    const frameRect = frame.getBoundingClientRect();
    const rect = node.getBoundingClientRect();
    const center = {
      x: frameRect.x + rect.x + rect.width / 2,
      y: frameRect.y + rect.y + rect.height / 2
    };
    const hit = document.elementFromPoint(center.x, center.y);
    return {
      selector: ${JSON.stringify(selector)},
      frameSelector: ${JSON.stringify(frameSelector)},
      text: node.innerText || node.textContent || node.getAttribute("aria-label") || "",
      tag: node.tagName,
      id: node.id,
      testId: node.getAttribute("data-testid"),
      frameRect: { x: frameRect.x, y: frameRect.y, width: frameRect.width, height: frameRect.height },
      rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
      center,
      hit: hit ? {
        tag: hit.tagName,
        id: hit.id,
        text: hit.innerText || hit.textContent || hit.getAttribute("aria-label") || "",
        testId: hit.getAttribute("data-testid")
      } : null
    };
  })()`);
}

export async function ensureInspectorOff(page) {
  const rect = await overlayButtonRect(page, ["Disable inspector"]);
  if (rect) {
    await clickAt(page, rect.x + rect.width / 2, rect.y + rect.height / 2);
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
}

export async function clickPageTarget(page, selector, index = 0) {
  await ensureInspectorOff(page);
  const rect = await targetRect(page, selector, index);
  if (!rect) throw new Error(`Missing page target: ${selector}`);
  await clickAt(page, rect.center.x, rect.center.y);
  await new Promise((resolve) => setTimeout(resolve, 400));
  return rect;
}

export async function storeSummary(page) {
  return await page.evaluate(`(() => {
    function getActiveSessionId() {
      const sessionParam = new URLSearchParams(location.search).get("session") || "";
      if (sessionParam) {
        const separatorIndex = sessionParam.indexOf(":");
        return separatorIndex === -1 ? sessionParam : sessionParam.slice(separatorIndex + 1);
      }
      const activeSessionKey = Object.keys(sessionStorage).find((key) => key.startsWith("enhance-active-session-"));
      return activeSessionKey ? sessionStorage.getItem(activeSessionKey) || "" : "";
    }
    const activeSessionId = getActiveSessionId();
    const activeKey = activeSessionId ? "enhance.session." + activeSessionId + ".pills.v1" : null;
    const key =
      activeKey ||
      Object.keys(localStorage).find((item) => item.startsWith("enhance.session.") && item.endsWith(".pills.v1"));
    const store = key ? JSON.parse(localStorage.getItem(key) || "null") : null;
    const contextPills = [];
    function visit(node) {
      if (!node || typeof node !== "object") return;
      if (node.type === "contextPill") contextPills.push(node.attrs);
      for (const child of node.content || []) visit(child);
    }
    visit(store?.composerDoc);
    const root = document.querySelector("enhance-overlay")?.shadowRoot;
    const labels = root ? [...root.querySelectorAll(".context-pill-label")].map((node) => node.textContent || "") : [];
    const allXml = contextPills.map((pill) => pill.xml || "").join("\\n\\n");
    return {
      key,
      composerPillIds: store?.composerPillIds || [],
      contextPills,
      visibleLabels: labels,
      allXml,
      hasBackendSecret: allXml.includes("backend-secret-platform-adversarial-8169"),
      hasSourceMapSecret: allXml.includes("source-map-only-platform-secret-8169"),
      hasOauthCodeSecret: allXml.includes("platform-secret-code-8169"),
      hasOauthApiKeySecret: allXml.includes("platform-api-key-8169"),
      hasOauthRefreshTokenSecret: allXml.includes("platform-refresh-token-8169"),
      includesPlain: allXml.includes("plain=kept"),
      includesPlainHash: allXml.includes("plainHash=kept"),
      url: location.href
    };
  })()`);
}

export async function clearComposer(page) {
  await page.evaluate(`(() => {
    function getActiveSessionId() {
      const sessionParam = new URLSearchParams(location.search).get("session") || "";
      if (sessionParam) {
        const separatorIndex = sessionParam.indexOf(":");
        return separatorIndex === -1 ? sessionParam : sessionParam.slice(separatorIndex + 1);
      }
      const activeSessionKey = Object.keys(sessionStorage).find((key) => key.startsWith("enhance-active-session-"));
      return activeSessionKey ? sessionStorage.getItem(activeSessionKey) || "" : "";
    }
    const activeSessionId = getActiveSessionId();
    const keys = activeSessionId
      ? ["enhance.session." + activeSessionId + ".pills.v1"]
      : Object.keys(localStorage).filter((key) => key.startsWith("enhance.session.") && key.endsWith(".pills.v1"));
    for (const key of keys) {
      const store = JSON.parse(localStorage.getItem(key) || "null");
      if (!store) continue;
      store.pills = {};
      store.composerPillIds = [];
      store.historyPillIds = [];
      store.composerDoc = { type: "doc", content: [{ type: "paragraph" }] };
      localStorage.setItem(key, JSON.stringify(store));
    }
  })()`);
}

import "./styles.css";
import { copy as initialCopy } from "./copy.js";

const backendUrl = "http://localhost:8169";
const sourceMapOnlySecret = "source-map-only-platform-secret-8169";
void sourceMapOnlySecret;

const state = {
  account: "waiting for backend account",
  detail: "waiting for backend detail",
  event: "waiting for backend event",
  socket: "waiting for backend websocket",
  serviceWorker: "waiting for service worker",
  worker: "waiting for worker",
  focusValue: "empty",
  copy: initialCopy
};

class PlatformShadowCard extends HTMLElement {
  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: "open" });
    }
    this.render();
  }

  render() {
    this.shadowRoot.innerHTML = `
      <style>
        :host { display: block; margin: 12px 0; }
        button {
          border: 1px solid #607f78;
          border-radius: 6px;
          background: white;
          color: #142321;
          font: inherit;
          padding: 8px 12px;
        }
      </style>
      <button id="shadow-inner-action" data-testid="platform:shadow/[inner]">${state.copy.shadowAction}</button>
    `;
  }
}

customElements.define("platform-shadow-card", PlatformShadowCard);

function route() {
  return window.location.pathname;
}

function nav() {
  return `
    <nav class="nav">
      <a id="route-home" href="/">Home</a>
      <a id="route-account" href="/accounts/%E6%9D%B1%E4%BA%AC?tab=r%C3%A9sum%C3%A9#%C3%BCber">Account</a>
      <a id="route-slow" href="/slow?locale=fr-CA#deep-target">Slow</a>
      <a id="route-oauth" href="${backendUrl}/oauth/start">OAuth</a>
    </nav>
  `;
}

function button(id, text, attrs = "") {
  return `<button id="${id}" type="button" ${attrs}>${text}</button>`;
}

function home() {
  return `
    ${nav()}
    <main class="shell">
      <section class="panel">
        <h1 id="platform-heading">${state.copy.heading}</h1>
        ${button("platform-static-action", state.copy.staticAction)}
        <span class="display-contents-wrapper">
          ${button("platform-display-contents-action", state.copy.displayContentsAction, 'data-testid="platform:display-contents/[button]"')}
        </span>
        <button id="platform-svg-action" class="platform-svg-button" type="button" aria-label="${state.copy.svgLabel}">
          <svg aria-hidden="true" viewBox="0 0 24 24"><use id="platform-svg-use" href="#platform-symbol-check"></use></svg>
          <span>${state.copy.svgLabel}</span>
        </button>
      </section>

      <section class="panel">
        <h2>Web platform surfaces</h2>
        <platform-shadow-card id="platform-shadow-host"></platform-shadow-card>
        ${button("platform-dynamic-action", state.copy.dynamicAction, 'data-testid="platform:dynamic/[action]"')}
        ${button("platform-open-dialog", "Open dialog")}
        ${button("platform-open-popover", "Open popover", 'popovertarget="platform-popover"')}
        <dialog id="platform-dialog">
          <h2>Native dialog</h2>
          ${button("platform-dialog-action", state.copy.dialogAction, 'data-testid="platform:dialog/[action]"')}
          ${button("platform-close-dialog", "Close dialog")}
        </dialog>
        <div id="platform-popover" popover>
          <h2>Native popover</h2>
          ${button("platform-popover-action", state.copy.popoverAction, 'data-testid="platform:popover/[action]"')}
        </div>
        <iframe id="platform-frame" title="same-origin frame" src="/frame.html"></iframe>
      </section>

      <section class="panel runtime-grid" data-testid="platform-runtime-panel">
        <h2>Runtime panel</h2>
        <p id="backend-account">${state.account}</p>
        <p id="backend-detail">${state.detail}</p>
        <p id="backend-event">${state.event}</p>
        <p id="backend-socket">${state.socket}</p>
        <p id="service-worker-result">${state.serviceWorker}</p>
        <p id="worker-result">${state.worker}</p>
        <div class="focus-row">
          <label for="platform-focus-probe">Focus probe</label>
          <input id="platform-focus-probe" value="" />
          <p id="platform-focus-result">page input: ${state.focusValue}</p>
          ${button("platform-after-focus", "After focus target")}
        </div>
      </section>
    </main>
  `;
}

function account() {
  const city = decodeURIComponent(window.location.pathname.split("/").pop() || "");
  return `
    ${nav()}
    <main class="shell">
      <section class="panel">
        <h1 id="platform-account-heading">Account ${city}</h1>
        <p id="platform-account-route">${window.location.search} ${window.location.hash}</p>
        ${button("platform-account-action", state.copy.accountAction)}
        <p id="platform-account-backend">${state.account}</p>
      </section>
    </main>
  `;
}

function slow() {
  return `
    ${nav()}
    <main class="shell">
      <section class="panel">
        <h1>Slow platform route</h1>
        <div class="offscreen-spacer"></div>
        ${button("platform-slow-action", state.copy.slowAction)}
      </section>
    </main>
  `;
}

function maskParams() {
  const params = new URLSearchParams(window.location.search);
  const hashParams = new URLSearchParams(window.location.hash.slice(1));
  const sensitive = /(^|[._-])(code|token|secret|key)$/i;
  const masked = [];
  for (const [name, value] of params) {
    masked.push(`${name}=${sensitive.test(name) ? "[masked]" : value}`);
  }
  const maskedHash = [];
  for (const [name, value] of hashParams) {
    maskedHash.push(`${name}=${sensitive.test(name) ? "[masked]" : value}`);
  }
  return { masked: masked.join("&"), maskedHash: maskedHash.join("&") };
}

function callback() {
  const masked = maskParams();
  return `
    ${nav()}
    <main class="shell">
      <section class="panel">
        <h1 id="platform-oauth-heading">OAuth callback</h1>
        <p id="platform-oauth-query">${masked.masked}</p>
        <p id="platform-oauth-hash">${masked.maskedHash}</p>
        ${button("platform-oauth-action", state.copy.oauthAction)}
      </section>
    </main>
  `;
}

function render() {
  const app = document.querySelector("#app");
  const current = route();
  if (current.startsWith("/accounts/")) {
    app.innerHTML = account();
  } else if (current === "/slow") {
    app.innerHTML = slow();
  } else if (current === "/callback") {
    app.innerHTML = callback();
  } else {
    app.innerHTML = home();
  }
  wirePage();
  postFrameCopy();
}

function navigate(event) {
  const anchor = event.target.closest("a");
  if (!anchor) return;
  const url = new URL(anchor.href);
  if (url.origin !== window.location.origin) return;
  event.preventDefault();
  history.pushState({}, "", `${url.pathname}${url.search}${url.hash}`);
  render();
}

function wirePage() {
  document.querySelectorAll("a").forEach((anchor) => anchor.addEventListener("click", navigate));
  document.querySelector("#platform-open-dialog")?.addEventListener("click", () => {
    document.querySelector("#platform-dialog")?.showModal();
  });
  document.querySelector("#platform-close-dialog")?.addEventListener("click", () => {
    document.querySelector("#platform-dialog")?.close();
  });
  document.querySelector("#platform-dynamic-action")?.addEventListener("click", () => {
    document.querySelector("#platform-dynamic-action").replaceWith(
      Object.assign(document.createElement("button"), {
        id: "platform-dynamic-action",
        type: "button",
        textContent: `${state.copy.dynamicAction} replaced`
      })
    );
  });
  const input = document.querySelector("#platform-focus-probe");
  input?.addEventListener("input", () => {
    state.focusValue = input.value || "empty";
    document.querySelector("#platform-focus-result").textContent = `page input: ${state.focusValue}`;
  });
  document.querySelector("#platform-frame")?.addEventListener("load", postFrameCopy);
}

function postFrameCopy() {
  const frame = document.querySelector("#platform-frame");
  frame?.contentWindow?.postMessage({ type: "platform-copy-update", frameAction: state.copy.frameAction }, "*");
}

async function loadBackend() {
  const account = await fetch(`${backendUrl}/api/account?route=${encodeURIComponent(location.pathname)}`).then((r) => r.json());
  state.account = account.label;
  const detail = await fetch(`${backendUrl}/api/detail`).then((r) => r.json());
  state.detail = detail.label;
  render();
}

function startRealtime() {
  const events = new EventSource(`${backendUrl}/events`);
  events.onmessage = (event) => {
    state.event = event.data;
    document.querySelector("#backend-event")?.replaceChildren(event.data);
  };
  const socket = new WebSocket(`${backendUrl.replace("http", "ws")}/socket`);
  socket.onmessage = (event) => {
    state.socket = event.data;
    document.querySelector("#backend-socket")?.replaceChildren(event.data);
  };
}

async function startServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  await navigator.serviceWorker.register("/app-sw.js");
  await navigator.serviceWorker.ready;
  if (!navigator.serviceWorker.controller) {
    await new Promise((resolve) => {
      navigator.serviceWorker.addEventListener("controllerchange", resolve, { once: true });
    });
  }
  const text = await fetch("/sw-owned").then((r) => r.text());
  state.serviceWorker = text;
  document.querySelector("#service-worker-result")?.replaceChildren(text);
}

function startWorker() {
  const worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  worker.onmessage = (event) => {
    state.worker = event.data;
    document.querySelector("#worker-result")?.replaceChildren(event.data);
  };
  worker.postMessage({ label: state.copy.workerLabel });
}

window.addEventListener("popstate", render);
render();
loadBackend();
startRealtime();
startServiceWorker();
startWorker();

if (import.meta.hot) {
  import.meta.hot.accept("./copy.js", (mod) => {
    state.copy = mod.copy;
    render();
    startWorker();
  });
}

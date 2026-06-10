import { connectDashboard } from "./cdp-utils.mjs";

const projectPath = "/Users/haziqnordin/Development/enhance-adversarial-smoke-fixtures/enhance-vanilla-platform-smoke";
const devServerUrl = "http://localhost:4257";

const dashboard = await connectDashboard();
const bridgeCheck = await dashboard.evaluate(`({
  hasBridge: Boolean(window.enhanceDesktop),
  keys: Object.keys(window.enhanceDesktop || {}).sort()
})`);
if (!bridgeCheck.hasBridge) {
  throw new Error(`Enhance desktop bridge is missing: ${JSON.stringify(bridgeCheck)}`);
}

const existingLocal = await dashboard.evaluate("window.enhanceDesktop.getLocalPlaygrounds()");
const existing = existingLocal.find((playground) => playground.host?.projectPath === projectPath && playground.host?.devServerUrl === devServerUrl);

let playgroundId = existing?.playgroundId;
let createResult = null;
if (!playgroundId) {
  createResult = await dashboard.evaluate(`window.enhanceDesktop.createLocalPlayground({
    name: "Vanilla Platform Smoke 4257",
    projectPath: ${JSON.stringify(projectPath)},
    devServerUrl: ${JSON.stringify(devServerUrl)}
  })`);
  playgroundId = createResult.playgroundId;
}

const jumpResult = await dashboard.evaluate(`window.enhanceDesktop.jumpIn(${JSON.stringify(playgroundId)})`);
const status = await dashboard.evaluate(`window.enhanceDesktop.getPlaygroundStatus(${JSON.stringify(playgroundId)})`);
const chromeStatus = await dashboard.evaluate(`window.enhanceDesktop.chromeStatus(${JSON.stringify(playgroundId)})`);
dashboard.close();

console.log(JSON.stringify({ reused: Boolean(existing), createResult, playgroundId, jumpResult, status, chromeStatus }, null, 2));

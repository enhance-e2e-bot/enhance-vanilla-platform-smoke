import { connectDashboard } from "./cdp-utils.mjs";

const playgroundId = process.argv[2] ?? "FUKrP9RE508z";

const dashboard = await connectDashboard();
const before = await dashboard.evaluate(`window.enhanceDesktop.getPlaygroundStatus(${JSON.stringify(playgroundId)})`);
const stopResult = await dashboard.evaluate(`window.enhanceDesktop.stopPlayground(${JSON.stringify(playgroundId)})`);
const after = await dashboard.waitFor(`(() => {
  return window.enhanceDesktop.getPlaygroundStatus(${JSON.stringify(playgroundId)}).then((status) => {
    if (status?.containerState === "stopped" && status?.saveState?.status === "saved") return status;
    return null;
  });
})()`, 30000);
dashboard.close();

console.log(JSON.stringify({ playgroundId, before, stopResult, after }, null, 2));

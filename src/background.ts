import { release } from "./capture";

// closing the popup stops the capture: the tab must not stay attached or modified
chrome.runtime.onConnect.addListener((port) => {
  const tabId = Number(port.name);
  if (!Number.isInteger(tabId)) return;
  port.onDisconnect.addListener(() => void release(tabId));
});

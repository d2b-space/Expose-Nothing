// Service worker — MV3, module.
// Only job: register the context-menu item and hand the selected text to the popup.
// The extension never reads a page; Chrome itself passes `info.selectionText` here.
import { scan } from "./scanner.js";

const MENU_ID = "anonllm-scan-selection";

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "Scan selection for PII",
      contexts: ["selection"],
    });
  });
});

chrome.contextMenus.onClicked.addListener(async (info) => {
  if (info.menuItemId !== MENU_ID || !info.selectionText) return;

  await chrome.storage.session.set({ pendingSelection: info.selectionText });

  try {
    // Recent Chrome allows this from a user gesture (the menu click).
    await chrome.action.openPopup();
  } catch {
    // Fallback: show the hit count on the badge; clicking the icon opens the
    // popup, which reads pendingSelection and auto-scans.
    const { found } = scan(info.selectionText);
    chrome.action.setBadgeBackgroundColor({ color: "#FF2D55" });
    chrome.action.setBadgeText({ text: found > 99 ? "99+" : String(found) });
  }
});

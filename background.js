// The side panel is per tab: only the tab where the icon was clicked gets a panel,
// other tabs do not see it. Panel state (root, open directories) lives in
// storage.session under the key tab:<tabId>.

chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
chrome.sidePanel.setOptions({ enabled: false });

chrome.action.onClicked.addListener((tab) => {
  // Call open() inside the listener before any await, since it only works during a user gesture.
  chrome.sidePanel.setOptions({ tabId: tab.id, path: `panel.html?tabId=${tab.id}`, enabled: true });
  chrome.sidePanel.open({ tabId: tab.id });
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(`tab:${tabId}`);
});

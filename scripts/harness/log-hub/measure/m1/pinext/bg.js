// Pins every tab whose URL has pin=1 (the measurement kit's pinned hub tabs).
const pin = (id, url) => { if (url && /[?&]pin=1(&|$)/.test(url)) chrome.tabs.update(id, { pinned: true }); };
chrome.tabs.onUpdated.addListener((id, info, tab) => { if (!tab.pinned) pin(id, tab.url); });
chrome.tabs.query({}).then((ts) => ts.forEach((t) => !t.pinned && pin(t.id, t.url)));

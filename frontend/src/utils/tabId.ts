// This browser tab's own id. It lasts until the page is reloaded, even when
// the socket reconnects, so a call can be tied to one tab.
export const tabId = crypto.randomUUID();

/**
 * Chrome stops an idle service worker. The restarted MSW worker has no active clients, so it lets
 * every request through (the Vite proxy then answers 502). Re-sending MOCK_ACTIVATE keeps the worker
 * alive and registers this page again after a restart.
 */
export function keepMockWorkerActive(intervalMs = 5000) {
  const activate = () =>
    navigator.serviceWorker?.controller?.postMessage("MOCK_ACTIVATE");
  const timer = window.setInterval(activate, intervalMs);
  document.addEventListener("visibilitychange", activate);
  navigator.serviceWorker?.addEventListener("controllerchange", activate);
  activate();
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", activate);
    navigator.serviceWorker?.removeEventListener("controllerchange", activate);
  };
}

/**
 * Dev only, mocks on: when an `/api` call gets a 502 (the Vite proxy answering because the
 * restarted worker had not been re-activated yet), re-activate the worker and send the request
 * once more. Counts them in `window.__mock502` so a test can tell it happened.
 */
export function retryApiOn502() {
  const original = window.fetch.bind(window);
  const counter = window as unknown as { __mock502?: number };
  window.fetch = async (input, init) => {
    const request = new Request(input, init);
    const retry = request.clone();
    const response = await original(request);
    const url = new URL(request.url, window.location.origin);
    if (response.status !== 502 || !url.pathname.startsWith("/api/"))
      return response;
    counter.__mock502 = (counter.__mock502 ?? 0) + 1;
    console.warn(
      `[mocks] ${request.method} ${url.pathname} got 502, re-activating the worker and retrying once`,
    );
    navigator.serviceWorker?.controller?.postMessage("MOCK_ACTIVATE");
    await new Promise((resolve) => window.setTimeout(resolve, 150));
    return original(retry);
  };
}

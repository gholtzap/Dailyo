// The daily date can change while a page is open, hidden or restored from cache.
export function watchDay(check: () => void) {
  window.addEventListener("pageshow", check);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) check();
  });
  setInterval(check, 30_000);
}

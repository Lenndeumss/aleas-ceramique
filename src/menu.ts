/** Menu plein écran (mobile). Partagé par les deux pages. */
export function initMenu() {
  const btn = document.querySelector<HTMLButtonElement>(".menu-btn");
  const panel = document.querySelector<HTMLElement>(".menu-panel");
  if (!btn || !panel) return;
  const close = panel.querySelector<HTMLButtonElement>(".menu-close");

  const set = (open: boolean) => {
    panel.classList.toggle("is-open", open);
    panel.setAttribute("aria-hidden", String(!open));
    btn.setAttribute("aria-expanded", String(open));
    document.documentElement.style.overflow = open ? "hidden" : "";
  };

  btn.addEventListener("click", () => set(true));
  close?.addEventListener("click", () => set(false));
  panel.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => set(false)));
  window.addEventListener("keydown", (e) => e.key === "Escape" && set(false));
}

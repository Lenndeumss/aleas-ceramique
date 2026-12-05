import "./base.css";
import "./home.css";
import { PIECES, pad2, productUrl } from "./data";
import { initMenu } from "./menu";

const BASE = import.meta.env.BASE_URL;

/* --------------------------------------------------------------------------
   L'accrochage : 6 pièces choisies, rendues depuis data.ts
   -------------------------------------------------------------------------- */
const HANG_ORDER = [7, 4, 10, 6, 8, 5];

function renderHang() {
  const host = document.querySelector<HTMLElement>("[data-hang]");
  if (!host) return;
  host.innerHTML = HANG_ORDER.map((n, i) => {
    const piece = PIECES.find((p) => p.n === n);
    if (!piece) return "";
    return `
      <a class="work w${i + 1}" href="${productUrl(piece.slug)}" target="_blank" rel="noopener"
         data-reveal style="--d:${(i % 2) * 0.12}s">
        <figure style="margin:0">
          <div class="work__img">
            <img src="${BASE}${piece.img}.webp" alt="${piece.name}, céramique faite main"
                 loading="lazy" width="640" height="960" />
          </div>
          <figcaption class="work__cap">
            <span class="work__n caps">N° ${pad2(piece.n)}</span>
            <span class="work__name">${piece.name}</span>
            <span class="work__price">${piece.price}</span>
          </figcaption>
        </figure>
      </a>`;
  }).join("");
}

/* --------------------------------------------------------------------------
   Le grand mot ALÉAS : on ajuste la taille pour qu'il remplisse la largeur
   -------------------------------------------------------------------------- */
function fitWordmark() {
  const el = document.querySelector<HTMLElement>(".wordmark");
  if (!el) return;
  const parent = el.parentElement!;
  const cs = getComputedStyle(parent);
  const available =
    parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
  el.style.fontSize = "100px";
  const w = el.scrollWidth;
  if (w > 0) el.style.fontSize = `${(available / w) * 100 * 0.995}px`;
}

/* --------------------------------------------------------------------------
   Apparitions au scroll
   -------------------------------------------------------------------------- */
function initReveal() {
  const els = document.querySelectorAll<HTMLElement>("[data-reveal]");
  if (!("IntersectionObserver" in window)) {
    els.forEach((e) => e.classList.add("is-in"));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.classList.add("is-in");
          io.unobserve(e.target);
        }
      }
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
  );
  els.forEach((e) => io.observe(e));
}

/* --------------------------------------------------------------------------
   Vidéos : on ne lit que celle qui est visible (hero mobile / geste desktop)
   -------------------------------------------------------------------------- */
function initVideos() {
  const videos = document.querySelectorAll<HTMLVideoElement>("video");
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduce) return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const v = e.target as HTMLVideoElement;
        const shown = v.offsetParent !== null || getComputedStyle(v).display !== "none";
        if (e.isIntersecting && shown) {
          if (v.preload === "none") v.preload = "auto";
          v.play().catch(() => {});
        } else {
          v.pause();
        }
      }
    },
    { threshold: 0.2 },
  );
  videos.forEach((v) => io.observe(v));
}

/* -------------------------------------------------------------------------- */
renderHang();
initMenu();
initReveal();
initVideos();

fitWordmark();
window.addEventListener("resize", fitWordmark, { passive: true });

const ready = document.fonts ? document.fonts.ready : Promise.resolve();
Promise.race([ready, new Promise((r) => setTimeout(r, 1200))]).then(() => {
  fitWordmark();
  requestAnimationFrame(() => document.body.classList.add("is-loaded"));
});

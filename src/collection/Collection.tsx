import { useCallback, useEffect, useMemo, useState, type MouseEvent } from "react";
import * as THREE from "three";
import {
  CylinderGalleryScene,
  type CylinderItem,
  type CylinderMode,
} from "../../components/CylinderGallery";
import { PIECES, SHOP_URL, pad2, productUrl, type Piece } from "../data";

const BASE = import.meta.env.BASE_URL;

// 16 colonnes × 8 rangées = 128 cases ; les 11 pièces tournent en boucle.
// Le navigateur ne charge que 11 textures (une par URL).
const COLUMNS = 16;
const ROWS = 8;

const ITEMS: CylinderItem[] = Array.from({ length: COLUMNS * ROWS }, (_, i) => {
  const piece = PIECES[i % PIECES.length];
  return {
    id: `tile-${i}`,
    src: `${BASE}${piece.img}.webp`,
    color: "#e7e7e4",
    meta: { piece },
  };
});

function hasWebGL() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

export default function Collection() {
  const [mode, setMode] = useState<CylinderMode>("anchored");
  const [selected, setSelected] = useState<Piece | null>(null);
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const webgl = useMemo(hasWebGL, []);

  // Chargement des textures → petit compteur, puis on lève le rideau.
  useEffect(() => {
    const m = THREE.DefaultLoadingManager;
    m.onProgress = (_url, loaded, total) => setProgress(total ? loaded / total : 0);
    m.onLoad = () => setReady(true);
    const fallback = window.setTimeout(() => setReady(true), 6000);
    return () => window.clearTimeout(fallback);
  }, []);

  // Retour arrière depuis la boutique (bfcache) : on referme le rideau.
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => e.persisted && setLeaving(false);
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  // Clic au centre → le cercle s'ouvre sur tout l'écran, puis redirection.
  const enterShop = useCallback((e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    setLeaving(true);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(() => window.location.assign(SHOP_URL), reduce ? 0 : 900);
  }, []);

  const onSelect = useCallback((item: CylinderItem) => {
    setSelected((item.meta as { piece: Piece }).piece);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSelected(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    document.body.classList.toggle("panel-open", selected !== null);
    document.body.classList.toggle("leaving", leaving);
  }, [selected, leaving]);

  const free = mode === "free";

  return (
    <div className={`stage${ready ? " is-ready" : ""}${free ? " is-free" : ""}`}>
      {webgl ? (
        <CylinderGalleryScene
          className="stage__canvas"
          items={ITEMS}
          columns={COLUMNS}
          rows={ROWS}
          radius={3}
          rowSpacing={1.5}
          staggerRows={false}
          itemWidth={0.75}
          itemHeight={1.1}
          infiniteVertical
          parallaxYaw={0.22}
          parallaxPitch={0.18}
          inactivityTimeoutMs={2600}
          dragSensitivity={0.003}
          verticalDragSensitivity={0.006}
          wheelSensitivity={0.0025}
          damping={2.5}
          introSpin={-1.4}
          onModeChange={setMode}
          onSelect={onSelect}
          background="#f4f4f1"
        />
      ) : (
        <FallbackGrid />
      )}

      {/* ---- Le centre : portail vers la boutique ---- */}
      <div className="portal-wrap">
        <a
          className="portal"
          href={SHOP_URL}
          onClick={enterShop}
          aria-label="Entrer dans la boutique en ligne"
          tabIndex={free ? -1 : 0}
        >
          <svg viewBox="0 0 200 200" aria-hidden="true" className="portal__ring">
            <defs>
              <path
                id="portal-circle"
                d="M100,100 m-82,0 a82,82 0 1,1 164,0 a82,82 0 1,1 -164,0"
              />
            </defs>
            <text>
              <textPath href="#portal-circle" textLength="512" lengthAdjust="spacing">
                Entrer dans la boutique ✳ Entrer dans la boutique ✳
              </textPath>
            </text>
          </svg>
          <span className="portal__center">
            <span className="portal__title">Boutique</span>
            <span className="portal__sub">en ligne ↗</span>
          </span>
        </a>
      </div>

      {/* ---- Légendes ---- */}
      <p className="stage__hint caps">
        <span className="only-fine">Glisser · molette pour monter</span>
        <span className="only-touch">Glisser pour explorer</span>
        <span className="stage__hint-sep">—</span>
        cliquer sur une pièce
      </p>
      <p className="stage__credit caps">Pièces de Liv Brandberg</p>

      {/* ---- Fiche pièce ---- */}
      <DetailPanel piece={selected} onClose={() => setSelected(null)} />

      {/* ---- Rideau d'arrivée ---- */}
      <div className="curtain" aria-hidden={ready}>
        <p className="curtain__title serif">
          La collection <em>en cercle</em>
        </p>
        <p className="curtain__count caps">{String(Math.round(progress * 100)).padStart(2, "0")} %</p>
      </div>

      {/* ---- Transition vers la boutique ---- */}
      <div className={`exit${leaving ? " is-on" : ""}`} aria-hidden="true">
        <span className="serif">
          Liv Brandberg <em>Céramique</em>
        </span>
      </div>

      {/* Liste accessible (lecteurs d'écran, clavier) */}
      <nav className="sr-only" aria-label="Pièces de la collection">
        <ul>
          {PIECES.map((p) => (
            <li key={p.n}>
              <a href={productUrl(p.slug)}>
                {p.name}, {p.price}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

// ----------------------------------------------------------------------------

function DetailPanel({ piece, onClose }: { piece: Piece | null; onClose: () => void }) {
  const open = piece !== null;
  // On garde la dernière pièce affichée pendant l'animation de fermeture.
  const [shown, setShown] = useState<Piece | null>(piece);
  useEffect(() => {
    if (piece) setShown(piece);
  }, [piece]);

  return (
    <>
      <div className={`panel-scrim${open ? " is-open" : ""}`} onClick={onClose} />
      <aside className={`panel${open ? " is-open" : ""}`} aria-hidden={!open} aria-label="Fiche de la pièce">
        <div className="panel__top">
          <span className="caps">{shown ? `N° ${pad2(shown.n)}` : ""}</span>
          <button className="caps panel__close" type="button" onClick={onClose} tabIndex={open ? 0 : -1}>
            Fermer
          </button>
        </div>
        {shown && (
          <>
            <div className="panel__img">
              <img src={`${BASE}${shown.img}.webp`} alt={shown.name} width={640} height={960} />
            </div>
            <div className="panel__body">
              <h2 className="panel__name serif">{shown.name}</h2>
              <p className="panel__price">{shown.price}</p>
              <p className="panel__note">
                Fait main par Liv Brandberg. Chaque pièce est légèrement différente — c’est tout
                l’intérêt.
              </p>
              <a
                className="panel__cta caps"
                href={productUrl(shown.slug)}
                target="_blank"
                rel="noopener"
                tabIndex={open ? 0 : -1}
              >
                <span>Voir la pièce sur la boutique</span>
                <span aria-hidden="true">↗</span>
              </a>
            </div>
          </>
        )}
      </aside>
    </>
  );
}

function FallbackGrid() {
  return (
    <div className="fallback">
      {PIECES.map((p) => (
        <a key={p.n} href={productUrl(p.slug)} className="fallback__item">
          <img src={`${BASE}${p.img}.webp`} alt={p.name} loading="lazy" />
          <span className="caps">
            N° {pad2(p.n)} — {p.name} · {p.price}
          </span>
        </a>
      ))}
    </div>
  );
}


/**
 * CylinderGallery
 * ----------------
 * A 3D image gallery wrapped on a vertical cylinder, inspired by motion.dev/@dimi
 * (Permanent Collection). Items face inward toward the cylinder axis; the group
 * rotates around Y on drag / wheel with inertia and a circOut-style ease-out.
 *
 * Exports:
 *  - <CylinderGallery />        — inner R3F component (must be inside a <Canvas>)
 *  - <CylinderGalleryScene />   — drop-in DOM component (Canvas + lights included)
 *
 * Requires: react, three, @react-three/fiber
 */

import { Canvas, useFrame, useLoader, useThree } from "@react-three/fiber";
import {
  type CSSProperties,
  type MutableRefObject,
  type Ref,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import * as THREE from "three";

// ----------------------------------------------------------------------------
// Types
// ----------------------------------------------------------------------------

export type CylinderItem = {
  id: string;
  /** Optional image URL. Falls back to `color` if absent. */
  src?: string;
  /** Fallback solid color when no `src`. */
  color?: string;
  /** Free-form metadata returned via `onSelect`. */
  meta?: Record<string, unknown>;
};

export type CylinderMode = "anchored" | "free";

export interface CylinderGalleryProps {
  items: CylinderItem[];
  /** Angular slots per row. */
  columns?: number;
  /** Vertical stacks of items. */
  rows?: number;
  /** Cylinder radius (world units). */
  radius?: number;
  /** Tile width (world units). */
  itemWidth?: number;
  /** Tile height (world units). */
  itemHeight?: number;
  /** Vertical spacing between rows. */
  rowSpacing?: number;
  /** Half-step horizontal offset on odd rows (brick layout). */
  staggerRows?: boolean;
  /** Horizontal pointer-drag → rotation gain. */
  dragSensitivity?: number;
  /** Vertical pointer-drag → Y translation gain (world units / pixel). */
  verticalDragSensitivity?: number;
  /** Wheel delta → vertical translation gain. */
  wheelSensitivity?: number;
  /**
   * Velocity decay rate (1/s). Higher = stops faster.
   * ~2–3 reproduces the "power4.out" feel of premium agency sites.
   */
  damping?: number;
  /** Idle rotation speed in rad/s. Set 0 to disable. */
  autoRotateSpeed?: number;
  /**
   * Soft bound for the vertical pan, in world units. Only used when
   * `infiniteVertical` is false. When enabled (default), tiles wrap so the
   * gallery loops vertically and no rubber-band is applied.
   */
  maxVerticalOffset?: number;
  /**
   * If true (default), vertical panning wraps modulo the cylinder's height
   * (each tile is repositioned by `rowSpacing * rows`), giving an endless
   * loop in both directions. If false, the rubber-band on `maxVerticalOffset`
   * keeps the gallery within finite bounds.
   */
  infiniteVertical?: boolean;
  /**
   * Max camera YAW (pan left/right) in anchored mode, in radians. Driven by
   * horizontal mouse position. Replaces the old `parallaxRotation`.
   */
  parallaxYaw?: number;
  /**
   * Max camera PITCH (tilt up/down) in anchored mode, in radians. Driven by
   * vertical mouse position. This is what gives the cylindrical perspective
   * — upper rows foreshorten when you "look up". Replaces `parallaxYOffset`.
   */
  parallaxPitch?: number;
  /** Time without interaction before the gallery returns to anchored mode (ms). */
  inactivityTimeoutMs?: number;
  /** Initial rotation offset (rad): the cylinder eases from it to 0 on mount. */
  introSpin?: number;
  /** Fired whenever the mode switches between 'anchored' and 'free'. */
  onModeChange?: (mode: CylinderMode) => void;
  /** Click handler — fires only on a true click, not at the end of a drag. */
  onSelect?: (item: CylinderItem) => void;
}

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

/**
 * Frame-rate-independent exponential approach from `current` to `target`.
 * Equivalent to lerp with factor `1 - exp(-lambda * dt)`. This is what gives
 * the "circOut / power4.out" inertia feel without spring oscillation.
 */
function expDamp(current: number, target: number, lambda: number, dt: number) {
  return target + (current - target) * Math.exp(-lambda * dt);
}

/** Wrap an angle into [-π, π]. */
function wrapAngle(a: number) {
  const TWO_PI = Math.PI * 2;
  let x = ((a + Math.PI) % TWO_PI + TWO_PI) % TWO_PI;
  return x - Math.PI;
}

// ----------------------------------------------------------------------------
// Inner R3F component
// ----------------------------------------------------------------------------

export function CylinderGallery({
  items,
  columns = 10,
  rows = 8,
  radius = 4,
  itemWidth = 1.8,
  itemHeight = 1.15,
  rowSpacing = 1.4,
  staggerRows = true,
  dragSensitivity = 0.003,
  verticalDragSensitivity = 0.006,
  wheelSensitivity = 0.0025,
  damping = 2.5,
  autoRotateSpeed = 0,
  maxVerticalOffset = 4,
  infiniteVertical = true,
  parallaxYaw = 0.22, // ~12.6°
  parallaxPitch = 0.18, // ~10.3°
  inactivityTimeoutMs = 15000,
  introSpin = 0,
  onModeChange,
  onSelect,
}: CylinderGalleryProps) {
  const groupRef = useRef<THREE.Group>(null);
  const { gl, camera } = useThree();
  // Camera tilt order: yaw first (around world Y), then pitch (local X).
  // Without this, Euler interaction between axes causes drift on diagonals.
  useEffect(() => {
    camera.rotation.order = "YXZ";
  }, [camera]);

  // Interaction state (refs, not state — written every frame / pointer event).
  const rotationRef = useRef(introSpin);  // current Y rotation (rad)
  const velocityRef = useRef(0);          // angular velocity (rad/s)
  const yOffsetRef = useRef(0);           // current Y translation (world units)
  const yVelocityRef = useRef(0);         // vertical velocity (units/s)
  const isDraggingRef = useRef(false);
  const dragMovedRef = useRef(false);     // distinguishes click vs. drag
  const lastPointerXRef = useRef(0);
  const lastPointerYRef = useRef(0);
  const lastPointerTimeRef = useRef(0);

  // Mode state: "anchored" = camera-tilt parallax around a fixed cylinder pose;
  // "free" = full inertia-based drag/pan of the cylinder. Transition is
  // driven by gestures.
  const modeRef = useRef<CylinderMode>("anchored");
  const anchorRotationRef = useRef(0);    // cylinder rotation center while anchored
  const lastInteractionRef = useRef(performance.now());
  // Normalized mouse position in [-1, 1] from canvas center. Drives the
  // camera tilt/pan when in anchored mode.
  const mouseNormRef = useRef({ x: 0, y: 0 });
  // Camera rotation refs (damped each frame toward a mode-dependent target).
  const camPitchRef = useRef(0);
  const camYawRef = useRef(0);

  const setMode = useCallback(
    (next: CylinderMode) => {
      if (modeRef.current === next) return;
      modeRef.current = next;
      if (next === "anchored") {
        // Preserve the user's current horizontal view as the new anchor center
        // so they don't get yanked back to rotation=0.
        anchorRotationRef.current = rotationRef.current;
      }
      onModeChange?.(next);
    },
    [onModeChange],
  );

  // Compute per-item placements once (pure trig — Math.cos / Math.sin).
  const placements = useMemo(() => {
    const total = Math.min(items.length, columns * rows);
    const result: Array<{
      item: CylinderItem;
      angle: number;
      y: number;
      x: number;
      z: number;
    }> = [];
    for (let i = 0; i < total; i++) {
      const row = Math.floor(i / columns);
      const col = i % columns;
      // Staggered rows: shift odd rows by half a slot for a "brick" feel.
      const rowOffset =
        staggerRows && row % 2 === 1 ? Math.PI / columns : 0;
      const angle = (col / columns) * Math.PI * 2 + rowOffset;
      const y = (row - (rows - 1) / 2) * rowSpacing;
      // Negative sin/cos so angle=0 sits in front of the camera (looking -Z).
      const x = -radius * Math.sin(angle);
      const z = -radius * Math.cos(angle);
      result.push({ item: items[i], angle, y, x, z });
    }
    return result;
  }, [items, columns, rows, rowSpacing, radius, staggerRows]);

  // Stable accessors passed to children for per-frame opacity calculation.
  const getRotation = useCallback(() => rotationRef.current, []);
  const getYOffset = useCallback(() => yOffsetRef.current, []);

  // -- DOM pointer / wheel handlers ------------------------------------------
  // Down/wheel bind on the canvas (so the gesture starts only over the scene),
  // but move/up bind on window so a drag started inside still tracks if the
  // pointer leaves the canvas. We deliberately avoid setPointerCapture(): it
  // can interfere with R3F's own mesh-level event dispatching (onClick).
  useEffect(() => {
    const canvas = gl.domElement;

    const onPointerMove = (e: PointerEvent) => {
      if (!isDraggingRef.current) return;
      const dx = e.clientX - lastPointerXRef.current;
      const dy = e.clientY - lastPointerYRef.current;
      const now = performance.now();
      const dt = Math.max(1, now - lastPointerTimeRef.current) / 1000;

      // First real movement → exit anchored mode (the user "grabbed" the scene).
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
        dragMovedRef.current = true;
        if (modeRef.current !== "free") setMode("free");
      }
      lastInteractionRef.current = now;

      // Horizontal → rotation around Y; vertical → translation along Y.
      // 1:1 follow on both axes, with velocities stored for inertia.
      const deltaRot = dx * dragSensitivity;
      rotationRef.current += deltaRot;
      velocityRef.current = deltaRot / dt;

      // Drag DOWN (dy > 0) → group moves DOWN (grab-and-pan feel),
      // which brings the rows that were above into view at camera height.
      const deltaY = -dy * verticalDragSensitivity;
      yOffsetRef.current += deltaY;
      yVelocityRef.current = deltaY / dt;

      lastPointerXRef.current = e.clientX;
      lastPointerYRef.current = e.clientY;
      lastPointerTimeRef.current = now;
    };

    const onPointerUp = () => {
      if (!isDraggingRef.current) return;
      isDraggingRef.current = false;
      // Start counting inactivity from release, not from press.
      lastInteractionRef.current = performance.now();
      canvas.style.cursor = "grab";
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };

    const onPointerDown = (e: PointerEvent) => {
      isDraggingRef.current = true;
      dragMovedRef.current = false;
      lastPointerXRef.current = e.clientX;
      lastPointerYRef.current = e.clientY;
      lastPointerTimeRef.current = performance.now();
      velocityRef.current = 0;
      yVelocityRef.current = 0;
      canvas.style.cursor = "grabbing";
      window.addEventListener("pointermove", onPointerMove);
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerUp);
    };

    const onWheel = (e: WheelEvent) => {
      // Wheel = vertical pan (matches OS-level "scroll" intuition).
      // Hold shift to translate the rotation axis instead.
      if (modeRef.current !== "free") setMode("free");
      lastInteractionRef.current = performance.now();
      if (e.shiftKey) {
        velocityRef.current += -e.deltaY * 0.0012;
      } else {
        yVelocityRef.current += e.deltaY * wheelSensitivity;
      }
    };

    // Track mouse position for anchored-mode parallax. Active at all times
    // so the cursor's current position is ready the moment we re-enter anchored.
    const onMouseMove = (e: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      mouseNormRef.current.x =
        ((e.clientX - rect.left) / rect.width) * 2 - 1;
      mouseNormRef.current.y =
        ((e.clientY - rect.top) / rect.height) * 2 - 1;
    };
    const onMouseLeave = () => {
      // Recenter the parallax target so the gallery eases back to its anchor.
      mouseNormRef.current.x = 0;
      mouseNormRef.current.y = 0;
    };

    canvas.style.cursor = "grab";
    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("wheel", onWheel, { passive: true });
    canvas.addEventListener("mousemove", onMouseMove);
    canvas.addEventListener("mouseleave", onMouseLeave);

    return () => {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("mousemove", onMouseMove);
      canvas.removeEventListener("mouseleave", onMouseLeave);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
    };
  }, [gl, dragSensitivity, verticalDragSensitivity, wheelSensitivity, setMode]);

  // -- Per-frame integration update -----------------------------------------
  useFrame((_, dt) => {
    // Cap dt to avoid huge jumps after tab-switch.
    const stepDt = Math.min(dt, 0.05);
    const now = performance.now();
    const isAnchored = modeRef.current === "anchored";

    // --- Camera tilt (parallax) -----------------------------------------
    // Always driven by mouse position, in both anchored and free mode. In
    // free mode it composes with the cylinder's drag-driven rotation: the
    // camera follows wherever the cursor is, while the cylinder rotates
    // additively from the drag gesture — a "look-around while exploring" feel.
    //
    // Mouse Y is positive going down (DOM convention) — flip so cursor-up
    // tilts the camera up. Same idea for X: cursor-right → camera looks right
    // (= negative Y rotation in Three.js's CCW-positive convention).
    const targetPitch = -mouseNormRef.current.y * parallaxPitch;
    const targetYaw = -mouseNormRef.current.x * parallaxYaw;
    camPitchRef.current = expDamp(camPitchRef.current, targetPitch, 3.5, stepDt);
    camYawRef.current = expDamp(camYawRef.current, targetYaw, 3.5, stepDt);
    camera.rotation.x = camPitchRef.current;
    camera.rotation.y = camYawRef.current;

    if (isAnchored) {
      // ANCHORED: the cylinder itself stays still — parallax is delivered by
      // the camera tilt above. We just ease residual rotation/yOffset back
      // to their anchor positions (smooth re-centering after free mode).
      rotationRef.current = expDamp(
        rotationRef.current,
        anchorRotationRef.current,
        3.5,
        stepDt,
      );
      yOffsetRef.current = expDamp(yOffsetRef.current, 0, 3.5, stepDt);
      velocityRef.current = 0;
      yVelocityRef.current = 0;
    } else {
      // FREE: inertia-driven motion. Velocities decay; in finite mode the
      // vertical pan rubber-bands back into [-max, +max].
      if (!isDraggingRef.current) {
        velocityRef.current = expDamp(
          velocityRef.current,
          autoRotateSpeed,
          damping,
          stepDt,
        );
        rotationRef.current += velocityRef.current * stepDt;

        yVelocityRef.current = expDamp(yVelocityRef.current, 0, damping, stepDt);
        yOffsetRef.current += yVelocityRef.current * stepDt;

        if (!infiniteVertical) {
          const y = yOffsetRef.current;
          if (y > maxVerticalOffset) {
            yOffsetRef.current = expDamp(
              y,
              maxVerticalOffset,
              damping * 1.5,
              stepDt,
            );
          } else if (y < -maxVerticalOffset) {
            yOffsetRef.current = expDamp(
              y,
              -maxVerticalOffset,
              damping * 1.5,
              stepDt,
            );
          }
        }

        // Inactivity timer: after N ms with no interaction, slip back to
        // anchored mode (preserving the current rotation as the new anchor).
        if (now - lastInteractionRef.current > inactivityTimeoutMs) {
          setMode("anchored");
        }
      }
    }

    if (groupRef.current) {
      groupRef.current.rotation.y = rotationRef.current;
      // Vertical translation is applied per tile so we can wrap modulo the
      // cylinder height when `infiniteVertical` is enabled.
    }
  });

  // Vertical span of the full cylinder (used for the modulo wrap).
  const verticalSpan = rowSpacing * rows;

  // -- Click-vs-drag dispatch ------------------------------------------------
  const handleItemSelect = useCallback(
    (item: CylinderItem) => {
      if (dragMovedRef.current) return; // it was a drag, swallow the click
      onSelect?.(item);
    },
    [onSelect],
  );

  return (
    <group ref={groupRef}>
      {placements.map(({ item, angle, y, x, z }) => (
        <GalleryTile
          key={item.id}
          item={item}
          angle={angle}
          baseY={y}
          position={[x, 0, z]}
          width={itemWidth}
          height={itemHeight}
          verticalSpan={verticalSpan}
          infiniteVertical={infiniteVertical}
          getRotation={getRotation}
          getYOffset={getYOffset}
          onSelect={handleItemSelect}
        />
      ))}
    </group>
  );
}

// ----------------------------------------------------------------------------
// Single tile
// ----------------------------------------------------------------------------

interface GalleryTileProps {
  item: CylinderItem;
  angle: number;
  baseY: number;
  position: [number, number, number];
  width: number;
  height: number;
  verticalSpan: number;
  infiniteVertical: boolean;
  getRotation: () => number;
  getYOffset: () => number;
  onSelect: (item: CylinderItem) => void;
}

/** Wrap `value` into [-span/2, +span/2]. Handles negative inputs correctly. */
function wrapY(value: number, span: number) {
  const half = span / 2;
  const shifted = value + half;
  return ((shifted % span) + span) % span - half;
}

function GalleryTile({
  item,
  angle,
  baseY,
  position,
  width,
  height,
  verticalSpan,
  infiniteVertical,
  getRotation,
  getYOffset,
  onSelect,
}: GalleryTileProps) {
  const materialRef = useRef<
    THREE.MeshBasicMaterial | THREE.MeshStandardMaterial | null
  >(null);
  const groupRef = useRef<THREE.Group>(null);
  // Local target scale — gives the front tile a subtle "presence" pop.
  const scaleRef = useRef(1);

  useFrame((_, dt) => {
    const stepDt = Math.min(dt, 0.05);

    // Horizontal fade — cosine falloff vs. angular distance to the front (-Z).
    const theta = wrapAngle(angle + getRotation());
    const facing = (Math.cos(theta) + 1) * 0.5; // 0..1
    const hFade = Math.pow(facing, 1.6);

    // Vertical position. In infinite mode we wrap modulo the cylinder height,
    // so a tile that scrolls past the bottom edge reappears at the top
    // (and vice-versa) — endless vertical loop, no rubber-band.
    const rawY = baseY + getYOffset();
    const worldY = infiniteVertical ? wrapY(rawY, verticalSpan) : rawY;

    // Vertical fade — distance from the camera's Y plane.
    // Tuned so tiles fade out before reaching the wrap seam.
    const vFade = 1 / (1 + Math.pow(worldY / 3, 4));

    const opacityTarget = THREE.MathUtils.lerp(0.06, 1.0, hFade * vFade);
    const scaleTarget = THREE.MathUtils.lerp(0.88, 1.06, Math.pow(facing, 2));

    if (materialRef.current) {
      materialRef.current.opacity = expDamp(
        materialRef.current.opacity,
        opacityTarget,
        6,
        stepDt,
      );
    }
    if (groupRef.current) {
      // Apply the per-tile vertical position. Other axes were set initially.
      groupRef.current.position.y = worldY;
      scaleRef.current = expDamp(scaleRef.current, scaleTarget, 6, stepDt);
      groupRef.current.scale.setScalar(scaleRef.current);
    }
  });

  // rotation.y = angle so the plane's +Z normal points back to the axis,
  // i.e. the tile face is visible to the viewer at the origin.
  const handleClick = (e: { stopPropagation: () => void }) => {
    e.stopPropagation();
    onSelect(item);
  };

  return (
    <group ref={groupRef} position={position} rotation={[0, angle, 0]}>
      {item.src ? (
        // Suspense lets each texture stream in without blocking the rest of
        // the cylinder; the fallback uses the same prop dimensions so layout
        // doesn't jump when the image arrives.
        <Suspense
          fallback={
            <mesh onClick={handleClick}>
              <planeGeometry args={[width, height]} />
              <meshBasicMaterial
                ref={materialRef as Ref<THREE.MeshBasicMaterial>}
                color={item.color ?? "#ececec"}
                transparent
                opacity={1}
              />
            </mesh>
          }
        >
          <TexturedTile
            src={item.src}
            height={height}
            materialRef={materialRef}
            onClick={handleClick}
          />
        </Suspense>
      ) : (
        <mesh onClick={handleClick}>
          <planeGeometry args={[width, height]} />
          <meshStandardMaterial
            ref={materialRef as Ref<THREE.MeshStandardMaterial>}
            color={item.color ?? "#ececec"}
            transparent
            opacity={1}
            roughness={0.8}
            metalness={0}
          />
        </mesh>
      )}
    </group>
  );
}

/**
 * Loaded-texture variant: derives the tile width from the texture's natural
 * aspect ratio so portrait/landscape photos display without distortion.
 */
function TexturedTile({
  src,
  height,
  materialRef,
  onClick,
}: {
  src: string;
  height: number;
  materialRef: MutableRefObject<
    THREE.MeshBasicMaterial | THREE.MeshStandardMaterial | null
  >;
  onClick: (e: { stopPropagation: () => void }) => void;
}) {
  const texture = useLoader(THREE.TextureLoader, src);
  const { gl } = useThree();
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
  // Image is loaded by the time we render (useLoader suspends). Compute the
  // plane width from the image's natural aspect so the photo isn't squashed.
  const aspect = texture.image.width / texture.image.height;
  const width = height * aspect;
  return (
    <mesh onClick={onClick}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial
        ref={materialRef as Ref<THREE.MeshBasicMaterial>}
        map={texture}
        transparent
        opacity={1}
        toneMapped={false}
      />
    </mesh>
  );
}

// ----------------------------------------------------------------------------
// Drop-in DOM component (with Canvas)
// ----------------------------------------------------------------------------

export interface CylinderGallerySceneProps extends CylinderGalleryProps {
  className?: string;
  style?: CSSProperties;
  background?: string;
  /** Extra scene content (e.g. centered HTML overlay, custom lights). */
  children?: ReactNode;
}

export function CylinderGalleryScene({
  className,
  style,
  background = "#f6f5f1",
  children,
  ...gallery
}: CylinderGallerySceneProps) {
  return (
    <div
      className={className}
      style={{
        width: "100%",
        height: "100%",
        background,
        ...style,
      }}
    >
      <Canvas
        dpr={[1, 2]}
        camera={{ position: [0, 0, 0.01], fov: 75, near: 0.01, far: 100 }}
        gl={{ antialias: true, alpha: true }}
      >
        <ambientLight intensity={0.9} />
        <directionalLight position={[5, 5, 5]} intensity={0.4} />
        <ResponsiveFov />
        <CylinderGallery {...gallery} />
        {children}
      </Canvas>
    </div>
  );
}

/**
 * En portrait (mobile) le champ horizontal devient étroit : on élargit le FOV
 * vertical pour garder la sensation d'être au centre du cylindre.
 */
function ResponsiveFov() {
  const { camera, size } = useThree();
  useEffect(() => {
    const cam = camera as THREE.PerspectiveCamera;
    const aspect = size.width / Math.max(1, size.height);
    cam.fov = aspect < 0.8 ? 92 : aspect < 1.2 ? 82 : 75;
    cam.updateProjectionMatrix();
  }, [camera, size.width, size.height]);
  return null;
}

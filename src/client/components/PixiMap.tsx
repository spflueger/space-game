import { useEffect, useRef, useState } from "preact/hooks";
import { AlphaFilter, Application, BlurFilter, Container, Graphics, Text, TextStyle } from "pixi.js";
import { WARP_COLOR, dashSegments, fontCounterScale, type RenderMapModel } from "../render.js";

/** Warp planets and routes (render.ts WARP_COLOR) as a Pixi colour. */
const WARP_HEX = parseInt(WARP_COLOR.slice(1), 16);
import type { CameraState } from "../camera.js";
import { planetDetailParts, type MapDetailLevel } from "../mapDetail.js";
import { frameSide, squareOffset } from "../mapFrame.js";
import { animationFps, MAP_ANIMATION_FPS, perfCounters } from "../perf.js";
import { FALLBACK_PIXI_VIEWPORT_PX, createViewportSizer, retryAsync, type ViewportSize } from "../pixiLifecycle.js";

/** Removes and frees all children (textures of labels included), so rebuilds do not pile up. */
function destroyChildren(container: Container): void {
  for (const child of container.removeChildren()) child.destroy({ children: true });
}

/** Display objects in a Pixi subtree (for the performance meter). */
function countDisplayObjects(node: Container): number {
  let count = 1;
  for (const child of node.children) count += countDisplayObjects(child as Container);
  return count;
}

/** Sub-sector tints (map units, opacity): blob radius around a planet, the planet's own core, blur. */
const SECTOR_TINT_RADIUS = 58;
const SECTOR_TINT_CORE_RADIUS = 34;
const SECTOR_TINT_BLUR = 14;
const SECTOR_TINT_ALPHA = 0.13;
/** Galaxy outlines (DDR-014 §1.5): a thin, faint ring around each galaxy */
const GALAXY_OUTLINE_COLOR = 0xc8d2ff;
const GALAXY_OUTLINE_ALPHA = 0.16;
const GALAXY_OUTLINE_WIDTH = 1.5;

/** The renderer starts lazily and can fail on a flaky connection: try a few times before giving up. */
const INIT_ATTEMPTS = 5;
const INIT_RETRY_BASE_MS = 400;

interface PixiMapProps {
  model: RenderMapModel | null;
  selectedPlanetId: string | null;
  reachablePlanetIds: Set<string>;
  camera: CameraState;
  /** Cap for the map's animation timers (fps); 0 = defaults from MAP_ANIMATION_FPS */
  maxFps?: number;
  /** Px at the bottom under the floating card bar (`MapFrame.insetBottom`) */
  insetBottom?: number;
  /** Level of detail of the planets (SPEC §3.9, `mapDetail.ts`) */
  detail?: MapDetailLevel;
}

export function PixiMap({
  model,
  selectedPlanetId,
  reachablePlanetIds,
  camera,
  maxFps = 0,
  insetBottom = 0,
  detail = "near",
}: PixiMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const isInitializedRef = useRef(false);
  // "loading" covers the lazy renderer download, which is slow on a cold cache and would
  // otherwise look like a broken map. "failed" means every attempt to start the renderer
  // failed, so the player gets a way out.
  const [status, setStatus] = useState<"loading" | "ready" | "failed">("loading");

  // Keep references to latest model and selections so initPixi() can draw immediately upon initialization
  const modelRef = useRef(model);
  modelRef.current = model;
  const selectedPlanetIdRef = useRef(selectedPlanetId);
  selectedPlanetIdRef.current = selectedPlanetId;
  const reachablePlanetIdsRef = useRef(reachablePlanetIds);
  reachablePlanetIdsRef.current = reachablePlanetIds;
  const detailRef = useRef(detail);
  detailRef.current = detail;

  // The init effect and its ResizeObserver run once, so they must read the camera through a
  // ref. Reading the `camera` prop there would pin them to the first render's camera and snap
  // the map back to the default view on every resize while the overlay kept the real camera.
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const maxFpsRef = useRef(maxFps);
  maxFpsRef.current = maxFps;
  const insetBottomRef = useRef(insetBottom);
  insetBottomRef.current = insetBottom;

  // Single place that maps the camera onto the Pixi scene (world + parallax background).
  function applyCamera() {
    const { width, height } = viewportSizeRef.current;
    // The same frame as the SVG overlay's viewBox (mapFrame.ts): the board's 800 units sit in
    // the centred square of the (possibly wider) area above the card bar (T97)
    const frame = { width: width || 800, height: height || 800, insetBottom: insetBottomRef.current };
    const side = frameSide(frame);
    const baseScale = side / 800;
    const { x: offX, y: offY } = squareOffset(frame);
    const { panX, panY, zoom } = cameraRef.current;
    if (worldContainerRef.current) {
      worldContainerRef.current.position.set(offX + panX * baseScale, offY + panY * baseScale);
      worldContainerRef.current.scale.set(zoom * baseScale);
    }
    if (backgroundContainerRef.current) {
      // Subtle deep-space parallax
      backgroundContainerRef.current.position.set(panX * baseScale * 0.12, panY * baseScale * 0.12);
    }
    requestRender();
  }

  // Scene layers
  const backgroundContainerRef = useRef<Container | null>(null);
  const worldContainerRef = useRef<Container | null>(null);
  const routesLayerRef = useRef<Graphics | null>(null);
  const tintLayerRef = useRef<Graphics | null>(null);
  const galaxyLayerRef = useRef<Graphics | null>(null);
  const planetsContainerRef = useRef<Container | null>(null);
  const reticleContainerRef = useRef<Container | null>(null);
  const reticleLayerRef = useRef<Graphics | null>(null);

  // Animation and viewport tracking
  const viewportSizeRef = useRef({ width: 800, height: 800 });
  const starsTwinkleRef = useRef<Graphics | null>(null);

  // On-demand rendering: the canvas is redrawn only when something changed (scene, camera, size,
  // or an animation step), at most once per browser frame. The ambient animations have their own
  // slow timers instead of a 60+ fps loop, which kept the GPU busy all the time.
  const renderPendingRef = useRef(false);
  const starTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const reticleTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  function requestRender() {
    if (renderPendingRef.current) return;
    renderPendingRef.current = true;
    requestAnimationFrame(() => {
      renderPendingRef.current = false;
      const app = appRef.current;
      if (!app || !isInitializedRef.current) return;
      const t0 = performance.now();
      app.render();
      perfCounters.pixiFrames++;
      perfCounters.pixiMs += performance.now() - t0;
      perfCounters.canvasWidth = app.canvas.width;
      perfCounters.canvasHeight = app.canvas.height;
    });
  }

  function stopTimer(ref: { current: ReturnType<typeof setInterval> | null }) {
    if (ref.current) clearInterval(ref.current);
    ref.current = null;
  }

  /** Twinkle: a slow sine on the alpha of the bright stars (about one cycle per 2.6 s). */
  function startStarTimer() {
    stopTimer(starTimerRef);
    const fps = animationFps(MAP_ANIMATION_FPS.stars, maxFpsRef.current);
    const started = performance.now();
    starTimerRef.current = setInterval(() => {
      if (!starsTwinkleRef.current) return;
      const t = (performance.now() - started) / 1000;
      starsTwinkleRef.current.alpha = 0.7 + 0.3 * Math.sin(t * 2.4);
      requestRender();
    }, 1000 / fps);
  }

  /** Rotating ring around the selected planet: runs only while it is visible. */
  function syncReticleTimer(restart = false) {
    const visible = reticleContainerRef.current?.visible ?? false;
    if (!visible || restart) stopTimer(reticleTimerRef);
    if (!visible || reticleTimerRef.current) return;
    const fps = animationFps(MAP_ANIMATION_FPS.reticle, maxFpsRef.current);
    let last = performance.now();
    reticleTimerRef.current = setInterval(() => {
      const now = performance.now();
      if (reticleContainerRef.current) {
        reticleContainerRef.current.rotation += 0.9 * ((now - last) / 1000);
      }
      last = now;
      requestRender();
    }, 1000 / fps);
  }

  // Initialize Pixi Application
  useEffect(() => {
    let isMounted = true;
    // Tracks the container size across the async init, see `createViewportSizer`
    const sizer = createViewportSizer();

    // Resize the renderer and everything derived from its size (background, camera, fonts)
    function applyViewportSize(size: ViewportSize) {
      const app = appRef.current;
      if (!app || !isInitializedRef.current) return;
      viewportSizeRef.current = { ...size };
      const currentDpr = Math.max(1, window.devicePixelRatio || 1);
      app.renderer.resize(size.width, size.height, currentDpr);
      if (backgroundContainerRef.current) {
        setupCosmicBackground(backgroundContainerRef.current);
      }
      applyCamera();
      drawScene();
      requestRender();
    }

    async function startApplication(size: ViewportSize): Promise<Application> {
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      // A failed init leaves an unusable Application behind, so every attempt gets a fresh one
      const candidate = new Application();
      try {
        await candidate.init({
          width: size.width,
          height: size.height,
          backgroundColor: 0x070a12,
          backgroundAlpha: 1,
          antialias: true,
          resolution: dpr,
          autoDensity: true,
          // No continuous render loop: see requestRender()
          autoStart: false,
        });
      } catch (err) {
        try {
          candidate.destroy(true);
        } catch {
          // nothing usable to clean up
        }
        throw err;
      }
      return candidate;
    }

    async function initPixi() {
      if (!containerRef.current) return;

      const rect = containerRef.current.getBoundingClientRect();
      sizer.measure(rect.width, rect.height);
      const initialSize = sizer.latest ?? { width: FALLBACK_PIXI_VIEWPORT_PX, height: FALLBACK_PIXI_VIEWPORT_PX };
      viewportSizeRef.current = { ...initialSize };

      let app: Application;
      try {
        app = await retryAsync(() => startApplication(initialSize), {
          attempts: INIT_ATTEMPTS,
          delayMs: (failedAttempt) => INIT_RETRY_BASE_MS * 2 ** (failedAttempt - 1),
          cancelled: () => !isMounted,
          onError: (err, attempt) => console.warn(`Map renderer init failed (attempt ${attempt})`, err),
        });
      } catch (err) {
        if (isMounted) {
          console.error("Map renderer could not be started", err);
          setStatus("failed");
        }
        return;
      }

      if (!isMounted) {
        app.destroy(true);
        return;
      }

      appRef.current = app;
      isInitializedRef.current = true;

      const view = app.canvas;
      view.id = "game-pixi-canvas";
      view.style.width = "100%";
      view.style.height = "100%";
      view.style.display = "block";
      view.style.position = "absolute";
      view.style.top = "0";
      view.style.left = "0";
      view.style.pointerEvents = "none";

      // Layers hierarchy
      const bgContainer = new Container();
      const world = new Container();
      // Sub-sector tints (DDR-006 §5): drawn opaque, then blurred and faded as one layer, so
      // overlapping blobs neither stack up nor show hard edges
      const tints = new Graphics();
      tints.filters = [new BlurFilter({ strength: SECTOR_TINT_BLUR }), new AlphaFilter({ alpha: SECTOR_TINT_ALPHA })];
      const galaxies = new Graphics();
      const routes = new Graphics();
      const planets = new Container();
      const reticleContainer = new Container();
      const reticle = new Graphics();
      reticleContainer.addChild(reticle);
      reticleContainer.visible = false;

      world.addChild(tints);
      world.addChild(galaxies);
      world.addChild(routes);
      world.addChild(planets);
      world.addChild(reticleContainer);

      app.stage.addChild(bgContainer);
      app.stage.addChild(world);

      backgroundContainerRef.current = bgContainer;
      worldContainerRef.current = world;
      routesLayerRef.current = routes;
      tintLayerRef.current = tints;
      galaxyLayerRef.current = galaxies;
      planetsContainerRef.current = planets;
      reticleContainerRef.current = reticleContainer;
      reticleLayerRef.current = reticle;

      if (!containerRef.current || !isMounted) {
        app.destroy(true);
        return;
      }

      containerRef.current.appendChild(view);

      // The container may have been resized while the renderer was starting (the lazy renderer
      // chunk makes that window long on a cold cache). Catch up before the first draw.
      const correction = sizer.rendererReady(initialSize);
      if (correction !== null) {
        viewportSizeRef.current = { ...correction };
        app.renderer.resize(correction.width, correction.height, Math.max(1, window.devicePixelRatio || 1));
      }

      // Deep space ambiance (nebulae and multi-tier starfield)
      setupCosmicBackground(bgContainer);

      applyCamera();

      // Render the scene immediately upon initialization
      drawScene();
      syncReticleTimer();

      startStarTimer();
      requestRender();

      setStatus("ready");
    }

    // The first observation also reports the size at mount, even while the renderer is still
    // starting. `sizer` remembers it, and `initPixi` applies it once the renderer is up.
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        const size = sizer.measure(width, height);
        if (size !== null) applyViewportSize(size);
      }
    });

    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    initPixi();

    return () => {
      isMounted = false;
      resizeObserver.disconnect();
      stopTimer(starTimerRef);
      stopTimer(reticleTimerRef);
      if (appRef.current) {
        appRef.current.destroy(true, { children: true });
        appRef.current = null;
        isInitializedRef.current = false;
      }
    };
  }, []);

  useEffect(() => {
    if (!appRef.current) return;
    startStarTimer();
    syncReticleTimer(true);
  }, [maxFps]);

  // Update camera transforms whenever camera state changes
  useEffect(() => {
    applyCamera();
  }, [camera.panX, camera.panY, camera.zoom, insetBottom]);

  // Deep space background with nebulae and multi-tier starfield
  function setupCosmicBackground(container: Container) {
    destroyChildren(container);

    const w = Math.max(800, viewportSizeRef.current.width);
    const h = Math.max(800, viewportSizeRef.current.height);

    // 1. Nebulae layer (smooth cosmic gas clouds)
    const nebulaG = new Graphics();
    const nebulae = [
      { x: w * 0.28, y: h * 0.25, r: w * 0.35, color: 0x3b1d75, alpha: 0.16 },
      { x: w * 0.72, y: h * 0.68, r: w * 0.40, color: 0x0c4a6e, alpha: 0.15 },
      { x: w * 0.50, y: h * 0.48, r: w * 0.30, color: 0x1e3a8a, alpha: 0.12 },
      { x: w * 0.82, y: h * 0.22, r: w * 0.25, color: 0x581c87, alpha: 0.14 },
    ];

    for (const neb of nebulae) {
      // Multi-layer concentric gradient falloff
      nebulaG.circle(neb.x, neb.y, neb.r);
      nebulaG.fill({ color: neb.color, alpha: neb.alpha * 0.35 });
      nebulaG.circle(neb.x, neb.y, neb.r * 0.65);
      nebulaG.fill({ color: neb.color, alpha: neb.alpha * 0.65 });
      nebulaG.circle(neb.x, neb.y, neb.r * 0.35);
      nebulaG.fill({ color: neb.color, alpha: neb.alpha });
    }
    container.addChild(nebulaG);

    // 2. Tactical galactic coordinate rings
    const gridG = new Graphics();
    const cx = w * 0.5;
    const cy = h * 0.5;
    const ringRadii = [w * 0.18, w * 0.36, w * 0.54];
    for (const r of ringRadii) {
      gridG.circle(cx, cy, r);
      gridG.stroke({ color: 0x334155, width: 1, alpha: 0.15 });
    }
    // Crosshair axes
    gridG.moveTo(cx - w * 0.55, cy);
    gridG.lineTo(cx + w * 0.55, cy);
    gridG.stroke({ color: 0x334155, width: 1, alpha: 0.1 });
    gridG.moveTo(cx, cy - h * 0.55);
    gridG.lineTo(cx, cy + h * 0.55);
    gridG.stroke({ color: 0x334155, width: 1, alpha: 0.1 });
    container.addChild(gridG);

    // 3. Static stars (background micro-stars)
    const staticStarsG = new Graphics();
    let seed = 1337;
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }

    for (let i = 0; i < 120; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = rand() * 0.8 + 0.5;
      const alpha = rand() * 0.5 + 0.2;
      const colors = [0xffffff, 0xc7d2fe, 0xbae6fd, 0xe0e7ff];
      const color = colors[Math.floor(rand() * colors.length)];
      staticStarsG.circle(x, y, r);
      staticStarsG.fill({ color, alpha });
    }
    container.addChild(staticStarsG);

    // 4. Twinkling stars & stellar beacons
    const twinkleG = new Graphics();
    for (let i = 0; i < 40; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = rand() * 1.5 + 1.0;
      const colors = [0x60a5fa, 0xfef08a, 0x38bdf8, 0xffffff];
      const color = colors[Math.floor(rand() * colors.length)];

      twinkleG.circle(x, y, r);
      twinkleG.fill({ color, alpha: 0.8 });

      // Major beacons get subtle cross spikes
      if (i < 12) {
        twinkleG.circle(x, y, r * 3.5);
        twinkleG.fill({ color, alpha: 0.18 });

        const spikeLen = r * 4.0;
        twinkleG.moveTo(x - spikeLen, y);
        twinkleG.lineTo(x + spikeLen, y);
        twinkleG.stroke({ color, width: 1, alpha: 0.4 });
        twinkleG.moveTo(x, y - spikeLen);
        twinkleG.lineTo(x, y + spikeLen);
        twinkleG.stroke({ color, width: 1, alpha: 0.4 });
      }
    }
    container.addChild(twinkleG);
    starsTwinkleRef.current = twinkleG;
  }

  // Update routes, planets, and reticles whenever model or selections change
  function drawScene() {
    if (!isInitializedRef.current) return;
    const currentModel = modelRef.current;
    if (!currentModel) return;
    const currentSelectedId = selectedPlanetIdRef.current;
    const currentReachable = reachablePlanetIdsRef.current;

    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const textResolution = Math.max(3, dpr * 2);

    // Fixed spacing (T181): markers shrink with the planets on dense maps
    const ps = currentModel.planetScale ?? 1;

    // 0. Sub-sector tints: a blob around every planet, then a smaller one so each planet sits on
    // its own colour where neighbouring blobs overlap
    const tintG = tintLayerRef.current;
    if (tintG) {
      tintG.clear();
      const areas = currentModel.sectorTints ?? [];
      for (const pass of [SECTOR_TINT_RADIUS, SECTOR_TINT_CORE_RADIUS]) {
        for (const area of areas) {
          for (const pt of area.points) tintG.circle(pt.x, pt.y, pass * ps);
          tintG.fill({ color: parseInt(area.color.slice(1), 16) });
        }
      }
      tintG.visible = areas.length > 0;
    }

    // 0b. Galaxy outlines (clusters maps)
    const galaxyG = galaxyLayerRef.current;
    if (galaxyG) {
      galaxyG.clear();
      const outlines = currentModel.galaxyOutlines ?? [];
      for (const o of outlines) galaxyG.circle(o.x, o.y, o.r);
      if (outlines.length > 0) galaxyG.stroke({ color: GALAXY_OUTLINE_COLOR, alpha: GALAXY_OUTLINE_ALPHA, width: GALAXY_OUTLINE_WIDTH * ps });
      galaxyG.visible = outlines.length > 0;
    }

    // 1. Draw Routes
    const routeG = routesLayerRef.current;
    if (routeG) {
      routeG.clear();
      for (const r of currentModel.routes) {
        const isConnectedToSelected =
          Boolean(currentSelectedId && (r.fromId === currentSelectedId || r.toId === currentSelectedId));

        if (r.warp) {
          // Warp route: a dashed violet lane, brighter when it starts at the selected planet
          for (const [x1, y1, x2, y2] of dashSegments(r.x1, r.y1, r.x2, r.y2)) {
            routeG.moveTo(x1, y1);
            routeG.lineTo(x2, y2);
          }
          routeG.stroke({ color: WARP_HEX, width: (isConnectedToSelected ? 3.0 : 2.0) * ps, alpha: isConnectedToSelected ? 0.95 : 0.55 });
        } else if (isConnectedToSelected) {
          // Hyperspace active route: outer electric glow + mid laser + core white beam
          routeG.moveTo(r.x1, r.y1);
          routeG.lineTo(r.x2, r.y2);
          routeG.stroke({ color: 0x1d4ed8, width: 6.5 * ps, alpha: 0.4 });

          routeG.moveTo(r.x1, r.y1);
          routeG.lineTo(r.x2, r.y2);
          routeG.stroke({ color: 0x38bdf8, width: 3.0 * ps, alpha: 0.95 });

          routeG.moveTo(r.x1, r.y1);
          routeG.lineTo(r.x2, r.y2);
          routeG.stroke({ color: 0xffffff, width: 1.5 * ps, alpha: 0.95 });
        } else {
          // Standard galactic route corridor
          routeG.moveTo(r.x1, r.y1);
          routeG.lineTo(r.x2, r.y2);
          routeG.stroke({ color: 0x1e293b, width: 3.0 * ps, alpha: 0.5 });

          routeG.moveTo(r.x1, r.y1);
          routeG.lineTo(r.x2, r.y2);
          routeG.stroke({ color: 0x334155, width: 1.5 * ps, alpha: 0.9 });
        }
      }
    }

    // 2. Draw Planets and Interactive Highlights
    const planetsContainer = planetsContainerRef.current;
    const reticleG = reticleLayerRef.current;

    if (planetsContainer) {
      destroyChildren(planetsContainer);

      for (const p of currentModel.planets) {
        const isSelected = p.id === currentSelectedId;
        const isReachable = currentReachable.has(p.id);
        const parts = planetDetailParts(detailRef.current, isSelected || isReachable);
        const hexColor = parseInt(p.color.replace("#", ""), 16);

        const planetG = new Graphics();

        // Atmospheric radial halo
        planetG.circle(p.x, p.y, p.radius + 7 * ps);
        planetG.fill({ color: hexColor, alpha: 0.2 });

        planetG.circle(p.x, p.y, p.radius + 3.5 * ps);
        planetG.fill({ color: hexColor, alpha: 0.35 });

        // Base planetary sphere
        planetG.circle(p.x, p.y, p.radius);
        planetG.fill({ color: hexColor });

        // Spherical 3D shading: sunlit crescent (top-left) and shadow terminator (bottom-right)
        planetG.circle(p.x - p.radius * 0.22, p.y - p.radius * 0.22, p.radius * 0.72);
        planetG.fill({ color: 0xffffff, alpha: 0.26 });

        planetG.circle(p.x + p.radius * 0.2, p.y + p.radius * 0.2, p.radius * 0.78);
        planetG.fill({ color: 0x030712, alpha: 0.35 });

        // Planetary rim edge stroke
        const rimColor = isSelected
          ? 0xfacc15
          : isReachable
          ? 0x38bdf8
          : p.isOwned
          ? 0xffffff
          : 0x475569;
        const rimWidth = (isSelected || isReachable ? 2.5 : p.isOwned ? 2.0 : 1.5) * ps;

        planetG.circle(p.x, p.y, p.radius);
        planetG.stroke({ color: rimColor, width: rimWidth });

        // Sci-Fi equatorial ring for large planets
        if (parts.badge && p.radius >= 18 * ps) {
          planetG.ellipse(p.x, p.y, p.radius * 1.55, p.radius * 0.42);
          planetG.stroke({ color: 0x94a3b8, width: 1.4 * ps, alpha: 0.35 });
        }

        // Warp planet: a dashed violet ring outside the halo
        if (p.warp) {
          const ring = p.radius + 10 * ps;
          const steps = 16;
          for (let i = 0; i < steps; i += 2) {
            const a0 = (i / steps) * Math.PI * 2;
            const a1 = ((i + 1) / steps) * Math.PI * 2;
            planetG.moveTo(p.x + Math.cos(a0) * ring, p.y + Math.sin(a0) * ring);
            planetG.arc(p.x, p.y, ring, a0, a1);
          }
          planetG.stroke({ color: WARP_HEX, width: 2.0 * ps, alpha: 0.9 });
        }

        // Reachable tactical target ring
        if (isReachable) {
          planetG.circle(p.x, p.y, p.radius + 6 * ps);
          planetG.stroke({ color: 0x38bdf8, width: 2.0 * ps, alpha: 0.85 });
        }

        const currentZoom = cameraRef.current.zoom;
        // The shorter side shows the board's 800 units (T97), so the scales follow it. Shrunk
        // planets (T181) shrink their texts too, down to the same on-screen minimum.
        const currentViewportWidth =
          Math.min(viewportSizeRef.current.width || 800, viewportSizeRef.current.height || 800);
        const forceScale = ps * fontCounterScale(currentViewportWidth, currentZoom * ps, 11, 12);
        const nameScale = ps * fontCounterScale(currentViewportWidth, currentZoom * ps, 11, 11);

        // Forces Display Badge: dark pill backdrop for guaranteed crisp contrast
        if (parts.badge) {
          const badgeW = 28 * ps;
          const badgeH = 18 * ps;
          planetG.roundRect(p.x - badgeW / 2, p.y - badgeH / 2, badgeW, badgeH, 5 * ps);
          planetG.fill({ color: 0x030712, alpha: 0.82 });
          planetG.stroke({
            color: isSelected ? 0xfacc15 : isReachable ? 0x38bdf8 : 0x334155,
            width: 1.2 * ps,
          });
        }

        // The viewer's capital: a gold star sitting on the planet's top edge
        if (p.capital) {
          const sy = p.y - p.radius - 2 * ps;
          planetG.star(p.x, sy, 5, 9 * ps, 4 * ps);
          planetG.fill({ color: 0xfacc15 });
          planetG.stroke({ color: 0x030712, width: 1.5 * ps, alpha: 0.9 });
        }

        planetsContainer.addChild(planetG);


        // High-DPI Force Count Text
        if (parts.badge) {
          const forceText = new Text({
            text: p.forcesDisplay,
            style: new TextStyle({
              fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif",
              fontSize: 12,
              fontWeight: "bold",
              fill: "#ffffff",
              align: "center",
            }),
            resolution: textResolution,
          });
          forceText.scale.set(forceScale);
          forceText.anchor.set(0.5, 0.5);
          forceText.position.set(p.x, p.y);
          planetsContainer.addChild(forceText);
        }
        if (!parts.name) continue;

        // Name under the planet, in its sub-sector's colour (DDR-006 §5): short ("B3") on new maps
        const label = p.name;
        const labelColor = p.tint ?? "#94a3b8";
        const nameText = new Text({
          text: label,
          style: new TextStyle({
            fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif",
            fontSize: 11,
            fontWeight: p.tint ? "700" : "600",
            fill: labelColor,
            align: "center",
            letterSpacing: 0.4,
          }),
          resolution: textResolution,
        });
        nameText.scale.set(nameScale);
        nameText.anchor.set(0.5, 0);
        nameText.position.set(p.x, p.y + p.radius + 6 * nameScale);

        const nameW = Math.max(22 * nameScale, (label.length * 7 + 10) * nameScale);
        const nameH = 17 * nameScale;
        const nameBg = new Graphics();
        nameBg.roundRect(p.x - nameW / 2, p.y + p.radius + 4 * nameScale, nameW, nameH, (label.length <= 3 ? 8.5 : 4) * nameScale);
        nameBg.fill({ color: 0x030712, alpha: 0.85 });
        nameBg.stroke({ color: p.tint ? parseInt(p.tint.slice(1), 16) : 0x1e293b, width: 1, alpha: p.tint ? 0.6 : 0.9 });

        planetsContainer.addChild(nameBg);
        planetsContainer.addChild(nameText);
      }
    }

    // 3. Draw Selected Planet Tactical Reticle
    if (reticleG && reticleContainerRef.current) {
      reticleG.clear();
      const selected = currentSelectedId ? currentModel.planets.find((p) => p.id === currentSelectedId) : null;
      if (selected) {
        reticleContainerRef.current.visible = true;
        reticleContainerRef.current.position.set(selected.x, selected.y);
        // Drawn at full size and scaled with the planets (T181)
        reticleContainerRef.current.scale.set(ps);
        const r = selected.radius / ps + 8;
        // Outer pulsing beacon halo
        reticleG.circle(0, 0, r + 5);
        reticleG.stroke({ color: 0xfef08a, width: 1.2, alpha: 0.5 });

        // 4 corner targeting brackets
        const arcLen = 0.5; // in radians
        const corners = [0.25 * Math.PI, 0.75 * Math.PI, 1.25 * Math.PI, 1.75 * Math.PI];
        for (const angle of corners) {
          reticleG.arc(0, 0, r, angle - arcLen / 2, angle + arcLen / 2);
          reticleG.stroke({ color: 0xfacc15, width: 2.5, alpha: 0.95 });
        }

        // Cardinal tick marks
        const tickDist = r + 3;
        const tickLen = 4;
        // North
        reticleG.moveTo(0, -tickDist);
        reticleG.lineTo(0, -tickDist - tickLen);
        reticleG.stroke({ color: 0xfacc15, width: 2, alpha: 0.9 });
        // South
        reticleG.moveTo(0, tickDist);
        reticleG.lineTo(0, tickDist + tickLen);
        reticleG.stroke({ color: 0xfacc15, width: 2, alpha: 0.9 });
        // East
        reticleG.moveTo(tickDist, 0);
        reticleG.lineTo(tickDist + tickLen, 0);
        reticleG.stroke({ color: 0xfacc15, width: 2, alpha: 0.9 });
        // West
        reticleG.moveTo(-tickDist, 0);
        reticleG.lineTo(-tickDist - tickLen, 0);
        reticleG.stroke({ color: 0xfacc15, width: 2, alpha: 0.9 });
      } else {
        reticleContainerRef.current.visible = false;
      }
    }
  }

  // Update routes, planets, and reticles whenever model or selections change
  useEffect(() => {
    drawScene();
    syncReticleTimer();
    requestRender();
    perfCounters.sceneRebuilds++;
    if (appRef.current) perfCounters.sceneObjects = countDisplayObjects(appRef.current.stage);
  }, [model, selectedPlanetId, reachablePlanetIds, detail]);

  return (
    <>
      <div
        ref={containerRef}
        id="pixi-viewport-wrapper"
        style={{
          width: "100%",
          height: "100%",
          position: "absolute",
          top: 0,
          left: 0,
          aspectRatio: "1 / 1",
          pointerEvents: "none",
        }}
      />
      {status !== "ready" && (
        <div
          id="pixi-status"
          role={status === "failed" ? "alert" : "status"}
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            width: "100%",
            height: "100%",
            zIndex: 5,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: "12px",
            color: "#94a3b8",
            textAlign: "center",
            pointerEvents: "none",
          }}
        >
          <span>{status === "failed" ? "The map could not be loaded." : "Loading map…"}</span>
          {status === "failed" && (
            <button
              type="button"
              class="btn btn-primary"
              style={{ pointerEvents: "auto" }}
              onClick={() => window.location.reload()}
            >
              Reload
            </button>
          )}
        </div>
      )}
    </>
  );
}

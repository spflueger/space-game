import { useEffect, useRef } from "preact/hooks";
import { Application, Container, Graphics, Text, TextStyle, UPDATE_PRIORITY } from "pixi.js";
import { fontCounterScale, type RenderMapModel } from "../render.js";
import type { CameraState } from "../camera.js";
import { perfCounters } from "../perf.js";

/** Display objects in a Pixi subtree (for the performance meter). */
function countDisplayObjects(node: Container): number {
  let count = 1;
  for (const child of node.children) count += countDisplayObjects(child as Container);
  return count;
}

interface PixiMapProps {
  model: RenderMapModel | null;
  selectedPlanetId: string | null;
  reachablePlanetIds: Set<string>;
  camera: CameraState;
  /** Frame-rate cap for the map's render loop; 0 = no cap (monitor refresh rate) */
  maxFps?: number;
}

export function PixiMap({
  model,
  selectedPlanetId,
  reachablePlanetIds,
  camera,
  maxFps = 0,
}: PixiMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const isInitializedRef = useRef(false);

  // Keep references to latest model and selections so initPixi() can draw immediately upon initialization
  const modelRef = useRef(model);
  modelRef.current = model;
  const selectedPlanetIdRef = useRef(selectedPlanetId);
  selectedPlanetIdRef.current = selectedPlanetId;
  const reachablePlanetIdsRef = useRef(reachablePlanetIds);
  reachablePlanetIdsRef.current = reachablePlanetIds;

  // The init effect and its ResizeObserver run once, so they must read the camera through a
  // ref. Reading the `camera` prop there would pin them to the first render's camera and snap
  // the map back to the default view on every resize while the overlay kept the real camera.
  const cameraRef = useRef(camera);
  cameraRef.current = camera;
  const maxFpsRef = useRef(maxFps);
  maxFpsRef.current = maxFps;

  // Single place that maps the camera onto the Pixi scene (world + parallax background).
  function applyCamera() {
    const { width, height } = viewportSizeRef.current;
    const baseScale = Math.min(width || 800, height || 800) / 800;
    const { panX, panY, zoom } = cameraRef.current;
    if (worldContainerRef.current) {
      worldContainerRef.current.position.set(panX * baseScale, panY * baseScale);
      worldContainerRef.current.scale.set(zoom * baseScale);
    }
    if (backgroundContainerRef.current) {
      // Subtle deep-space parallax
      backgroundContainerRef.current.position.set(panX * baseScale * 0.12, panY * baseScale * 0.12);
    }
  }

  // Scene layers
  const backgroundContainerRef = useRef<Container | null>(null);
  const worldContainerRef = useRef<Container | null>(null);
  const routesLayerRef = useRef<Graphics | null>(null);
  const planetsContainerRef = useRef<Container | null>(null);
  const reticleContainerRef = useRef<Container | null>(null);
  const reticleLayerRef = useRef<Graphics | null>(null);

  // Animation and viewport tracking
  const viewportSizeRef = useRef({ width: 800, height: 800 });
  const starsTwinkleRef = useRef<Graphics | null>(null);

  // Initialize Pixi Application
  useEffect(() => {
    let isMounted = true;
    const app = new Application();

    async function initPixi() {
      if (!containerRef.current) return;

      const rect = containerRef.current.getBoundingClientRect();
      const initialSize = Math.max(200, Math.min(rect.width || 800, rect.height || 800));
      const dpr = Math.max(1, window.devicePixelRatio || 1);

      viewportSizeRef.current = { width: initialSize, height: initialSize };

      await app.init({
        width: initialSize,
        height: initialSize,
        backgroundColor: 0x070a12,
        backgroundAlpha: 1,
        antialias: true,
        resolution: dpr,
        autoDensity: true,
      });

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
      const routes = new Graphics();
      const planets = new Container();
      const reticleContainer = new Container();
      const reticle = new Graphics();
      reticleContainer.addChild(reticle);
      reticleContainer.visible = false;

      world.addChild(routes);
      world.addChild(planets);
      world.addChild(reticleContainer);

      app.stage.addChild(bgContainer);
      app.stage.addChild(world);

      backgroundContainerRef.current = bgContainer;
      worldContainerRef.current = world;
      routesLayerRef.current = routes;
      planetsContainerRef.current = planets;
      reticleContainerRef.current = reticleContainer;
      reticleLayerRef.current = reticle;

      if (!containerRef.current || !isMounted) {
        app.destroy(true);
        return;
      }

      containerRef.current.appendChild(view);

      // Deep space ambiance (nebulae and multi-tier starfield)
      setupCosmicBackground(bgContainer);

      applyCamera();

      // Render the scene immediately upon initialization
      drawScene();

      app.ticker.maxFPS = maxFpsRef.current;

      // Performance meter: CPU time of each Pixi frame, from before the updates to after the render
      let frameStart = 0;
      app.ticker.add(() => {
        frameStart = performance.now();
      }, undefined, UPDATE_PRIORITY.INTERACTION + 1);
      app.ticker.add(() => {
        perfCounters.pixiFrames++;
        perfCounters.pixiMs += performance.now() - frameStart;
        perfCounters.canvasWidth = app.canvas.width;
        perfCounters.canvasHeight = app.canvas.height;
      }, undefined, UPDATE_PRIORITY.UTILITY);

      // Continuous ambient animation ticker
      let elapsed = 0;
      app.ticker.add((ticker) => {
        elapsed += ticker.deltaTime;

        // Smooth 60 FPS hardware rotation of targeting reticle around selected planet
        if (reticleContainerRef.current && reticleContainerRef.current.visible) {
          reticleContainerRef.current.rotation += 0.015 * ticker.deltaTime;
        }

        // Subtle cosmic twinkle
        if (starsTwinkleRef.current) {
          starsTwinkleRef.current.alpha = 0.7 + 0.3 * Math.sin(elapsed * 0.04);
        }
      });
    }

    initPixi();

    // ResizeObserver to handle container size changes smoothly without blur or distortion
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        const size = Math.max(50, Math.min(width, height));
        if (size > 50 && appRef.current && isInitializedRef.current) {
          viewportSizeRef.current = { width: size, height: size };
          const currentDpr = Math.max(1, window.devicePixelRatio || 1);
          appRef.current.renderer.resize(size, size, currentDpr);

          if (backgroundContainerRef.current) {
            setupCosmicBackground(backgroundContainerRef.current);
          }
          applyCamera();
        }
      }
    });

    if (containerRef.current) {
      resizeObserver.observe(containerRef.current);
    }

    return () => {
      isMounted = false;
      resizeObserver.disconnect();
      if (appRef.current) {
        appRef.current.destroy(true, { children: true });
        appRef.current = null;
        isInitializedRef.current = false;
      }
    };
  }, []);

  useEffect(() => {
    if (appRef.current) appRef.current.ticker.maxFPS = maxFps;
  }, [maxFps]);

  // Update camera transforms whenever camera state changes
  useEffect(() => {
    applyCamera();
  }, [camera.panX, camera.panY, camera.zoom]);

  // Deep space background with nebulae and multi-tier starfield
  function setupCosmicBackground(container: Container) {
    container.removeChildren();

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

    // 1. Draw Routes
    const routeG = routesLayerRef.current;
    if (routeG) {
      routeG.clear();
      for (const r of currentModel.routes) {
        const isConnectedToSelected =
          Boolean(currentSelectedId && (r.fromId === currentSelectedId || r.toId === currentSelectedId));

        if (isConnectedToSelected) {
          // Hyperspace active route: outer electric glow + mid laser + core white beam
          routeG.moveTo(r.x1, r.y1);
          routeG.lineTo(r.x2, r.y2);
          routeG.stroke({ color: 0x1d4ed8, width: 6.5, alpha: 0.4 });

          routeG.moveTo(r.x1, r.y1);
          routeG.lineTo(r.x2, r.y2);
          routeG.stroke({ color: 0x38bdf8, width: 3.0, alpha: 0.95 });

          routeG.moveTo(r.x1, r.y1);
          routeG.lineTo(r.x2, r.y2);
          routeG.stroke({ color: 0xffffff, width: 1.5, alpha: 0.95 });
        } else {
          // Standard galactic route corridor
          routeG.moveTo(r.x1, r.y1);
          routeG.lineTo(r.x2, r.y2);
          routeG.stroke({ color: 0x1e293b, width: 3.0, alpha: 0.5 });

          routeG.moveTo(r.x1, r.y1);
          routeG.lineTo(r.x2, r.y2);
          routeG.stroke({ color: 0x334155, width: 1.5, alpha: 0.9 });
        }
      }
    }

    // 2. Draw Planets and Interactive Highlights
    const planetsContainer = planetsContainerRef.current;
    const reticleG = reticleLayerRef.current;

    if (planetsContainer) {
      planetsContainer.removeChildren();

      for (const p of currentModel.planets) {
        const isSelected = p.id === currentSelectedId;
        const isReachable = currentReachable.has(p.id);
        const hexColor = parseInt(p.color.replace("#", ""), 16);

        const planetG = new Graphics();

        // Atmospheric radial halo
        planetG.circle(p.x, p.y, p.radius + 7);
        planetG.fill({ color: hexColor, alpha: 0.2 });

        planetG.circle(p.x, p.y, p.radius + 3.5);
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
        const rimWidth = isSelected || isReachable ? 2.5 : p.isOwned ? 2.0 : 1.5;

        planetG.circle(p.x, p.y, p.radius);
        planetG.stroke({ color: rimColor, width: rimWidth });

        // Sci-Fi equatorial ring for large planets
        if (p.radius >= 18) {
          planetG.ellipse(p.x, p.y, p.radius * 1.55, p.radius * 0.42);
          planetG.stroke({ color: 0x94a3b8, width: 1.4, alpha: 0.35 });
        }

        // Reachable tactical target ring
        if (isReachable) {
          planetG.circle(p.x, p.y, p.radius + 6);
          planetG.stroke({ color: 0x38bdf8, width: 2.0, alpha: 0.85 });
        }

        // Forces Display Badge: dark pill backdrop for guaranteed crisp contrast
        const badgeW = 28;
        const badgeH = 18;
        planetG.roundRect(p.x - badgeW / 2, p.y - badgeH / 2, badgeW, badgeH, 5);
        planetG.fill({ color: 0x030712, alpha: 0.82 });
        planetG.stroke({
          color: isSelected ? 0xfacc15 : isReachable ? 0x38bdf8 : 0x334155,
          width: 1.2,
        });

        planetsContainer.addChild(planetG);

        const currentZoom = cameraRef.current.zoom;
        const currentViewportWidth = viewportSizeRef.current.width || 800;
        const forceScale = fontCounterScale(currentViewportWidth, currentZoom, 11, 12);
        const nameScale = fontCounterScale(currentViewportWidth, currentZoom, 11, 11);

        // High-DPI Force Count Text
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

        // Planet Name Pill Backdrop & Text
        const nameText = new Text({
          text: p.name,
          style: new TextStyle({
            fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif",
            fontSize: 11,
            fontWeight: "600",
            fill: "#94a3b8",
            align: "center",
            letterSpacing: 0.4,
          }),
          resolution: textResolution,
        });
        nameText.scale.set(nameScale);
        nameText.anchor.set(0.5, 0);
        nameText.position.set(p.x, p.y + p.radius + 6 * nameScale);

        const nameW = Math.max(34 * nameScale, (p.name.length * 7 + 10) * nameScale);
        const nameH = 17 * nameScale;
        const nameBg = new Graphics();
        nameBg.roundRect(p.x - nameW / 2, p.y + p.radius + 4 * nameScale, nameW, nameH, 4 * nameScale);
        nameBg.fill({ color: 0x030712, alpha: 0.85 });
        nameBg.stroke({ color: 0x1e293b, width: 1, alpha: 0.9 });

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
        const r = selected.radius + 8;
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
    perfCounters.sceneRebuilds++;
    if (appRef.current) perfCounters.sceneObjects = countDisplayObjects(appRef.current.stage);
  }, [model, selectedPlanetId, reachablePlanetIds]);

  return (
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
  );
}

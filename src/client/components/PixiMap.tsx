import { useEffect, useRef } from "preact/hooks";
import { Application, Container, Graphics, Text, TextStyle } from "pixi.js";
import type { RenderMapModel } from "../render.js";
import type { CameraState } from "../camera.js";

interface PixiMapProps {
  model: RenderMapModel | null;
  selectedPlanetId: string | null;
  reachablePlanetIds: Set<string>;
  camera: CameraState;
}

export function PixiMap({
  model,
  selectedPlanetId,
  reachablePlanetIds,
  camera,
}: PixiMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const isInitializedRef = useRef(false);

  // Scene layers
  const backgroundLayerRef = useRef<Graphics | null>(null);
  const worldContainerRef = useRef<Container | null>(null);
  const routesLayerRef = useRef<Graphics | null>(null);
  const planetsContainerRef = useRef<Container | null>(null);

  // Initialize Pixi Application
  useEffect(() => {
    let isMounted = true;
    const app = new Application();

    async function initPixi() {
      if (!containerRef.current) return;
      await app.init({
        width: 800,
        height: 800,
        backgroundColor: 0x0d1117,
        backgroundAlpha: 0, // transparent so container background shows through
        antialias: true,
        resolution: window.devicePixelRatio || 1,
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
      view.style.maxWidth = "100%";
      view.style.maxHeight = "100%";
      view.style.aspectRatio = "1 / 1";
      view.style.display = "block";
      view.style.position = "absolute";
      view.style.top = "0";
      view.style.left = "0";
      view.style.pointerEvents = "none";

      // Layers
      const bg = new Graphics();
      const world = new Container();
      const routes = new Graphics();
      const planets = new Container();

      world.addChild(routes);
      world.addChild(planets);

      app.stage.addChild(bg);
      app.stage.addChild(world);

      backgroundLayerRef.current = bg;
      worldContainerRef.current = world;
      routesLayerRef.current = routes;
      planetsContainerRef.current = planets;

      // Apply initial camera
      world.position.set(camera.panX, camera.panY);
      world.scale.set(camera.zoom);

      containerRef.current.appendChild(view);

      // Starfield / subtle space ambient background
      drawStarfield(bg);
    }

    initPixi();

    return () => {
      isMounted = false;
      if (appRef.current) {
        appRef.current.destroy(true, { children: true });
        appRef.current = null;
        isInitializedRef.current = false;
      }
    };
  }, []);

  // Update camera transforms whenever camera state changes
  useEffect(() => {
    if (worldContainerRef.current) {
      worldContainerRef.current.position.set(camera.panX, camera.panY);
      worldContainerRef.current.scale.set(camera.zoom);
    }
    if (backgroundLayerRef.current) {
      // Subtle deep-space parallax
      backgroundLayerRef.current.position.set(camera.panX * 0.1, camera.panY * 0.1);
    }
  }, [camera.panX, camera.panY, camera.zoom]);

  // Static starfield background
  function drawStarfield(g: Graphics) {
    g.clear();
    // Deterministic subtle stars
    let seed = 42;
    function rand() {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    }
    for (let i = 0; i < 70; i++) {
      const x = rand() * 800;
      const y = rand() * 800;
      const r = rand() * 1.5 + 0.5;
      const alpha = rand() * 0.5 + 0.2;
      g.circle(x, y, r);
      g.fill({ color: 0x58a6ff, alpha });
    }
  }

  // Update routes and planets whenever model or selections change
  useEffect(() => {
    if (!isInitializedRef.current || !model) return;

    // 1. Draw Routes
    const routeG = routesLayerRef.current;
    if (routeG) {
      routeG.clear();
      for (const r of model.routes) {
        const isConnectedToSelected =
          selectedPlanetId && (r.fromId === selectedPlanetId || r.toId === selectedPlanetId);

        if (isConnectedToSelected) {
          // Highlight route connected to active selection
          routeG.moveTo(r.x1, r.y1);
          routeG.lineTo(r.x2, r.y2);
          routeG.stroke({ color: 0x58a6ff, width: 2.5, alpha: 0.85 });
        } else {
          routeG.moveTo(r.x1, r.y1);
          routeG.lineTo(r.x2, r.y2);
          routeG.stroke({ color: 0x30363d, width: 2, alpha: 0.9 });
        }
      }
    }

    // 2. Draw Planets
    const planetsContainer = planetsContainerRef.current;
    if (planetsContainer) {
      planetsContainer.removeChildren();

      for (const p of model.planets) {
        const isSelected = p.id === selectedPlanetId;
        const isReachable = reachablePlanetIds.has(p.id);

        const planetG = new Graphics();

        // Planet outer glow / highlight ring
        if (isSelected) {
          planetG.circle(p.x, p.y, p.radius + 6);
          planetG.stroke({ color: 0xf1e05a, width: 3, alpha: 0.9 });
        } else if (isReachable) {
          planetG.circle(p.x, p.y, p.radius + 5);
          planetG.stroke({ color: 0x58a6ff, width: 2.5, alpha: 0.8 });
        }

        // Planet body
        const hexColor = parseInt(p.color.replace("#", ""), 16);
        planetG.circle(p.x, p.y, p.radius);
        planetG.fill({ color: hexColor });

        const strokeColor = isSelected
          ? 0xf1e05a
          : isReachable
          ? 0x58a6ff
          : p.isOwned
          ? 0xffffff
          : 0x30363d;
        const strokeWidth = isSelected || isReachable ? 3 : p.isOwned ? 2 : 1;

        planetG.stroke({ color: strokeColor, width: strokeWidth });

        planetsContainer.addChild(planetG);

        // Force Count Text
        const forceText = new Text({
          text: p.forcesDisplay,
          style: new TextStyle({
            fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif",
            fontSize: 13,
            fontWeight: "bold",
            fill: "#ffffff",
            align: "center",
          }),
        });
        forceText.anchor.set(0.5, 0.5);
        forceText.position.set(p.x, p.y);
        planetsContainer.addChild(forceText);

        // Planet Name Text
        const nameText = new Text({
          text: p.name,
          style: new TextStyle({
            fontFamily: "-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif",
            fontSize: 11,
            fill: "#8b949e",
            align: "center",
          }),
        });
        nameText.anchor.set(0.5, 0);
        nameText.position.set(p.x, p.y + p.radius + 4);
        planetsContainer.addChild(nameText);
      }
    }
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

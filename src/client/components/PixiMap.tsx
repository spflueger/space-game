import { useEffect, useRef } from "preact/hooks";
import { Application, Container, Graphics, Text, TextStyle } from "pixi.js";
import type { RenderMapModel, RenderPlanet } from "../render.js";

interface PixiMapProps {
  model: RenderMapModel | null;
  selectedPlanetId: string | null;
  reachablePlanetIds: Set<string>;
  dragLine: { x1: number; y1: number; x2: number; y2: number } | null;
  onPlanetPointerDown: (e: PointerEvent, planetId: string) => void;
  onPlanetClick: (e: MouseEvent, planetId: string) => void;
  onBackgroundClick: () => void;
  onMapPointerMove: (e: PointerEvent) => void;
  onMapPointerUp: (e: PointerEvent) => void;
}

export function PixiMap({
  model,
  selectedPlanetId,
  reachablePlanetIds,
  dragLine,
  onPlanetPointerDown,
  onPlanetClick,
  onBackgroundClick,
  onMapPointerMove,
  onMapPointerUp,
}: PixiMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<Application | null>(null);
  const isInitializedRef = useRef(false);

  // Scene layers
  const backgroundLayerRef = useRef<Graphics | null>(null);
  const routesLayerRef = useRef<Graphics | null>(null);
  const dragLineLayerRef = useRef<Graphics | null>(null);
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

      // Layers
      const bg = new Graphics();
      const routes = new Graphics();
      const drag = new Graphics();
      const planets = new Container();

      app.stage.addChild(bg);
      app.stage.addChild(routes);
      app.stage.addChild(planets);
      app.stage.addChild(drag);

      backgroundLayerRef.current = bg;
      routesLayerRef.current = routes;
      dragLineLayerRef.current = drag;
      planetsContainerRef.current = planets;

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

  // Update routes, drag line, and planets whenever model or selections change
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

    // 2. Draw Drag Line
    const dragG = dragLineLayerRef.current;
    if (dragG) {
      dragG.clear();
      if (dragLine) {
        dragG.moveTo(dragLine.x1, dragLine.y1);
        dragG.lineTo(dragLine.x2, dragLine.y2);
        dragG.stroke({ color: 0x58a6ff, width: 2.5, alpha: 0.9 });
      }
    }

    // 3. Draw Planets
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
  }, [model, selectedPlanetId, reachablePlanetIds, dragLine]);

  return (
    <div
      ref={containerRef}
      id="pixi-viewport-wrapper"
      style={{
        width: "100%",
        height: "100%",
        position: "relative",
        aspectRatio: "1 / 1",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
      }}
      onPointerMove={onMapPointerMove}
      onPointerUp={onMapPointerUp}
      onClick={(e) => {
        // If clicking empty area of wrapper, clear selection
        const target = e.target as HTMLElement;
        if (target === containerRef.current || target.id === "game-pixi-canvas" || target.id === "game-map-overlay") {
          onBackgroundClick();
        }
      }}
    />
  );
}

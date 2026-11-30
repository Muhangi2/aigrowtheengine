"use client";

import { useEffect, useRef } from "react";

const DEFAULT_TEXT =
  "Most SEO content is written for nobody. Rankwell starts from what people actually search for, writes pages in your voice, checks every claim and heading, and waits for your approval before anything goes live. Fewer pages that nobody reads. More pages that bring customers through the door.";

const KEYFRAMES = [
  { p: 0.0, rotX: 40, transY: 360, transZ: -30, opacity: 0.0 },
  { p: 0.08, rotX: 34, transY: 200, transZ: -10, opacity: 1.0 },
  { p: 0.5, rotX: 0, transY: 0, transZ: 25, opacity: 1.0 },
  { p: 0.9, rotX: -22, transY: -170, transZ: 45, opacity: 1.0 },
  { p: 1.0, rotX: -32, transY: -280, transZ: 60, opacity: 0.0 },
];

const LERP = 0.06;

function getScrollParent(node: HTMLElement | null): HTMLElement | Window {
  let parent = node?.parentElement ?? null;
  while (parent) {
    const { overflow, overflowY } = getComputedStyle(parent);
    if (/(auto|scroll|overlay)/.test(overflowY) || /(auto|scroll|overlay)/.test(overflow)) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return window;
}

function interpolateKeyframes(p: number) {
  const clampedP = Math.max(0, Math.min(1, p));

  for (let i = 0; i < KEYFRAMES.length - 1; i++) {
    const k1 = KEYFRAMES[i]!;
    const k2 = KEYFRAMES[i + 1]!;

    if (clampedP >= k1.p && clampedP <= k2.p) {
      const t = (clampedP - k1.p) / (k2.p - k1.p);
      return {
        rotX: k1.rotX + (k2.rotX - k1.rotX) * t,
        transY: k1.transY + (k2.transY - k1.transY) * t,
        transZ: k1.transZ + (k2.transZ - k1.transZ) * t,
        opacity: k1.opacity + (k2.opacity - k1.opacity) * t,
      };
    }
  }

  const last = KEYFRAMES[KEYFRAMES.length - 1]!;
  return {
    rotX: last.rotX,
    transY: last.transY,
    transZ: last.transZ,
    opacity: last.opacity,
  };
}

export function PerspectiveText({ text = DEFAULT_TEXT }: { text?: string }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const textRef = useRef<HTMLDivElement | null>(null);

  const stateRef = useRef({
    currentProgress: 0,
    targetProgress: 0,
    rafId: 0,
  });

  const backgroundColor = "var(--background)";
  const textColor = "var(--foreground)";

  const applyTransform = (p: number) => {
    if (!textRef.current) return;

    const values = interpolateKeyframes(p);

    textRef.current.style.transform = `rotateX(${values.rotX.toFixed(4)}deg) translate3d(0px, ${values.transY.toFixed(4)}px, ${values.transZ.toFixed(4)}px)`;
    textRef.current.style.opacity = values.opacity.toFixed(4);
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // Docs shell scrolls <main>, not window — window scroll never fires there.
    const scrollRoot = getScrollParent(container);

    // Respect reduced motion: show the text flat and still.
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      if (textRef.current) {
        textRef.current.style.transform = "none";
        textRef.current.style.opacity = "1";
      }
      return;
    }

    const calculateTargetProgress = () => {
      const rect = container.getBoundingClientRect();
      const viewHeight =
        scrollRoot instanceof Window
          ? window.innerHeight
          : scrollRoot.clientHeight;
      const totalScrollDistance = rect.height - viewHeight;

      if (totalScrollDistance <= 0) return 0;

      const currentScroll = -rect.top;
      return Math.max(0, Math.min(1, currentScroll / totalScrollDistance));
    };

    const handleScroll = () => {
      stateRef.current.targetProgress = calculateTargetProgress();
    };

    const renderLoop = () => {
      const state = stateRef.current;
      const diff = state.targetProgress - state.currentProgress;

      if (Math.abs(diff) > 0.00002) {
        state.currentProgress += diff * LERP;
        applyTransform(state.currentProgress);
      }

      state.rafId = requestAnimationFrame(renderLoop);
    };

    scrollRoot.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll, { passive: true });

    stateRef.current.targetProgress = calculateTargetProgress();
    stateRef.current.currentProgress = stateRef.current.targetProgress;
    applyTransform(stateRef.current.currentProgress);

    const state = stateRef.current;
    state.rafId = requestAnimationFrame(renderLoop);

    return () => {
      scrollRoot.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
      cancelAnimationFrame(state.rafId);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label="Why Rankwell"
      className="relative w-full bg-background text-foreground"
      style={{ height: "240vh" }}
    >
      <div
        className="sticky top-0 left-0 flex h-screen w-full items-center justify-center overflow-hidden perspective-[200px]"
        style={{ perspectiveOrigin: "50% 50%" }}
      >
        <div
          ref={textRef}
          className="relative w-full max-w-4xl px-6 text-center text-3xl leading-[1.12] font-medium tracking-[-0.03em] sm:text-4xl lg:text-5xl"
          style={{
            transformStyle: "preserve-3d",
            backfaceVisibility: "hidden",
            color: textColor,
            willChange: "transform, opacity",
            WebkitFontSmoothing: "antialiased",
            MozOsxFontSmoothing: "grayscale",
            transform: "rotateX(42deg) translate3d(0px, 520px, -30px)",
            opacity: 0,
          }}
        >
          {text}

          <div
            className="pointer-events-none absolute bottom-0 left-0 h-[40%] w-full select-none"
            style={{
              background: `linear-gradient(to bottom, transparent, ${backgroundColor})`,
            }}
          />
        </div>
      </div>
    </div>
  );
}

export default PerspectiveText;

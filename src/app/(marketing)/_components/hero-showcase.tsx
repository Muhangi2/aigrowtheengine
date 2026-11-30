"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import { CircleCheckIcon, FileTextIcon, SendIcon } from "@/components/icons";

/**
 * The hero product shot. It starts tilted back in 3D and settles flat as the
 * visitor scrolls, with a spring so it never feels mechanical.
 */
export function HeroShowcase({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "start 30%"] });
  const progress = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.6 });
  const rotateX = useTransform(progress, [0, 1], [22, 0]);
  const scale = useTransform(progress, [0, 1], [0.9, 1]);
  const y = useTransform(progress, [0, 1], [40, 0]);

  return (
    <div ref={ref} className="[perspective:1600px]">
      <motion.div
        style={reduce ? undefined : { rotateX, scale, y, transformOrigin: "50% 0%" }}
        className="will-change-transform"
      >
        {children}
      </motion.div>
    </div>
  );
}

const EVENTS = [
  { icon: FileTextIcon, text: "Generated “Plumber in Leeds”" },
  { icon: CircleCheckIcon, text: "11/11 checks passed · “CRM for law firms”" },
  { icon: SendIcon, text: "Published “Hair salon in Nairobi” to WordPress" },
  { icon: FileTextIcon, text: "Generated “Dentist in Lisbon”" },
  { icon: SendIcon, text: "Published “Brunch café in Melbourne”" },
];

/** A small, looping ticker of illustrative product activity. */
export function LiveTicker() {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);

  useEffect(() => {
    if (reduce) return;
    const t = setInterval(() => setI((n) => (n + 1) % EVENTS.length), 2600);
    return () => clearInterval(t);
  }, [reduce]);

  const event = EVENTS[i]!;
  const Icon = event.icon;

  return (
    <div
      aria-hidden
      className="inline-flex h-9 max-w-full items-center gap-2.5 overflow-hidden rounded-full bg-card/80 pr-4 pl-1.5 text-[13px] text-foreground shadow-xs ring-1 ring-border backdrop-blur-md"
    >
      <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-2.5 py-1 text-[11px] font-medium whitespace-nowrap text-primary-foreground">
        <span className="relative flex size-1.5">
          <span className="absolute inline-flex size-full animate-ping rounded-full bg-white opacity-75 motion-reduce:hidden" />
          <span className="relative inline-flex size-1.5 rounded-full bg-white" />
        </span>
        In action
      </span>
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={i}
          initial={{ y: 14, opacity: 0, filter: "blur(4px)" }}
          animate={{ y: 0, opacity: 1, filter: "blur(0px)" }}
          exit={{ y: -14, opacity: 0, filter: "blur(4px)" }}
          transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
          className="flex min-w-0 items-center gap-1.5"
        >
          <Icon className="size-3.5 shrink-0" weight="fill" />
          <span className="truncate">{event.text}</span>
        </motion.span>
      </AnimatePresence>
    </div>
  );
}

import { cn } from "@/lib/utils";

type GrainGradientProps = {
  className?: string;
  /** Show the ribbed-glass stripes across the lower-left of the surface. */
  ribbed?: boolean;
  /** Mirror the gradient horizontally, for variety between sections. */
  flip?: boolean;
  children?: React.ReactNode;
};

/**
 * Rankwell's signature surface: a grainy ember → orange → amber gradient
 * with optional ribbed-glass stripes. Pure CSS, no images or client JS.
 * Text placed on it should be dark (it is a light, saturated surface).
 */
export function GrainGradient({ className, ribbed = true, flip = false, children }: GrainGradientProps) {
  return (
    <div className={cn("relative isolate overflow-hidden", className)}>
      <div
        aria-hidden
        className={cn("absolute inset-0 -z-10", flip && "-scale-x-100")}
        style={{
          backgroundColor: "var(--grain-1)",
          backgroundImage: [
            // warm cream pool at the bottom centre
            "radial-gradient(60% 70% at 58% 115%, rgb(255 238 220 / 0.8), transparent 70%)",
            // peach bloom, right
            "radial-gradient(45% 80% at 96% 40%, var(--grain-3), transparent 70%)",
            // hot orange core, upper middle
            "radial-gradient(40% 80% at 60% 0%, #ff8a2a, transparent 70%)",
            // ember shadow, upper left
            "radial-gradient(55% 90% at 0% 0%, rgb(30 6 2 / 0.92), transparent 70%)",
            // base sweep
            "linear-gradient(100deg, #3a0c03 0%, #9a2408 24%, var(--grain-2) 50%, #ff9a3c 70%, #ffb877 86%, var(--grain-3) 100%)",
          ].join(", "),
        }}
      />

      {ribbed && (
        <div
          aria-hidden
          className={cn("absolute inset-0 -z-10", flip && "-scale-x-100")}
          style={{
            clipPath: "polygon(0 6%, 100% 88%, 100% 100%, 0 100%)",
            backgroundImage: [
              "repeating-linear-gradient(90deg, rgb(255 255 255 / 0.16) 0 1.5px, rgb(255 255 255 / 0) 1.5px 9px, rgb(0 0 0 / 0.14) 9px 13px, rgb(0 0 0 / 0) 13px 15px)",
              "linear-gradient(to bottom, rgb(0 0 0 / 0.08), rgb(255 255 255 / 0.12))",
            ].join(", "),
          }}
        />
      )}

      {/* film grain */}
      <div aria-hidden className="bg-noise absolute inset-0 -z-10 opacity-70 mix-blend-overlay" />
      <div aria-hidden className="bg-noise absolute inset-0 -z-10 opacity-[0.22] mix-blend-multiply" />

      {children}
    </div>
  );
}

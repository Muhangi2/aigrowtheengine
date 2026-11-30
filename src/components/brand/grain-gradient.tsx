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
 * Rankwell's signature surface: a grainy magenta → amber → green gradient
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
            // soft light pool at the bottom centre
            "radial-gradient(60% 70% at 55% 115%, rgb(255 236 250 / 0.75), transparent 70%)",
            // green bloom, right
            "radial-gradient(45% 80% at 95% 45%, var(--grain-3), transparent 70%)",
            // amber band, upper middle
            "radial-gradient(35% 75% at 62% 0%, var(--grain-2), transparent 70%)",
            // deep plum shadow, upper left
            "radial-gradient(55% 90% at 0% 0%, rgb(70 6 58 / 0.9), transparent 70%)",
            // base sweep
            "linear-gradient(100deg, #7d0f6a 0%, #b01b93 28%, #8e4a3e 50%, #d9b13f 64%, #7fd84e 82%, #2fd46f 100%)",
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
      <div aria-hidden className="bg-noise absolute inset-0 -z-10 opacity-45 mix-blend-overlay" />
      <div aria-hidden className="bg-noise absolute inset-0 -z-10 opacity-[0.12] mix-blend-multiply" />

      {children}
    </div>
  );
}

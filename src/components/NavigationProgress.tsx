"use client";

import { usePathname } from "next/navigation";
import { cn } from "@/lib/cn";

export function NavigationProgress() {
  const pathname = usePathname();

  return (
    <div
      key={pathname}
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 overflow-hidden"
      aria-hidden
    >
      <div
        className={cn(
          "h-full w-1/3 bg-zinc-950 animate-[nav-progress_0.45s_ease-out_forwards]",
        )}
      />
    </div>
  );
}

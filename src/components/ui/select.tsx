import * as React from "react";
import { cn } from "@/lib/cn";
import { fieldClassName } from "./input";

export function Select({
  className,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(fieldClassName, "w-full min-w-[15rem] max-w-full pr-8", className)}
      {...props}
    />
  );
}


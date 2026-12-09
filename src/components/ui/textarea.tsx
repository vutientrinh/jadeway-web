import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";
import { fieldBase } from "./field-styles";

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      className={cn(fieldBase, "min-h-24 py-2 leading-normal", className)}
      {...props}
    />
  );
}

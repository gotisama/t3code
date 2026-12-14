import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { cn } from "../lib/utils";

export type WorkspacePageWidth = "readable" | "wide" | "expanded";

const WIDTH_CLASS: Record<WorkspacePageWidth, string> = {
  readable: "max-w-4xl",
  wide: "max-w-5xl",
  expanded: "max-w-6xl",
};

export function WorkspacePageContainer({
  width = "readable",
  className,
  ...props
}: ComponentPropsWithoutRef<"div"> & { readonly width?: WorkspacePageWidth }) {
  return (
    <div
      className={cn(
        "mx-auto flex w-full flex-col gap-6 px-5 pt-6 pb-12 sm:px-6",
        WIDTH_CLASS[width],
        className,
      )}
      {...props}
    />
  );
}

/** Shared compact list surface, matching the mobile ListSection. */
export function WorkspaceListGroup({ children }: { readonly children: ReactNode }) {
  return (
    <div className="phone:divide-y phone:divide-border/60 phone:overflow-hidden phone:rounded-mobile-group phone:bg-card">
      {children}
    </div>
  );
}

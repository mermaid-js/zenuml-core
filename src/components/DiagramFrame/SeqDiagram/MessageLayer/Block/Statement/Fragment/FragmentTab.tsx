import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/utils/cn";

// Small caps ink sits below the centre of its line box.
export const FragmentTabLabel = ({ children }: { children: string }) => (
  <label className="mb-0 -translate-y-[1.5px] [font-variant-caps:all-small-caps]">
    {children}
  </label>
);

export const FragmentTab = (props: {
  label: string;
  leading: ReactNode;
  className?: string;
  style?: CSSProperties;
}) => (
  <div className="frame-tab w-max">
    <div
      className={cn(
        "name flex items-center gap-0.5 whitespace-nowrap font-normal pl-1 pt-1 pb-[5px]",
        props.className,
      )}
      style={props.style}
    >
      {props.leading}
      <FragmentTabLabel>{props.label}</FragmentTabLabel>
    </div>
  </div>
);

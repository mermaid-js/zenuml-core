import type { ReactNode } from "react";
import Icon from "@/components/Icon/Icons";
import { cn } from "@/utils";
import { useCapClick } from "@/store/interaction/useCan";

export const CollapseButton = (props: {
  label: string;
  leading?: ReactNode;
  collapsed?: boolean;
  onClick?: () => void;
  style?: React.CSSProperties;
  className?: string;
}) => {
  // While another interaction owns the diagram, the icon still shows the
  // collapsed state but does nothing (ADR 0002).
  const {
    allowed: canCollapse,
    pressProps,
    onClick,
  } = useCapClick("collapse", props.onClick);
  const title = (
    <label className="mb-0 -translate-y-[1.5px] [font-variant-caps:all-small-caps]">
      {props.label}
    </label>
  );
  return (
    <div
      className={cn("collapsible-header flex", props.className)}
      style={props.style}
      {...pressProps}
    >
      {/* Small caps only fill the lower part of the 16px line box, so their ink
          sits ~1.5px below the icon and number centres; nudge them back up. */}
      {props.leading ? (
        <div className="frame-tab w-max">
          <div className="name flex items-center gap-0.5 whitespace-nowrap font-normal pl-1 pt-1 pb-[5px]">
            {props.leading}
            {title}
          </div>
        </div>
      ) : (
        title
      )}
      {props.collapsed ? (
        <Icon
          name="collapse-unexpanded"
          className={cn(
            "absolute right-1 top-1 w-4 h-4 text-skin-fragment",
            canCollapse && "cursor-pointer",
          )}
          onClick={onClick}
        />
      ) : (
        <Icon
          name="collapse-expanded"
          className={cn(
            "absolute right-1 top-1 w-4 h-4 text-skin-fragment collapse-button cursor-pointer hidden",
            canCollapse && "group-[.fragment]:group-hover:inline-block",
            props.collapsed && "inline-block",
          )}
          onClick={onClick}
        />
      )}
    </div>
  );
};

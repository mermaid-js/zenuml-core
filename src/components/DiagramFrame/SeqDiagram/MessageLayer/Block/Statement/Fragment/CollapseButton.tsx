import type { ReactNode } from "react";
import Icon from "@/components/Icon/Icons";
import { cn } from "@/utils/cn";
import { FragmentTab, FragmentTabLabel } from "./FragmentTab";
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
  return (
    <div
      className={cn("collapsible-header flex", props.className)}
      style={props.style}
      {...pressProps}
    >
      {props.leading ? (
        <FragmentTab label={props.label} leading={props.leading} />
      ) : (
        <FragmentTabLabel>{props.label}</FragmentTabLabel>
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

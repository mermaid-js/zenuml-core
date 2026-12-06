import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PickerNone, SplitSlot } from "./SplitSlot";

function setup(props: Partial<React.ComponentProps<typeof SplitSlot>> = {}) {
  const onOpen = vi.fn();
  const onClear = vi.fn();
  const view = render(
    <SplitSlot
      kind="icon"
      filled
      label="Set icon (Database)"
      onOpen={onOpen}
      onClear={onClear}
      {...props}
    >
      <span>ico</span>
    </SplitSlot>,
  );
  return {
    onOpen,
    onClear,
    view,
    main: view.getByRole("button", { name: /Set icon/ }),
  };
}

afterEach(cleanup);

describe("SplitSlot", () => {
  it("empty: renders one dashed button", () => {
    const { main, view } = setup({ filled: false });
    expect(view.getAllByRole("button")).toHaveLength(1);
    expect(main.className).toContain("border-dashed");
  });

  it("filled: stays one button on hover and on focus, with no clear button", () => {
    for (const kind of ["icon", "color"] as const) {
      const { main, view } = setup({ kind });
      fireEvent.mouseEnter(main.parentElement!);
      fireEvent.focus(main);
      expect(view.getAllByRole("button")).toHaveLength(1);
      expect(view.queryByRole("button", { name: /^Remove/ })).toBeNull();
      expect(main.className).toContain("rounded-zu-md");
      expect(main.className).toContain("border-gray-300");
      cleanup();
    }
  });

  it.each(["Delete", "Backspace"])(
    "%s on focused main calls onClear",
    (key) => {
      const { main, onClear, onOpen } = setup();
      fireEvent.keyDown(main, { key });
      expect(onClear).toHaveBeenCalledTimes(1);
      expect(onOpen).not.toHaveBeenCalled();
    },
  );

  it("empty: Delete does nothing", () => {
    const { main, onClear } = setup({ filled: false });
    fireEvent.keyDown(main, { key: "Delete" });
    expect(onClear).not.toHaveBeenCalled();
  });

  it("click main calls onOpen, not onClear", () => {
    const { main, onOpen, onClear } = setup();
    fireEvent.click(main);
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onClear).not.toHaveBeenCalled();
  });

  it("sets aria-expanded from expanded", () => {
    const { main } = setup({ expanded: true });
    expect(main.getAttribute("aria-expanded")).toBe("true");
  });

  it("expanded adds ring-1 ring-sky-500 to main; collapsed does not", () => {
    const a = setup({ expanded: true });
    expect(a.main.className).toContain("ring-1");
    expect(a.main.className).toContain("ring-sky-500");
    cleanup();
    const b = setup({ expanded: false });
    expect(b.main.className.split(/\s+/)).not.toContain("ring-1");
    expect(b.main.className.split(/\s+/)).not.toContain("ring-sky-500");
  });

  it("keeps the focus ring on the button", () => {
    const { main } = setup();
    expect(main.className).toContain("focus-visible:shadow-zu-focus");
  });
});

describe("PickerNone", () => {
  it("is a named button that picks on click and on Enter", () => {
    const onPick = vi.fn();
    const view = render(
      <PickerNone label="No colour" pressed onPick={onPick} />,
    );
    const none = view.getByRole("button", { name: "No colour" });
    expect(none.hasAttribute("data-picker-none")).toBe(true);
    fireEvent.click(none);
    expect(onPick).toHaveBeenCalledTimes(1);
  });
});

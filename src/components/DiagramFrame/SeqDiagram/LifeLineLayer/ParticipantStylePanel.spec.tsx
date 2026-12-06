import {
  activeTextEditorsAtom,
  codeAtom,
  createMessageDragAtom,
  diagramElementAtom,
  enableParticipantStyleEditingAtom,
  modeAtom,
  RenderMode,
  selectedAtom,
} from "@/store/Store";
import { act, cleanup, fireEvent, render } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ParticipantStylePanel } from "./ParticipantStylePanel";
import { enterMenuAtom } from "@/store/interaction/interactionAtom";
import { exitListenersOf } from "@/store/interaction/useCan";
import { InteractionController } from "@/store/interaction/InteractionController";

const setup = ({ hasAnchor = true } = {}) => {
  const diagram = document.createElement("div");
  diagram.innerHTML =
    '<div class="participant" data-participant-id="A">A</div>' +
    '<div class="participant" data-participant-id="C">C</div>' +
    '<button id="other">other</button>';
  document.body.appendChild(diagram);
  const store = createStore();
  store.set(codeAtom, "A->C: Ping");
  store.set(enableParticipantStyleEditingAtom, true);
  store.set(diagramElementAtom, hasAnchor ? diagram : null);
  store.set(selectedAtom, ["A"]);
  const view = render(
    <Provider store={store}>
      <InteractionController />
      <ParticipantStylePanel />
    </Provider>,
  );
  return {
    store,
    view,
    diagram,
    c: diagram.querySelector('[data-participant-id="C"]') as HTMLElement,
    other: diagram.querySelector("#other") as HTMLElement,
  };
};

// A click on an unrelated element must never be swallowed by leftovers of an
// abandoned participant click.
const clickIsNotPrevented = (other: HTMLElement) =>
  fireEvent.click(other, { cancelable: true });

describe("ParticipantStylePanel exits through the interaction state (P3)", () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  it("closes on a press outside the editor", () => {
    const { other, store, view } = setup();
    expect(view.queryByTestId("participant-style-panel")).not.toBeNull();
    act(() => {
      fireEvent.pointerDown(other);
    });
    expect(store.get(selectedAtom)).toEqual([]);
    expect(view.queryByTestId("participant-style-panel")).toBeNull();
  });

  it("stays open on a press inside the editor", () => {
    const { store, view } = setup();
    act(() => {
      fireEvent.pointerDown(view.getByLabelText("Name"));
    });
    expect(store.get(selectedAtom)).toEqual(["A"]);
  });

  it("closes on Escape", () => {
    const { store } = setup();
    act(() => {
      fireEvent.keyDown(document, { key: "Escape" });
    });
    expect(store.get(selectedAtom)).toEqual([]);
  });
});

// P4: the editor shows while `participantEditor` is the active surface. These
// pin the conditions the component used to combine itself.
describe("ParticipantStylePanel visibility", () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  const isShown = (view: ReturnType<typeof setup>["view"]) =>
    view.queryByTestId("participant-style-panel") !== null;

  it("hides while a create drag runs, and comes back after it", () => {
    const { store, view } = setup();
    act(() => {
      store.set(createMessageDragAtom, {
        source: "A",
        sourceX: 0,
        sourceY: 0,
        pointerX: 0,
        pointerY: 0,
        hoverTarget: null,
        insertIndex: 0,
        blockContext: null,
      });
    });
    expect(isShown(view)).toBe(false);
    act(() => {
      store.set(createMessageDragAtom, null);
    });
    expect(isShown(view)).toBe(true);
  });

  it("hides under a text edit, and comes back after it", () => {
    const { store, view } = setup();
    act(() => {
      store.set(activeTextEditorsAtom, new Set([Symbol("label")]));
    });
    expect(isShown(view)).toBe(false);
    act(() => {
      store.set(activeTextEditorsAtom, new Set());
    });
    expect(isShown(view)).toBe(true);
  });

  it("does not show with the editor flag off", () => {
    const { store, view } = setup();
    act(() => {
      store.set(enableParticipantStyleEditingAtom, false);
    });
    expect(isShown(view)).toBe(false);
  });

  it("does not show while several participants are selected", () => {
    const { store, view } = setup();
    act(() => {
      store.set(selectedAtom, ["A", "C"]);
    });
    expect(isShown(view)).toBe(false);
  });

  it("does not show in a static render", () => {
    const { store, view } = setup();
    act(() => {
      store.set(modeAtom, RenderMode.Static);
    });
    expect(isShown(view)).toBe(false);
  });
});

describe("ParticipantStylePanel pending reselect cleanup", () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  it("leaves later clicks alone after Escape", () => {
    const { c, other, store } = setup();
    fireEvent.pointerDown(c);
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.pointerUp(c);
    expect(clickIsNotPrevented(other)).toBe(true);
    expect(store.get(selectedAtom)).toEqual([]);
  });

  it("leaves later clicks alone after pointercancel", () => {
    const { c, other, store } = setup();
    fireEvent.pointerDown(c);
    fireEvent.pointerCancel(c);
    fireEvent.pointerUp(c);
    expect(clickIsNotPrevented(other)).toBe(true);
    expect(store.get(selectedAtom)).toEqual([]);
  });

  it("leaves later clicks alone after unmount and never reselects", () => {
    const { c, other, store, view } = setup();
    fireEvent.pointerDown(c);
    c.replaceWith(c.cloneNode(true));
    view.unmount();
    act(() => {
      fireEvent.pointerUp(document);
    });
    expect(clickIsNotPrevented(other)).toBe(true);
    expect(store.get(selectedAtom)).toEqual([]);
  });
});

// Ported from the former useFollowPress, usePickerPlacement and
// useParticipantDrafts unit specs: the same rules, pinned through the panel.
describe("ParticipantStylePanel press-following", () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });

  // In the diagram a participant box declares `select`, so a press on it
  // does not exit the editor; the click switches it.
  const pressOnC = () => {
    const ctx = setup();
    ctx.c.setAttribute("data-cap", "select");
    ctx.c.innerHTML = "<span>C</span>";
    return ctx;
  };
  const replace = (el: HTMLElement) => {
    const next = el.cloneNode(true) as HTMLElement;
    el.replaceWith(next);
    return next;
  };

  it("selects the participant on pointerup when its node was replaced", () => {
    const { c, store } = pressOnC();
    fireEvent.pointerDown(c.firstElementChild!);
    replace(c);
    act(() => {
      fireEvent.pointerUp(document);
    });
    expect(store.get(selectedAtom)).toEqual(["C"]);
  });

  it("leaves a surviving node to its own click", () => {
    const { c, store } = pressOnC();
    fireEvent.pointerDown(c);
    act(() => {
      fireEvent.pointerUp(document);
    });
    expect(store.get(selectedAtom)).toEqual(["A"]);
  });

  it("does nothing when the participant is gone", () => {
    const { c, store } = pressOnC();
    fireEvent.pointerDown(c);
    c.remove();
    act(() => {
      fireEvent.pointerUp(document);
    });
    expect(store.get(selectedAtom)).toEqual(["A"]);
  });

  it("follows a replaced node exactly once", () => {
    const { c, store } = pressOnC();
    fireEvent.pointerDown(c);
    replace(c);
    fireEvent.pointerUp(document);
    expect(store.get(selectedAtom)).toEqual(["C"]);
    act(() => store.set(selectedAtom, ["A"]));
    fireEvent.pointerUp(document);
    expect(store.get(selectedAtom)).toEqual(["A"]);
  });

  it("does not select again if the participant is already selected", () => {
    const { c, store } = pressOnC();
    fireEvent.pointerDown(c);
    replace(c);
    const selected = ["C"];
    act(() => store.set(selectedAtom, selected));
    fireEvent.pointerUp(document);
    expect(store.get(selectedAtom)).toBe(selected);
  });

  it("does not follow a press on the participant being edited", () => {
    const { diagram, store } = pressOnC();
    const a = diagram.querySelector<HTMLElement>('[data-participant-id="A"]')!;
    a.setAttribute("data-cap", "select");
    fireEvent.pointerDown(a);
    replace(a);
    const selected = ["A"];
    act(() => store.set(selectedAtom, selected));
    fireEvent.pointerUp(document);
    expect(store.get(selectedAtom)).toBe(selected);
  });

  it("does not follow a participant press with the panel closed", () => {
    const { c, store } = pressOnC();
    act(() => store.set(selectedAtom, []));
    fireEvent.pointerDown(c);
    replace(c);
    fireEvent.pointerUp(document);
    expect(store.get(selectedAtom)).toEqual([]);
  });

  it("forwards the new selection after applying a name", () => {
    const { store, view } = setup();
    const name = view.getByLabelText("Name");
    fireEvent.change(name, { target: { value: "Alice" } });
    fireEvent.keyDown(name, { key: "Enter" });
    expect(store.get(selectedAtom)).toEqual(["Alice"]);
    expect(store.get(codeAtom)).toBe("Alice->C: Ping");
  });

  it("cancels a followed press on a later explicit selection", () => {
    const { c, store, view } = pressOnC();
    fireEvent.pointerDown(c);
    replace(c);
    const name = view.getByLabelText("Name");
    fireEvent.change(name, { target: { value: "Alice" } });
    fireEvent.keyDown(name, { key: "Enter" });
    fireEvent.pointerUp(document);
    expect(store.get(selectedAtom)).toEqual(["Alice"]);
  });

  it("does not follow an outside press that exits elsewhere", () => {
    const { c, other, store } = setup();
    fireEvent.pointerDown(other);
    replace(c);
    fireEvent.pointerUp(document);
    expect(store.get(selectedAtom)).toEqual([]);
    expect(clickIsNotPrevented(other)).toBe(true);
  });

  it("does not follow the exit of another interaction state", () => {
    const { c, store } = setup();
    act(() => {
      store.set(selectedAtom, []);
      store.set(enterMenuAtom, { kind: "gapMenu", id: "g" });
    });
    fireEvent.pointerDown(c);
    replace(c);
    fireEvent.pointerUp(document);
    expect(store.get(selectedAtom)).toEqual([]);
  });

  it("ignores an Escape exit with no participant press", () => {
    const { c, store } = setup();
    fireEvent.keyDown(document, { key: "Escape" });
    replace(c);
    fireEvent.pointerUp(document);
    expect(store.get(selectedAtom)).toEqual([]);
  });

  it("unregisters the panel's exit listener on unmount", () => {
    const { store, view } = setup();
    expect(exitListenersOf(store).size).toBe(1);
    view.unmount();
    expect(exitListenersOf(store).size).toBe(0);
  });

  it("follows a press that exits the editor on a participant", () => {
    const { c, store } = setup();
    // No `data-cap`: the press exits the editor, then is followed.
    fireEvent.pointerDown(c);
    expect(store.get(selectedAtom)).toEqual([]);
    replace(c);
    act(() => {
      fireEvent.pointerUp(document);
    });
    expect(store.get(selectedAtom)).toEqual(["C"]);
  });
});

describe("ParticipantStylePanel picker placement", () => {
  const ANCHOR = { top: 100, left: 300, right: 400, bottom: 140 };
  let picker = { width: 0, height: 0 };
  let anchor = ANCHOR;
  const original = HTMLElement.prototype.getBoundingClientRect;
  const viewport = { width: window.innerWidth, height: window.innerHeight };
  const setViewport = (width: number, height: number) => {
    Object.defineProperty(window, "innerWidth", {
      configurable: true,
      value: width,
    });
    Object.defineProperty(window, "innerHeight", {
      configurable: true,
      value: height,
    });
  };
  beforeEach(() => {
    picker = { width: 0, height: 0 };
    anchor = ANCHOR;
    HTMLElement.prototype.getBoundingClientRect = function () {
      if (this.getAttribute("data-participant-id") === "A")
        return { ...anchor, width: 100, height: 40 } as DOMRect;
      if (this.classList.contains("z-10"))
        return {
          top: 0,
          left: 0,
          ...picker,
          right: picker.width,
          bottom: picker.height,
        } as DOMRect;
      return original.call(this);
    };
  });
  afterEach(() => {
    HTMLElement.prototype.getBoundingClientRect = original;
    setViewport(viewport.width, viewport.height);
    cleanup();
    document.body.innerHTML = "";
  });
  const open = (label: RegExp, ctx = setup()) => {
    act(() => {
      fireEvent.click(ctx.view.getByRole("button", { name: label }));
    });
    const root = ctx.view.getByRole("dialog", {
      name: /Participant (type|colour)/,
    });
    const wrapper = root.parentElement as HTMLElement;
    return {
      ...ctx,
      wrapper,
      at: () => ({
        top: parseFloat(wrapper.style.top),
        left: parseFloat(wrapper.style.left),
      }),
    };
  };

  it("opens the type picker below the box, right-aligned with it", () => {
    setViewport(1200, 800);
    expect(open(/^Set icon/).at()).toEqual({ top: 142, left: 180 });
  });

  it("opens the colour picker just left of the colour slot", () => {
    setViewport(1200, 800);
    expect(open(/^Set color/).at()).toEqual({ top: 142, left: 356 });
  });

  it("clamps an overflowing picker into the viewport", () => {
    setViewport(500, 800);
    picker = { width: 220, height: 100 };
    // 356 + 220 overflows 500 - 8: pulled back to 500 - 220 - 8.
    expect(open(/^Set color/).at()).toEqual({ top: 142, left: 272 });
  });

  it("keeps the picker off the left edge", () => {
    setViewport(1200, 800);
    picker = { width: 220, height: 100 };
    anchor = { top: 100, left: 0, right: 60, bottom: 140 };
    expect(open(/^Set icon/).at()).toEqual({ top: 142, left: 8 });
  });

  it("flips the picker above the participant when it overflows the bottom", () => {
    setViewport(1200, 300);
    picker = { width: 220, height: 200 };
    // 142 + 200 > 300 - 8: flip to 100 - 200 - 8.
    expect(open(/^Set icon/).at()).toEqual({ top: -108, left: 180 });
  });

  it("focuses the first control after the none item of a newly opened picker", () => {
    setViewport(1200, 800);
    const { wrapper } = open(/^Set color/);
    expect(document.activeElement).toBe(
      wrapper.querySelector("button:not([data-picker-none])"),
    );
    expect(document.activeElement?.getAttribute("aria-label")).not.toBe(
      "No colour",
    );
  });

  it("does not position a closed picker", () => {
    const { view } = setup();
    expect(
      view.queryByRole("dialog", { name: /Participant (type|colour)/ }),
    ).toBeNull();
    expect(view.getByTestId("participant-name-row")).toBeTruthy();
  });

  it("does not place a picker without a diagram anchor", () => {
    const { view } = setup({ hasAnchor: false });
    expect(view.queryByTestId("participant-style-panel")).toBeNull();
    expect(
      view.queryByRole("dialog", { name: /Participant (type|colour)/ }),
    ).toBeNull();
  });

  it("unmounts an open picker with the panel", () => {
    const { wrapper, view } = open(/^Set icon/);
    view.unmount();
    expect(wrapper.isConnected).toBe(false);
  });

  it("focuses the active choice instead of the first control", () => {
    const ctx = setup();
    act(() => ctx.store.set(codeAtom, "@Database A\nA->C: Ping"));
    const { wrapper } = open(/^Set icon/, ctx);
    const active = wrapper.querySelector('button[aria-pressed="true"]');
    expect(active).not.toBeNull();
    expect(active).not.toBe(wrapper.querySelector("button"));
    expect(document.activeElement).toBe(active);
  });

  it("does not steal focus on rerender while the same picker stays open", () => {
    const { store, wrapper } = open(/^Set icon/);
    const buttons = wrapper.querySelectorAll("button");
    buttons[1].focus();
    act(() => store.set(codeAtom, "A->C: Different message"));
    expect(document.activeElement).toBe(buttons[1]);
  });

  it("measures the name row on attachment and keeps the same row on rerender", () => {
    setViewport(1200, 800);
    anchor = { top: 100, left: 0, right: 100, bottom: 140 };
    const originalWidth = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetWidth",
    )!;
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get() {
        if (this.dataset.testid === "participant-name-row") return 130;
        return originalWidth.get!.call(this);
      },
    });
    try {
      const { store, view } = setup();
      const row = view.getByTestId("participant-name-row");
      expect(row.parentElement!.style.left).toBe("73px");
      act(() => store.set(codeAtom, "A->C: Different message"));
      expect(view.getByTestId("participant-name-row")).toBe(row);
      expect(row.parentElement!.style.left).toBe("73px");
    } finally {
      Object.defineProperty(
        HTMLElement.prototype,
        "offsetWidth",
        originalWidth,
      );
    }
  });

  it("drops the picker once it closes", () => {
    setViewport(1200, 800);
    const { view } = open(/^Set icon/);
    act(() => {
      fireEvent.keyDown(
        view.getByRole("dialog", { name: "Participant type" }),
        {
          key: "Escape",
        },
      );
    });
    expect(view.queryByRole("dialog", { name: "Participant type" })).toBeNull();
  });
});

describe("ParticipantStylePanel drafts", () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
  });
  const type = (input: HTMLElement, value: string, key?: string) =>
    act(() => {
      fireEvent.change(input, { target: { value } });
      if (key) fireEvent.keyDown(input, { key });
    });

  it("starts from the participant and its declaration", () => {
    const { view } = setup();
    expect((view.getByLabelText("Name") as HTMLInputElement).value).toBe("A");
    expect((view.getByLabelText("Display as") as HTMLInputElement).value).toBe(
      "",
    );
  });

  it("normalises an unchanged name without renaming", () => {
    const { store, view } = setup();
    const name = view.getByLabelText("Name") as HTMLInputElement;
    type(name, "  A  ", "Enter");
    expect(name.value).toBe("A");
    expect(store.get(codeAtom)).toBe("A->C: Ping");
  });

  it("keeps the draft and reports the error of a rejected rename", () => {
    const { store, view } = setup();
    const name = view.getByLabelText("Name") as HTMLInputElement;
    type(name, "C", "Enter");
    expect(name.value).toBe("C");
    expect(name.getAttribute("aria-invalid")).toBe("true");
    expect(view.getByRole("alert")).toBeTruthy();
    expect(store.get(codeAtom)).toBe("A->C: Ping");
  });

  it("takes the canonical name of a successful rename", () => {
    const { store, view } = setup();
    type(view.getByLabelText("Name"), " Abel ", "Enter");
    expect(store.get(codeAtom)).toBe("Abel->C: Ping");
    expect(store.get(selectedAtom)).toEqual(["Abel"]);
  });

  it("applies a trimmed label and skips an unchanged one", () => {
    const { store, view } = setup();
    type(view.getByLabelText("Display as"), "", "Enter");
    expect(store.get(codeAtom)).toBe("A->C: Ping");
    type(view.getByLabelText("Display as"), "  Alice ", "Enter");
    expect(store.get(codeAtom)).toContain("A as Alice");
  });

  it("discards the draft on Escape and does not commit it on blur", () => {
    const { store, view } = setup();
    const label = view.getByLabelText("Display as");
    type(label, "Never", "Escape");
    act(() => {
      fireEvent.blur(label);
    });
    expect(store.get(codeAtom)).toBe("A->C: Ping");
    expect(store.get(selectedAtom)).toEqual([]);
  });

  it("resyncs every draft and clears errors when the participant changes", () => {
    const { store, view } = setup();
    const name = view.getByLabelText("Name") as HTMLInputElement;
    type(name, "C", "Enter");
    act(() => store.set(selectedAtom, ["C"]));
    expect((view.getByLabelText("Name") as HTMLInputElement).value).toBe("C");
    expect(view.queryByRole("alert")).toBeNull();
  });

  it("resyncs label and stereotype after the same declaration changes", () => {
    const { store, view } = setup();
    act(() => store.set(codeAtom, "<<svc>> A as Alpha\nA->C: Ping"));
    const label = view.getByLabelText("Display as") as HTMLInputElement;
    const stereotype = view.getByLabelText("Stereotype") as HTMLInputElement;
    type(label, "stale label");
    type(stereotype, "stale stereotype");
    act(() => store.set(codeAtom, "<<api>> A as Actual\nA->C: Ping"));
    expect(label.value).toBe("Actual");
    expect(stereotype.value).toBe("api");
  });

  it("erases a blank label and stereotype rather than writing empty syntax", () => {
    const { store, view } = setup();
    act(() => store.set(codeAtom, "<<svc>> A as Alpha\nA->C: Ping"));
    type(view.getByLabelText("Display as"), "   ", "Enter");
    expect(store.get(codeAtom)).not.toContain("Alpha");
    type(view.getByLabelText("Stereotype"), "   ", "Enter");
    expect(store.get(codeAtom)).toBe("A\nA->C: Ping");
    expect(view.getByRole("button", { name: "Add stereotype" })).toBeTruthy();
  });

  it("reflects a successful style apply in the declaration and the field", () => {
    const { store, view } = setup();
    const label = view.getByLabelText("Display as") as HTMLInputElement;
    type(label, " NewName ", "Enter");
    expect(store.get(codeAtom)).toContain("A as NewName");
    expect(label.value).toBe("NewName");
    expect(view.queryByRole("alert")).toBeNull();
  });

  it("surfaces a rejected style apply without saving or losing focus", () => {
    const { store, view } = setup();
    const label = view.getByLabelText("Display as") as HTMLInputElement;
    label.focus();
    type(label, 'Bad"Label', "Enter");
    expect(view.getByRole("alert").textContent).toContain(
      "Not a valid display name",
    );
    expect(store.get(codeAtom)).toBe("A->C: Ping");
    expect(label.value).toBe('Bad"Label');
    expect(document.activeElement).toBe(label);
  });

  it("makes later blur and Enter no-ops after Escape", () => {
    const { store, view } = setup();
    act(() => store.set(codeAtom, "A as Alpha\nA->C: Ping"));
    const name = view.getByLabelText("Name");
    const label = view.getByLabelText("Display as");
    type(name, "Discarded");
    type(label, "Never", "Escape");
    fireEvent.blur(name);
    fireEvent.keyDown(label, { key: "Enter" });
    expect(store.get(codeAtom)).toBe("A as Alpha\nA->C: Ping");
    expect(store.get(selectedAtom)).toEqual([]);
  });

  it.each(["Name", "Stereotype"])(
    "restores the committed %s after Escape and reopening",
    (field) => {
      const { store, view } = setup();
      const code = "<<svc>> A as Alpha\nA->C: Ping";
      act(() => store.set(codeAtom, code));
      type(view.getByLabelText(field), "discarded", "Escape");
      act(() => store.set(selectedAtom, ["A"]));
      expect((view.getByLabelText("Name") as HTMLInputElement).value).toBe("A");
      expect(
        (view.getByLabelText("Stereotype") as HTMLInputElement).value,
      ).toBe("svc");
      expect(store.get(codeAtom)).toBe(code);
    },
  );

  it("can commit again after Escape when another participant is opened", () => {
    const { store, view } = setup();
    type(view.getByLabelText("Display as"), "Rejected", "Escape");
    act(() => store.set(selectedAtom, ["C"]));
    type(view.getByLabelText("Display as"), "Client", "Enter");
    expect(store.get(codeAtom)).toContain("C as Client");
    expect(store.get(codeAtom)).not.toContain("Rejected");
  });
});

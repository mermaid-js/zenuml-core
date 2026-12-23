import { codeAtom, modeAtom, RenderMode } from "@/store/Store";
import { fireEvent, render, waitFor } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import type { ComponentProps } from "react";
import { describe, expect, it } from "vitest";
import { ParticipantLabel } from "./ParticipantLabel";

function renderParticipantLabel(
  props: ComponentProps<typeof ParticipantLabel>,
  code = "",
  mode = RenderMode.Dynamic,
) {
  const store = createStore();
  store.set(modeAtom, mode);
  store.set(codeAtom, code);

  const view = render(
    <Provider store={store}>
      <ParticipantLabel {...props} />
    </Provider>,
  );

  return { store, ...view };
}

describe("ParticipantLabel", () => {
  it("renders assignee-backed participants as a single editable span", () => {
    const { container } = renderParticipantLabel({
      labelText: "B",
      assignee: "b",
      labelPositions: [[8, 9]],
      assigneePositions: [[0, 1]],
    });

    const editableSpans = container.querySelectorAll(".editable-span-base");
    expect(editableSpans).toHaveLength(1);
    expect(editableSpans[0]?.textContent).toBe("b:B");
    expect(editableSpans[0]).toHaveClass("participant-name");
    expect(editableSpans[0]).toHaveAttribute("title", "Click to rename");
  });

  it("keeps static participant labels read-only", () => {
    const { container } = renderParticipantLabel(
      {
        labelText: "A",
        labelPositions: [[0, 1]],
      },
      "A",
      RenderMode.Static,
    );

    const name = container.querySelector(".participant-name");
    expect(name).not.toBeNull();
    expect(name?.getAttribute("title")).toBeNull();
  });

  it("updates assignee and type from the combined single-span edit", async () => {
    const { container, store } = renderParticipantLabel(
      {
        labelText: "B",
        assignee: "b",
        labelPositions: [[8, 9]],
        assigneePositions: [[0, 1]],
      },
      "b = new B()",
    );

    const editableSpan = container.querySelector(".editable-span-base");
    expect(editableSpan).not.toBeNull();

    fireEvent.click(editableSpan!);

    await waitFor(() => {
      expect(editableSpan?.getAttribute("contenteditable")).toBe("true");
    });

    (editableSpan as HTMLElement).innerText = "c:C";
    fireEvent.blur(editableSpan!);

    await waitFor(() => {
      expect(store.get(codeAtom)).toBe("c = new C()");
    });
  });

  it("leaves the type's source alone when only the assignee changes", () => {
    const { container, store } = renderParticipantLabel(
      {
        labelText: "B",
        assignee: "b",
        labelPositions: [[8, 11]],
        assigneePositions: [[0, 1]],
      },
      'b = new "B"()',
    );
    const span = container.querySelector<HTMLElement>(".editable-span-base")!;
    fireEvent.click(span);
    span.innerText = "c:B";
    fireEvent.blur(span);
    expect(store.get(codeAtom)).toBe('c = new "B"()');
  });
});

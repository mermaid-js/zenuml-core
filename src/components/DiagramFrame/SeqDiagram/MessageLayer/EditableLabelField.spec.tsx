import {
  codeAtom,
  modeAtom,
  onContentChangeAtom,
  RenderMode,
  selectedMessageAtom,
} from "@/store/Store";
import { asyncMessageNormalizer } from "@/utils/messageNormalizers";
import { fireEvent, render } from "@testing-library/react";
import { createStore, Provider } from "jotai";
import { describe, expect, it, vi } from "vitest";
import { MessageLabel } from "./MessageLabel";

// The content token of an async message holds the spaces around the label:
// characters 5 to 18 here.
const CODE = "A->B:  say  hello \nB->C: next";

const setup = () => {
  const store = createStore();
  const onContentChange = vi.fn();
  store.set(modeAtom, RenderMode.Dynamic);
  store.set(codeAtom, CODE);
  store.set(onContentChangeAtom, onContentChange);
  const { container } = render(
    <Provider store={store}>
      <MessageLabel
        labelText=" say hello"
        labelPosition={[5, 17]}
        normalizeText={asyncMessageNormalizer}
      />
    </Provider>,
  );
  const label = container.querySelector<HTMLElement>(".editable-span-base")!;
  fireEvent.click(label);
  return { store, onContentChange, label };
};

describe("EditableLabelField", () => {
  it.each([
    ["blur", (label: HTMLElement) => fireEvent.blur(label)],
    ["Enter", (label: HTMLElement) => fireEvent.keyUp(label, { key: "Enter" })],
    ["Tab", (label: HTMLElement) => fireEvent.keyUp(label, { key: "Tab" })],
    [
      "Escape",
      (label: HTMLElement) => fireEvent.keyDown(label, { key: "Escape" }),
    ],
  ])("does not write back an unedited label on %s", (_, leave) => {
    const { store, onContentChange, label } = setup();
    leave(label);
    expect(label.getAttribute("contenteditable")).not.toBe("true");
    expect(store.get(codeAtom)).toBe(CODE);
    expect(onContentChange).not.toHaveBeenCalled();
  });

  it("drops extra spaces that typing and deleting left behind", () => {
    const { onContentChange, label } = setup();
    label.innerText = " say hello\u00a0";
    fireEvent.blur(label);
    expect(onContentChange).not.toHaveBeenCalled();
    expect(label.textContent).toBe(" say hello");
  });

  it("keeps the spaces around an edited label and selects its range", () => {
    const { store, onContentChange, label } = setup();
    label.innerText = "say hi";
    fireEvent.blur(label);
    expect(onContentChange.mock.calls).toEqual([
      ["A->B:  say hi \nB->C: next"],
    ]);
    expect(store.get(selectedMessageAtom)).toMatchObject({ start: 5, end: 13 });
  });
});

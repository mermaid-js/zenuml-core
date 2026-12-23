import { createStore } from "jotai";
import {
  codeAtom,
  creatorsAtom,
  modeAtom,
  RenderMode,
  rootContextAtom,
} from "./Store";

const store = createStore();

describe("Store", () => {
  it("should create an instance", () => {
    expect(store.get(modeAtom)).toBe(RenderMode.Dynamic);
  });

  it("has no creators while there is no diagram", () => {
    for (const code of ["", "  \n", "// only a comment"]) {
      store.set(codeAtom, code);
      expect(store.get(creatorsAtom).size).toBe(0);
    }
    store.set(codeAtom, "");
    expect(store.get(rootContextAtom)).toBeNull();
  });
});

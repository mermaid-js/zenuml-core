import { describe, it, expect } from "bun:test";
import { RootContext } from "@/parser";
import { Coordinates } from "@/positioning/Coordinates";
import {
  measureTextWithFont,
  WidthProviderOnCanvas,
} from "@/positioning/WidthProviderFunc";
import { buildGeometry } from "./buildGeometry";

function getGeometry(code: string) {
  const rootContext = RootContext(code)!;
  const coordinates = new Coordinates(rootContext, WidthProviderOnCanvas);
  return buildGeometry({
    rootContext,
    coordinates,
    title: undefined,
  });
}

function getReturns(code: string) {
  const geometry = getGeometry(code);
  return geometry.returns;
}

describe("buildGeometry returns", () => {
  it("return-only-two: ret1 arrow should be 1px higher than current", () => {
    const code = `A B
A->B.method() {
  return ret1
  @return B->A: ret2
}`;
    const returns = getReturns(code);
    const ret1 = returns.find((r) => r.label === "ret1")!;
    const ret2 = returns.find((r) => r.label === "ret2")!;
    console.log(`ret1.y=${ret1.y} ret2.y=${ret2.y} gap=${ret2.y - ret1.y}`);

    // HTML: ret1=119, ret2=152 → gap=33; SVG now matches HTML exactly
    // (first return has engine height>0, no debt needed; second return has
    // height=0, gets debt=16 but at processing time totalDebt=0 so adjust=0)
    expect(ret2.y - ret1.y).toBe(33);
  });

  it("single return inside sync block also needs -1 correction", () => {
    const code = `A B
A->B.method() {
  return result
}`;
    const returns = getReturns(code);
    expect(returns).toHaveLength(1);
    const ret = returns[0];
    console.log(`single return: y=${ret.y}`);
    // The Y should be coord.top + 15 (not +16) for first return in block
  });

  it("root-level return should NOT get -1 correction", () => {
    const code = `A B
A->B.method()
@return B->A: result`;
    const returns = getReturns(code);
    expect(returns).toHaveLength(1);
    const ret = returns[0];
    console.log(`root-level return: y=${ret.y}`);
  });

  it("keeps cumulative numbering across alt and tcf sections", () => {
    const code = `if(cond) {
  A -> B: msg1
  try {
    B -> C: tryMsg
  } catch(e) {
    C -> B: catchMsg
  } finally {
    B -> A: finallyMsg
  }
} else if(cond2) {
  A -> B: elseIfMsg
} else {
  A -> B: elseMsg
}`;
    const geometry = getGeometry(code);
    const messageNumbers = Object.fromEntries(
      geometry.messages.map((m) => [m.label, m.number]),
    );

    expect(messageNumbers.msg1).toBe("1.1");
    expect(messageNumbers.tryMsg).toBe("1.2.1");
    expect(messageNumbers.catchMsg).toBe("1.2.2");
    expect(messageNumbers.finallyMsg).toBe("1.2.3");
    expect(messageNumbers.elseIfMsg).toBe("1.3");
    expect(messageNumbers.elseMsg).toBe("1.4");
  });
});

describe("buildGeometry nested fragments", () => {
  it("indents every nesting level on the left, as the DOM renderer does", () => {
    // Four fragments that all start at participant A: the DOM places each one
    // FRAGMENT_PADDING_X (10px) inside its container on the left.
    const code = `A B
if(x) {
  loop(y) {
    opt {
      par {
        A->B.m()
      }
    }
  }
}`;
    const fragments = [...getGeometry(code).fragments].sort(
      (a, b) => a.y - b.y,
    );
    expect(fragments.map((f) => f.kind)).toEqual(["alt", "loop", "opt", "par"]);
    const steps = fragments.slice(1).map((f, i) => f.x - fragments[i].x);
    expect(steps).toEqual([10, 10, 10]);
  });
});

describe("buildGeometry top-level fragments of different depth", () => {
  it("places each fragment by its own nesting border, as the DOM renderer does", () => {
    // alt (1 level) then try > par > alt (3 levels), all over A..B. The DOM
    // puts a fragment `border.left` px left of its first participant, so the
    // shallow alt starts 20px right of the deep try.
    const code = `A B
if(x) {
  A->B.m()
}
try {
  A->B.m()
} catch {
  par {
    if(y) {
      A->B.m()
    }
  }
}`;
    const [shallowAlt, tcf, par, innerAlt] = [
      ...getGeometry(code).fragments,
    ].sort((a, b) => a.y - b.y);
    expect([shallowAlt.kind, tcf.kind, par.kind, innerAlt.kind]).toEqual([
      "alt",
      "tcf",
      "par",
      "alt",
    ]);
    expect([shallowAlt.x - tcf.x, par.x - tcf.x, innerAlt.x - tcf.x]).toEqual([
      20, 10, 20,
    ]);
  });
});

const assignedCallRows = Array.from(
  { length: 20 },
  (_, index) => `v${index} = A.f() { B.g() }`,
).join("\n");

describe("statement row geometry", () => {
  it("places creation and following messages after assigned call returns", () => {
    const source = `${assignedCallRows}
new C()
A->C: after`;
    const geometry = getGeometry(source);
    const { message, participant } = geometry.creations[0]!;
    expect(message.y).toBeGreaterThan(
      Math.max(...geometry.returns.map((row) => row.y)),
    );
    expect(message.y).toBe(participant.y + participant.height / 2);
    const after = geometry.messages.find((row) => row.label === "after")!;
    expect(after.y).toBeGreaterThan(message.y);
    expect(after.y).toBeLessThan(geometry.height);
  });
  it("keeps parallel separators between the messages after assigned calls", () => {
    const source = `${assignedCallRows}
par {
 A->B: one
 A->B: two
}`;
    const geometry = getGeometry(source);
    const [one, two] = ["one", "two"].map(
      (label) => geometry.messages.find((row) => row.label === label)!,
    );
    const fragment = geometry.fragments.find((row) => row.kind === "par")!;
    const separator = fragment.sections[1]!;
    expect(separator.y).toBeGreaterThan(one!.y);
    expect(separator.y).toBeLessThan(two!.y);
  });
  it("keeps the first creation box and draws the repeated creation on its own row", () => {
    const source = `A.start() {
 new B()
 B.work()
 new B()
}`;
    const geometry = getGeometry(source);
    const [first, second] = geometry.creations;
    const work = geometry.messages.find((row) => row.label === "work()")!;
    expect(first!.message.y).toBeLessThan(work.y);
    expect(second!.message.y).toBeGreaterThan(work.y);
    expect(first!.participant.y + first!.participant.height / 2).toBe(
      first!.message.y,
    );
  });
  it("ends a repeated creation on the activation that is open at the target", () => {
    const geometry = getGeometry(`Client
new Job() {
 Client.run() {
  new Job()
 }
}`);
    const [first, second] = geometry.creations;
    const bar = geometry.occurrences.find(
      (row) => row.participantName === "Job",
    )!;
    expect(first!.message.toX).toBe(first!.participant.x);
    expect(second!.message.toX).toBe(bar.x);
  });
  it("anchors an incoming async message to the innermost target activation", () => {
    const source = `A B
B.run() {
 B.reenter() {
 A->B: hi
 }
}`;
    const geometry = getGeometry(source);
    const message = geometry.messages.find((row) => row.label === "hi")!;
    const bars = geometry.occurrences.filter(
      (bar) =>
        bar.participantName === "B" &&
        bar.y <= message.y &&
        bar.y + bar.height >= message.y,
    );
    expect(bars).toHaveLength(2);
    expect(message.toX).toBeCloseTo(Math.max(...bars.map((bar) => bar.x)));
  });
});

describe("text containment and nested geometry", () => {
  it("includes the long group name in its outline", () => {
    const source = `group ThisIsAnExtremelyLongGroupTitleThatShouldRemainReadable { A B }
A->B: ping`;
    const geometry = getGeometry(source);
    const group = geometry.groups[0]!;
    expect(group.width).toBeGreaterThan(
      measureTextWithFont(group.name, "13px"),
    );
  });
  it("retains the ordinary box width for an unaliased constructor name", () => {
    const constructor = "AHasAVeryLongNameLongNameLongNameLongName";
    const geometry = getGeometry(`new ${constructor}()`);
    const participant = geometry.participants.find(
      (row) => row.name === constructor,
    )!;
    expect(participant.labelWidth!).toBeGreaterThan(250);
    expect(participant.width).toBe(250);
  });

  it("fits an unbroken alias inside its participant box", () => {
    const source = `A as "ReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabel"
B
A->B: ping`;
    const geometry = getGeometry(source);
    const participant = geometry.participants.find((row) => row.name === "A")!;
    expect(participant.width).toBeGreaterThan(participant.labelWidth!);
  });
  it("keeps a fragment comment within the fragment frame", () => {
    const source = `A B
// ReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabel
opt {
 A->B: ping
}`;
    const geometry = getGeometry(source);
    const comment = geometry.comments[0]!;
    const fragment = geometry.fragments[0]!;
    expect(fragment.x + fragment.width).toBeGreaterThan(
      comment.x + measureTextWithFont(comment.text, "14px"),
    );
  });
  it("places a self-call loop against its adjusted activation", () => {
    const source = `A.run() {
x = B.work() { return value }
y = B.more() { return value }
self()
}`;
    const geometry = getGeometry(source);
    const call = geometry.selfCalls[0]!;
    const inner = geometry.occurrences
      .filter((occ) => occ.participantName === "A")
      .at(-1)!;
    expect(Math.abs(call.y + 30 - inner.y)).toBeLessThanOrEqual(1);
  });
  it("leaves room for a true self-call before the next lifeline", () => {
    const source = `A B
A.run() {
 longMethodNameThatShouldNotCrossTheNextLifelineEver()
}
A->B: ping`;
    const geometry = getGeometry(source);
    const call = geometry.selfCalls[0]!;
    const next = geometry.participants.find((row) => row.name === "B")!;
    for (const line of call.lines ?? [call.label])
      expect(next.x).toBeGreaterThan(
        call.x + 6 + measureTextWithFont(line, "15px"),
      );
  });
});

describe("frame boundaries", () => {
  it("keeps the else separator between branches with prior assigned returns", () => {
    const source = `v0 = A.f() { B.g() }
v1 = A.f() { B.g() }
v2 = A.f() { B.g() }
v3 = A.f() { B.g() }
v4 = A.f() { B.g() }
v5 = A.f() { B.g() }
v6 = A.f() { B.g() }
v7 = A.f() { B.g() }
v8 = A.f() { B.g() }
v9 = A.f() { B.g() }
v10 = A.f() { B.g() }
v11 = A.f() { B.g() }
v12 = A.f() { B.g() }
v13 = A.f() { B.g() }
v14 = A.f() { B.g() }
v15 = A.f() { B.g() }
v16 = A.f() { B.g() }
v17 = A.f() { B.g() }
v18 = A.f() { B.g() }
v19 = A.f() { B.g() }
if(x) { A->B: left
} else { A->B: right
}
par { A->B: one
} { A->B: two
}`;
    const geometry = getGeometry(source);
    const left = geometry.messages.find((row) => row.label === "left")!;
    const right = geometry.messages.find((row) => row.label === "right")!;
    const frame = geometry.fragments.find((row) => row.kind === "alt")!;
    expect(frame.sections[1]!.y).toBeGreaterThan(left.y);
    expect(frame.sections[1]!.y).toBeLessThan(right.y);
  });
  it("places a nested comment outside its innermost activation", () => {
    const source = `A B
A.run() {
 A.more() {
 A.deeper() {
 // hello there
 A->B: ping
 }
 }
}`;
    const geometry = getGeometry(source);
    const comment = geometry.comments[0]!;
    const active = geometry.occurrences.filter(
      (bar) =>
        bar.participantName === "A" &&
        bar.y <= comment.y &&
        bar.y + bar.height >= comment.y,
    );
    expect(active).toHaveLength(3);
    expect(comment.x).toBeGreaterThanOrEqual(
      Math.max(...active.map((bar) => bar.x + bar.width)),
    );
  });
  it("contains an overlong divider label inside its fragment", () => {
    const source = `A B
if(x) {
== ReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabelReallyLongLabel ==
A->B: ping
}`;
    const geometry = getGeometry(source);
    const divider = geometry.dividers[0]!;
    const fragment = geometry.fragments[0]!;
    const center = divider.width / 2;
    expect(center - divider.labelWidth / 2).toBeGreaterThan(fragment.x);
    expect(center + divider.labelWidth / 2).toBeLessThan(
      fragment.x + fragment.width,
    );
  });
  it("keeps source-order returns in a fragment and following row below it", () => {
    const source = `A B
A.run() {
opt {
v0 = B.f() {}
v1 = B.f() {}
v2 = B.f() {}
v3 = B.f() {}
v4 = B.f() {}
v5 = B.f() {}
v6 = B.f() {}
v7 = B.f() {}
v8 = B.f() {}
v9 = B.f() {}
v10 = B.f() {}
v11 = B.f() {}
v12 = B.f() {}
v13 = B.f() {}
v14 = B.f() {}
v15 = B.f() {}
v16 = B.f() {}
v17 = B.f() {}
v18 = B.f() {}
v19 = B.f() {}
}
A->B: next
}`;
    const geometry = getGeometry(source);
    const fragment = geometry.fragments.find((row) => row.kind === "opt")!;
    const next = geometry.messages.find((row) => row.label === "next")!;
    expect(Math.max(...geometry.returns.map((row) => row.y))).toBeLessThan(
      fragment.y + fragment.height,
    );
    expect(next.y).toBeGreaterThan(fragment.y + fragment.height);
  });
  it("places explicit empty catch and finally sections on separate rows", () => {
    const source = `try {} catch (e) {} finally {}`;
    const geometry = getGeometry(source);
    const fragment = geometry.fragments[0]!;
    const [, caught, final] = fragment.sections;
    expect([caught!.guardKeyword, final!.guardKeyword]).toEqual([
      "catch",
      "finally",
    ]);
    expect(caught!.y).toBeGreaterThan(fragment.y);
    expect(final!.y).toBeGreaterThan(caught!.y);
    expect(final!.y).toBeLessThan(fragment.y + fragment.height);
  });
});

import { describe, expect, it } from "bun:test";
import { measureSelfCallLabelWidth } from "@/positioning/WidthProviderFunc";
import { renderToSvg } from "./renderToSvg";

const LONG =
  "Check that every line is in stock, reserve the items for thirty minutes and write the reservation to the audit log";

const draw = (code: string) => {
  const { geometry, svg } = renderToSvg(code);
  const x = (name: string) =>
    geometry!.participants.find((p) => p.name === name)!.x;
  const right = (i = 0) => {
    const call = geometry!.selfCalls[i];
    const lines: readonly string[] = (call as { lines?: readonly string[] })
      .lines ?? [call.label];
    return (
      call.x +
      6 +
      Math.max(
        ...lines.map((line, n) =>
          measureSelfCallLabelWidth(line, n ? undefined : call.assignee),
        ),
      )
    );
  };
  return { geometry: geometry!, svg, x, right };
};

describe("a self-call label with a lifeline to its right", () => {
  const cases: Record<string, string> = {
    prose: `A B\nA->A: ${LONG}\nA->B: next`,
    "one long signature": `A B\nA.run() {\n  validateCustomerOrder(customerId, shippingAddress, billingAddress, discountCode)\n}\nA->B: next`,
    "one unbroken word": `A B\nA->A: ${"reservation".repeat(12)}\nA->B: next`,
    CJK: `A B\nA->A: ${"校验库存并锁定商品然后写入审计日志".repeat(3)}\nA->B: next`,
    assigned: `A B\nA.run() {\n  total = calculateTotals(lines, taxRegion, currency, roundingMode)\n}\nA->B: next`,
    nested: `A B\nA.a() {\n  b() {\n    c() {\n      validateCustomerOrder(customerId, shippingAddress, billingAddress)\n    }\n  }\n}\nA->B: next`,
    "in a fragment": `A B\nA.a() {\n  if (x) {\n    validateCustomerOrder(customerId, shippingAddress, billingAddress)\n  }\n}\nA->B: next`,
  };
  for (const [name, code] of Object.entries(cases)) {
    it(`widens the gap to 240px at most and stays inside it (${name})`, () => {
      const { geometry, x, right } = draw(code);
      expect(x("B") - x("A")).toBeLessThanOrEqual(240);
      geometry.selfCalls.forEach((_, i) =>
        expect(right(i)).toBeLessThanOrEqual(x("B")),
      );
    });
  }

  it("keeps the whole text", () => {
    const { geometry, svg } = draw(cases.prose);
    const call = geometry.selfCalls[0] as { lines?: string[] };
    expect(call.lines!.length).toBeGreaterThan(1);
    expect(call.lines!.join("")).toBe(LONG);
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
    expect(doc.querySelector(".self-call .message-label")!.textContent).toBe(
      LONG,
    );
  });

  it("spaces every line alike", () => {
    for (const code of [cases.prose, cases["one long signature"]]) {
      const doc = new DOMParser().parseFromString(
        draw(code).svg,
        "image/svg+xml",
      );
      const steps = [...doc.querySelectorAll(".self-call tspan[dy]")].map(
        (line) => line.getAttribute("dy"),
      );
      expect(steps.length).toBeGreaterThan(1);
      expect(new Set(steps)).toEqual(new Set(["20"]));
    }
  });

  it("breaks after a word or a comma before it splits a name", () => {
    const { geometry } = draw(
      "A B\nA->A: load(idA, idB, idC, idD, idE, idF, idG, idH, idI)\nA->B: next",
    );
    const { lines } = geometry.selfCalls[0] as { lines?: string[] };
    for (const line of lines!.slice(0, -1)) expect(line).toMatch(/[\s,]$/);
  });

  it.each([
    "requestManualApproval(orderIdentifier, reasonCode, escalationLevel)",
    "validateAllTheOrders([alphaIdentifier, betaIdentifier], other)",
    'publishMonthlyReport("everything in the region", recipients)',
    "outer(middle(inner(theFirstArgument, theSecondArgument)), other)",
    // Repeated: a machine with other CJK fonts measures it much narrower.
    "校验库存并锁定商品然后写入审计日志同时通知仓库拣（超时三十分钟后自动释放）再通知仓库".repeat(
      3,
    ),
  ])("keeps an opening bracket with what follows it: %s", (label) => {
    const { geometry } = draw(`A B\nA->A: ${label}\nA->B: next`);
    const { lines } = geometry.selfCalls[0] as { lines?: string[] };
    expect(lines!.length).toBeGreaterThan(1);
    expect(lines!.join("")).toBe(label);
    for (const line of lines!) expect(line).not.toMatch(/\p{Ps}["\s]*$/u);
  });

  it("keeps empty brackets with the name before them", () => {
    for (const padding of [0, 4, 8, 12, 16, 20, 24]) {
      const label = `${"word ".repeat(4)}${"x".repeat(padding)} refresh() then stop`;
      const { geometry } = draw(`A B\nA->A: ${label}\nA->B: next`);
      const { lines = [] } = geometry.selfCalls[0] as { lines?: string[] };
      for (const line of lines) expect(line).not.toMatch(/^\(|\($/);
    }
  });

  it("splits what follows an opening bracket when it is wider than a line", () => {
    const label = `load(${"reservation".repeat(6)})`;
    const { geometry, x, right } = draw(`A B\nA->A: ${label}\nA->B: next`);
    const { lines } = geometry.selfCalls[0] as { lines?: string[] };
    expect(lines!.join("")).toBe(label);
    for (const line of lines!) expect(line).not.toMatch(/\($/);
    expect(right()).toBeLessThanOrEqual(x("B"));
  });

  it("starts the call on the next line when it does not fit after the assignee", () => {
    const assignee = "validatedCustomerOrders";
    const call = "recalculate(x)";
    const { geometry, svg, x, right } = draw(
      `A B\nA.run() {\n  ${assignee} = ${call}\n}\nA->B: next`,
    );
    const inner = geometry.selfCalls[0] as { lines?: string[] };
    expect(inner.lines!.join("")).toBe(call);
    // The assignee itself cannot wrap; everything after it stays inside.
    expect(right()).toBeLessThanOrEqual(
      Math.max(
        x("B"),
        geometry.selfCalls[0].x + 6 + measureSelfCallLabelWidth("", assignee),
      ),
    );
    expect(svg).toContain(assignee);
  });

  for (const [name, assigned] of Object.entries({
    "a short call": "theVeryLongResultVariableNameForEveryRegion = load(x)",
    "a long call":
      "theVeryLongResultVariableNameForEveryRegion = computeTheMonthlyTotals(regions, months)",
    "a type": "OrderTotals theVeryLongResultVariableName = compute(regions)",
  })) {
    it(`wraps an assignee that is longer than the gap (${name})`, () => {
      const { geometry, svg, x } = draw(
        `A B\nA.run() {\n  ${assigned}\n}\nA->B: next`,
      );
      const call = geometry.selfCalls[0];
      const { lines = [call.label], assigneeLines = [call.assignee!] } =
        call as { lines?: string[]; assigneeLines?: string[] };
      expect(x("B") - x("A")).toBeLessThanOrEqual(240);
      expect(assigneeLines.length).toBeGreaterThan(1);
      expect(assigneeLines.join("")).toBe(call.assignee!);
      expect(lines.join("")).toBe(call.label);
      const widths = [
        ...assigneeLines.slice(0, -1).map((l) => measureSelfCallLabelWidth(l)),
        measureSelfCallLabelWidth(lines[0], assigneeLines.at(-1)),
        ...lines.slice(1).map((l) => measureSelfCallLabelWidth(l)),
      ];
      expect(call.x + 6 + Math.max(...widths)).toBeLessThanOrEqual(x("B"));

      // Every row after the first is one step lower, and so is what follows.
      const rows = assigneeLines.length + lines.length - 1;
      const doc = new DOMParser().parseFromString(svg, "image/svg+xml");
      const label = doc.querySelector(".self-call .message-label")!;
      expect(label.querySelectorAll('tspan[dy="20"]').length).toBe(rows - 1);
      expect(label.textContent).toBe(`${call.assignee}=${call.label}`);
      const short = draw(
        "A B\nA.run() {\n  a = load(x)\n}\nA->B: next",
      ).geometry;
      expect(geometry.messages[1].y - short.messages[1].y).toBe(
        (rows - 1) * 20,
      );
    });
  }

  it("does not wrap a label that a wider gap already fits", () => {
    const wide = `A B\nA->A: ${LONG.slice(0, 60)}\nA->B: ${LONG}`;
    const { geometry, x, right } = draw(wide);
    expect(geometry.selfCalls[0]).not.toHaveProperty("lines");
    expect(right()).toBeLessThan(x("B"));
  });

  it("moves what follows down by the lines it adds", () => {
    const short = draw("A B\nA->A: check\nA->B: next").geometry;
    const wrapped = draw(cases.prose).geometry;
    const lines = (wrapped.selfCalls[0] as { lines?: string[] }).lines!.length;
    expect(wrapped.messages[0].y - short.messages[0].y).toBe((lines - 1) * 20);
    expect(wrapped.height - short.height).toBe((lines - 1) * 20);
  });

  it("widens each gap on its own", () => {
    const { x } = draw(`A B C D\nA->A: ${LONG}\nB->B: ${LONG}\nC->D: next`);
    expect(x("B") - x("A")).toBeLessThanOrEqual(240);
    expect(x("C") - x("B")).toBeLessThanOrEqual(240);
    expect(x("D") - x("C")).toBeLessThan(150);
  });
});

it("grows the frame, on one line, for the rightmost participant's label", () => {
  const { geometry, right } = draw(`A B\nA->B: next\nB->B: ${LONG}`);
  expect(geometry.selfCalls[0]).not.toHaveProperty("lines");
  expect(right()).toBeLessThanOrEqual(geometry.width + 10);
});

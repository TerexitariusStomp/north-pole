import { describe, expect, it } from "vitest";
import { chooseAssignments, itemKey } from "./shared";

describe("North Pole shared rules", () => {
  it("normalizes shopping item identity", () => {
    expect(itemKey("  Brown   Rice ", "LB")).toBe("brown rice|lb");
  });
  it("balances rotating camp assignments and avoids repetition", () => {
    const camps = ["a", "b", "c", "d"];
    const first = chooseAssignments(camps, [], { coordinator: 1, shopper: 2, distributor: 1 });
    expect([...first.coordinator, ...first.shopper, ...first.distributor]).toHaveLength(4);
    const history = first.shopper.map((memberId) => ({ memberId, shopper: 1, distributor: 0, coordinator: 0, lastRoles: ["shopper"] }));
    const second = chooseAssignments(camps, history, { coordinator: 1, shopper: 2, distributor: 1 });
    expect(second.shopper.some((camp) => first.shopper.includes(camp))).toBe(false);
  });
});

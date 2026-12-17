import { describe, expect, it } from "vitest";
import { isGroupOpen, parseClosedGroups, toggleClosedGroup } from "./nav-groups";

describe("nav-groups", () => {
  it("parses persisted closed groups and tolerates garbage", () => {
    expect(parseClosedGroups(null)).toEqual([]);
    expect(parseClosedGroups("not json")).toEqual([]);
    expect(parseClosedGroups('{"a":1}')).toEqual([]);
    expect(parseClosedGroups('["Financeiro", 3, "Loja"]')).toEqual(["Financeiro", "Loja"]);
  });

  it("toggles a group closed and open again", () => {
    const closed = toggleClosedGroup([], "Financeiro");
    expect(closed).toEqual(["Financeiro"]);
    expect(toggleClosedGroup(closed, "Financeiro")).toEqual([]);
  });

  it("keeps the group with the active route open even when folded", () => {
    expect(isGroupOpen(["Financeiro"], "Financeiro", true)).toBe(true);
    expect(isGroupOpen(["Financeiro"], "Financeiro", false)).toBe(false);
    expect(isGroupOpen([], "Loja", false)).toBe(true);
  });
});

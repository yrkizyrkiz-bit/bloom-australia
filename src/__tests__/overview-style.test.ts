import { describe, expect, it } from "vitest";
import {
  overviewStyleKey,
  parseOverviewStyle,
  readOverviewStyle,
  writeOverviewStyle,
} from "@/lib/portal/overview-style";

function fakeStorage(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    getItem: (key: string) => (key in data ? data[key] : null),
    setItem: (key: string, value: string) => {
      data[key] = value;
    },
  };
}

describe("overview style preference", () => {
  it("keeps each member's choice separate", () => {
    expect(overviewStyleKey("abc")).not.toBe(overviewStyleKey("xyz"));
    expect(overviewStyleKey("abc")).toContain("abc");
    expect(overviewStyleKey("  ")).toBe(overviewStyleKey(null));
  });

  it("treats only a stored dark value as Dark", () => {
    expect(parseOverviewStyle("dark")).toBe("dark");
    for (const other of ["light", "", "Dark", "1", null, undefined]) {
      expect(parseOverviewStyle(other)).toBe("light");
    }
  });

  it("saves and reads back each member's choice separately", () => {
    const storage = fakeStorage();
    expect(readOverviewStyle("a", storage)).toBe("light");
    expect(writeOverviewStyle("a", "dark", storage)).toBe(true);
    expect(readOverviewStyle("a", storage)).toBe("dark");
    expect(readOverviewStyle("b", storage)).toBe("light");
    writeOverviewStyle("a", "light", storage);
    expect(readOverviewStyle("a", storage)).toBe("light");
  });

  it("falls back to Light when storage is missing or fails", () => {
    expect(readOverviewStyle("a", null)).toBe("light");
    expect(writeOverviewStyle("a", "dark", null)).toBe(false);
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };
    expect(readOverviewStyle("a", broken)).toBe("light");
    expect(writeOverviewStyle("a", "dark", broken)).toBe(false);
  });
});

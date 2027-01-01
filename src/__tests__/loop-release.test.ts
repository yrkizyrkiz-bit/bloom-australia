import { describe, expect, it } from "vitest";
import {
  isLoopLayoutEnabled,
  loopPreviewFromSearch,
  parseLoopRelease,
  readLoopPreview,
  writeLoopPreview,
} from "@/lib/portal/loop-release";

function memoryStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  };
}

describe("loop layout release switch", () => {
  it("is off unless the setting says preview or on", () => {
    expect(parseLoopRelease(undefined)).toBe("off");
    expect(parseLoopRelease("")).toBe("off");
    expect(parseLoopRelease("true")).toBe("off");
    expect(parseLoopRelease("preview")).toBe("preview");
    expect(parseLoopRelease(" ON ")).toBe("on");
  });

  it("shows the layout to everyone when on, to opted-in browsers in preview, and to nobody when off", () => {
    expect(isLoopLayoutEnabled("on", false)).toBe(true);
    expect(isLoopLayoutEnabled("preview", true)).toBe(true);
    expect(isLoopLayoutEnabled("preview", false)).toBe(false);
    expect(isLoopLayoutEnabled("off", true)).toBe(false);
  });

  it("reads the preview choice from the address", () => {
    expect(loopPreviewFromSearch("?loop=on")).toBe(true);
    expect(loopPreviewFromSearch("?event=abc&loop=off")).toBe(false);
    expect(loopPreviewFromSearch("?loop=maybe")).toBeNull();
    expect(loopPreviewFromSearch("")).toBeNull();
    expect(loopPreviewFromSearch(null)).toBeNull();
  });

  it("remembers and forgets the preview choice", () => {
    const storage = memoryStorage();
    expect(readLoopPreview(storage)).toBe(false);
    expect(writeLoopPreview(true, storage)).toBe(true);
    expect(readLoopPreview(storage)).toBe(true);
    expect(writeLoopPreview(false, storage)).toBe(true);
    expect(readLoopPreview(storage)).toBe(false);
  });

  it("falls back to off when storage is unavailable or throws", () => {
    expect(readLoopPreview(null)).toBe(false);
    expect(writeLoopPreview(true, null)).toBe(false);
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readLoopPreview(broken)).toBe(false);
    expect(writeLoopPreview(true, broken)).toBe(false);
  });
});

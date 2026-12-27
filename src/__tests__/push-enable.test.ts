import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { pushBlockedHelp } from "../lib/notifications/push-blocked-help";

const ROOT = process.cwd();

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

describe("push enable", () => {
  it("keeps the bell available after Chrome blocks notifications", () => {
    const source = read("src/components/notifications/PushEnable.tsx");
    expect(source).toContain("retryBlocked");
    expect(source).toContain("Push blocked");
    expect(source).not.toContain("Push blocked in browser settings");
    expect(source).toContain("visibilitychange");
  });

  it("tells Chrome users how to allow notifications again", () => {
    expect(pushBlockedHelp("Mozilla/5.0 Chrome/131.0.0.0 Safari/537.36")).toContain(
      "Click the site information icon left of the address"
    );
    expect(pushBlockedHelp("Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15")).toContain(
      "Safari Settings"
    );
  });
});

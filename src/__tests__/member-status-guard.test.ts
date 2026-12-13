import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

/**
 * Regression guard for the member portal's status language.
 *
 * Members see four statuses: Optimal, Suboptimal, Out of range,
 * Unclassified. They come from one function, `evaluateMarker`. This test
 * fails the build when a member-facing file goes back to one of the older
 * status functions, or reintroduces one of the retired status words.
 *
 * The allowlists only ever shrink. Removing a file from one is welcome;
 * adding one needs a reason written next to it.
 */

const ROOT = process.cwd();

/** Folders that render the member portal. Admin and clinician tooling is out of scope. */
const MEMBER_DIRS = [
  "src/app/dashboard",
  "src/components/dashboard",
  "src/components/portal",
  "src/contexts",
  "src/hooks",
];

function listSourceFiles(dir: string): string[] {
  const absolute = join(ROOT, dir);
  let entries: string[];
  try {
    entries = readdirSync(absolute);
  } catch {
    return [];
  }
  const files: string[] = [];
  for (const entry of entries) {
    const full = join(absolute, entry);
    const rel = relative(ROOT, full).split(sep).join("/");
    if (statSync(full).isDirectory()) {
      files.push(...listSourceFiles(rel));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      files.push(rel);
    }
  }
  return files;
}

const MEMBER_FILES = MEMBER_DIRS.flatMap(listSourceFiles);

function filesMatching(pattern: RegExp): string[] {
  return MEMBER_FILES.filter((file) => pattern.test(readFileSync(join(ROOT, file), "utf8"))).sort();
}

describe("member portal status guard", () => {
  it("finds the member portal source files", () => {
    expect(MEMBER_FILES.length).toBeGreaterThan(100);
    expect(MEMBER_FILES).toContain("src/app/dashboard/page.tsx");
    expect(MEMBER_FILES).toContain("src/app/dashboard/health/biomarkers/page.tsx");
  });

  it("no member file calls an older status function", () => {
    // getBiomarkerStatus  (bloodPanelConfig): six words incl. Critical Low/High
    // getStatusForValue   (data/biomarkers):  a different range table
    // calculateBiomarkerStatus (lib):         the stored-status calculator
    const OLD_STATUS_CALL =
      /\b(getBiomarkerStatus|getStatusForValue|calculateBiomarkerStatus)\s*\(/;

    const ALLOWED: string[] = [];

    expect(filesMatching(OLD_STATUS_CALL).filter((f) => !ALLOWED.includes(f))).toEqual([]);
  });

  it("retired status words appear only in the files already known to use them", () => {
    // Quoted or rendered as a label. "Critical" and "Immediate" are urgency,
    // shown as "Needs prompt review"; "Attention" and "Flagged" are replaced
    // by "Out of range".
    const RETIRED_WORD =
      /["'>](Critical|Attention|Flagged|Needs Attention|Immediate)["'<]|Critical (Low|High)/;

    // None of these is a biomarker status. Each is a different scale that has
    // not been renamed yet.
    const ALLOWED = [
      // Organ health score bands (a score out of 100, not a marker status).
      "src/app/dashboard/health/organs/heart/page.tsx",
      "src/app/dashboard/health/organs/hormones/page.tsx",
      "src/app/dashboard/health/organs/kidney/page.tsx",
      "src/app/dashboard/health/organs/liver/page.tsx",
      "src/app/dashboard/health/organs/metabolic/page.tsx",
      "src/app/dashboard/health/organs/thyroid/page.tsx",
      "src/components/dashboard/HealthScoreCard.tsx",
      // Biological age pace band.
      "src/app/dashboard/biological-age/page.tsx",
      // Clinician-reviewed AI report priority band.
      "src/components/dashboard/HolisticHealthReportView.tsx",
      // Legacy patient results page with its own API and status scale.
      "src/app/dashboard/results/page.tsx",
    ].sort();

    const offenders = filesMatching(RETIRED_WORD);
    const unexpected = offenders.filter((f) => !ALLOWED.includes(f));
    expect(unexpected).toEqual([]);

    // Keep the allowlist honest: a file that no longer needs the exemption
    // must be removed from it.
    const stale = ALLOWED.filter((f) => !offenders.includes(f));
    expect(stale).toEqual([]);
  });

  it("the shared status components are built on the single status vocabulary", () => {
    const badge = readFileSync(
      join(ROOT, "src/components/portal/status/StatusBadge.tsx"),
      "utf8"
    );
    const card = readFileSync(join(ROOT, "src/components/dashboard/BiomarkerCard.tsx"), "utf8");
    const dialog = readFileSync(
      join(ROOT, "src/components/dashboard/BiomarkerDetailDialog.tsx"),
      "utf8"
    );
    expect(badge).toMatch(/STATUS_LABEL/);
    expect(card).toMatch(/evaluateMarker/);
    expect(dialog).toMatch(/evaluateMarker/);
  });

  it("status colours for members come from the mstatus classes", () => {
    const css = readFileSync(join(ROOT, "src/app/globals.css"), "utf8");
    for (const name of [
      "mstatus-optimal",
      "mstatus-suboptimal",
      "mstatus-out-of-range",
      "mstatus-unclassified",
      "mstatus-not-tested",
      "mstatus-fill-optimal",
      "mstatus-fill-suboptimal",
      "mstatus-fill-out-of-range",
      "mstatus-fill-unclassified",
    ]) {
      expect(css, `${name} is defined in globals.css`).toContain(`.${name}`);
    }
    // The staff status classes must still exist: admin and clinician screens use them.
    expect(css).toContain(".status-dot-critical");
  });
});

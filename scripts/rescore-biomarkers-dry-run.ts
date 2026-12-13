/**
 * Dry run: what would change if stored biomarker results were brought in
 * line with the single status engine.
 *
 *   bun scripts/rescore-biomarkers-dry-run.ts
 *
 * READ ONLY. This script never writes to the database. It has no "apply"
 * mode on purpose: unit and status changes need clinical sign-off first,
 * and the member portal already shows the corrected value and status at
 * read time, so nothing is waiting on a back-fill.
 *
 * It reports three things:
 *   1. Unit back-fill: stored values recorded in a different unit from the
 *      marker's range (haematocrit as a percentage instead of L/L).
 *   2. Status re-score: stored statuses that differ from the single status
 *      function. New uploads already store the unified status, and the
 *      member portal and admin member record work it out when they load,
 *      so only the AI health report still reads these stored values.
 *   3. Urgency check: every result stored as CRITICAL is still raised for
 *      prompt review, or the reason it is not.
 *
 * Output shows result ids and values only. No names or emails.
 */
import { PrismaClient } from "@prisma/client";
import {
  CANONICAL_RANGE_SOURCE,
  evaluateMarker,
  normaliseMarkerValue,
  staffStatusForMarker,
} from "../src/lib/biomarkers/status";

const prisma = new PrismaClient();

async function main() {
  const rows = await prisma.biomarkerResult.findMany({
    select: {
      id: true,
      userId: true,
      biomarkerId: true,
      value: true,
      status: true,
      testedAt: true,
      user: { select: { gender: true } },
    },
    orderBy: [{ biomarkerId: "asc" }, { testedAt: "asc" }],
  });

  const members = new Map<string, number>();
  const memberRef = (userId: string) => {
    if (!members.has(userId)) members.set(userId, members.size + 1);
    return `member ${members.get(userId)}`;
  };

  const unitChanges: string[] = [];
  const statusChanges: string[] = [];
  const transitions = new Map<string, number>();
  const notRaised: string[] = [];
  let inCatalogue = 0;
  let storedCritical = 0;
  let stillRaised = 0;
  let explainedByUnit = 0;

  for (const row of rows) {
    const evaluation = evaluateMarker(row.biomarkerId, row.value, row.user?.gender);
    if (!evaluation.inCatalogue) continue;
    inCatalogue++;
    const day = row.testedAt.toISOString().slice(0, 10);

    const unit = normaliseMarkerValue(row.biomarkerId, row.value);
    if (unit.converted) {
      unitChanges.push(
        `  ${row.id}  ${memberRef(row.userId)}  ${row.biomarkerId}  ${day}  ` +
          `${row.value} ${unit.fromUnit} -> ${unit.value} ${unit.canonicalUnit}`
      );
    }

    // Safety check: a result stored as CRITICAL should still be raised for
    // prompt review, unless it was only "critical" because of a unit mix-up.
    if (row.status === "CRITICAL") {
      storedCritical++;
      if (evaluation.urgency === "prompt_review") stillRaised++;
      else if (unit.converted) explainedByUnit++;
      else {
        notRaised.push(
          `  ${row.id}  ${memberRef(row.userId)}  ${row.biomarkerId}  ${day}  ` +
            `value ${evaluation.value} ${evaluation.unit}  now ${evaluation.status}`
        );
      }
    }

    // What a new upload of the same value would store today.
    const next = staffStatusForMarker(row.biomarkerId, row.value, row.user?.gender) ?? row.status;
    if (next !== row.status) {
      const key = `${row.status} -> ${next}`;
      transitions.set(key, (transitions.get(key) ?? 0) + 1);
      statusChanges.push(
        `  ${row.id}  ${memberRef(row.userId)}  ${row.biomarkerId}  ${day}  ` +
          `value ${evaluation.value} ${evaluation.unit}  ${row.status} -> ${next}` +
          (evaluation.urgency === "prompt_review" ? "  (needs prompt review)" : "")
      );
    }
  }

  console.log("DRY RUN. Nothing was written.");
  console.log(`Range source: ${CANONICAL_RANGE_SOURCE}`);
  console.log(`Stored results: ${rows.length} (${inCatalogue} for catalogue markers, ${members.size} members)`);

  console.log(`\n1. Unit back-fill: ${unitChanges.length} stored value(s) in the wrong unit`);
  for (const line of unitChanges) console.log(line);

  console.log(`\n2. Status re-score: ${statusChanges.length} stored status(es) differ from the single status function`);
  for (const [key, count] of [...transitions.entries()].sort()) console.log(`  ${key}: ${count}`);
  if (statusChanges.length > 0) console.log("");
  for (const line of statusChanges) console.log(line);

  console.log(`\n3. Urgency check: ${storedCritical} result(s) stored as CRITICAL`);
  console.log(`  still raised for prompt review: ${stillRaised}`);
  console.log(`  no longer urgent once the unit is corrected: ${explainedByUnit}`);
  console.log(`  NOT raised, needs clinical review: ${notRaised.length}`);
  for (const line of notRaised) console.log(line);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());

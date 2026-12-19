/** Member-facing prep copy for the VO2 Max & Physical Assessment book screen. */

export const VO2_PREPARE = {
  arrival: "Please arrive 10 minutes before your appointment start time.",
  steps: [
    "Wear comfortable exercise clothes and trainers.",
    "Avoid a heavy meal for 2 hours beforehand. Water is fine.",
    "Skip hard training on the morning of the assessment.",
    "Bring a water bottle.",
    "Tell our care team if you have a recent injury, chest pain, or a condition that affects exercise.",
  ],
  medicalNotice:
    "This assessment includes a graded VO2 max test. Contact your care team before you attend if you feel unwell, or if a doctor has told you to avoid strenuous exercise.",
} as const;

export const VO2_EXPECT = {
  summary:
    "A 90-minute assessment of aerobic fitness, strength, balance and movement, including a lab-grade VO2 max test.",
  procedure:
    "You will complete balance, strength and movement tests, then a graded VO2 max test. At the end you review the results with the practitioner and leave with training priorities.",
} as const;

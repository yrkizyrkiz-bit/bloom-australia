/** Member-facing prep copy for the DEXA book / appointment screen. */

export const DEXA_PREPARE = {
  arrival: "Please arrive 15 minutes before your appointment start time.",
  steps: [
    "Skip strength training for 24 hours before the scan.",
    "Fast for 2 hours beforehand (water is fine).",
    "Wear loose, thin clothing such as a t-shirt, shorts or pyjamas.",
    "Avoid compression wear and clothing with metal (zippers, studs, underwire).",
    "Remove jewellery, watches, belts and anything metal from your pockets.",
    "Do not take calcium or iron medication for 24 hours before the scan.",
  ],
  medicalNotice:
    "Tell our care team before you attend if you are pregnant, or if you have had a scan involving barium, contrast dye or radioisotopes in the last 14 days — we may need to reschedule.",
} as const;

export const DEXA_EXPECT = {
  summary:
    "Your DEXA scan measures bone mineral density and body composition at the same time — fat mass, lean mass and regional bone figures on one visit.",
  procedure:
    "You lie on an open X-ray table while a scanning arm passes over you. The scan is painless, uses no needles, and usually takes about 15 minutes.",
} as const;

export const DEXA_REFERRAL_INDICATION = `Clinical indication: establish a baseline for whole-body bone mineral density and body composition (fat mass, lean mass and visceral adiposity) to support fracture-risk assessment, metabolic health review and strength planning within the Sanative care programme.

Request: DEXA Body Composition Scan + Full Bone Mineral Density Scan.

Please perform whole-body composition with regional BMD as per clinic protocol. Forward results to Sanative for clinician review and member reporting.`;

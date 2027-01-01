import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import {
  PRICE_TO_BE_CONFIRMED,
  SERVICE_CATALOGUE,
  assistantLabel,
  filterServices,
  formatServicePrice,
  expandPurchasedServiceIds,
  quoteServices,
  resourceOverflow,
  serviceById,
  serviceIdFromPath,
  servicePriceAud,
  stepZoom,
} from "../lib/portal/service-catalogue";

const ROOT = process.cwd();

function read(path: string): string {
  return readFileSync(join(ROOT, path), "utf8");
}

describe("service catalogue", () => {
  it("lists the four services at Sanative prices without borrowed assets", () => {
    expect(SERVICE_CATALOGUE.map((service) => service.id)).toEqual([
      "health-check",
      "sanative-360",
      "sanative-360-plus",
      "doctor-consult",
      "dexa-scan",
      "vo2-max",
      "nutrition-consult",
    ]);
    expect(SERVICE_CATALOGUE.map((service) => service.priceAud)).toEqual([299, 1199, 2399, 199, 279, 449, 249]);
    expect(serviceById("health-check")?.virginActivePriceAud).toBe(199);
    expect(serviceById("sanative-360")?.virginActivePriceAud).toBe(959);
    expect(serviceById("sanative-360-plus")?.virginActivePriceAud).toBe(1799);
    expect(servicePriceAud(serviceById("health-check")!, true)).toBe(199);
    expect(servicePriceAud(serviceById("sanative-360")!, true)).toBe(959);
    expect(servicePriceAud(serviceById("sanative-360-plus")!, true)).toBe(1799);
    expect(quoteServices(["health-check"])?.amountAud).toBe(299);
    expect(quoteServices(["health-check"], { virginActiveMember: true })?.amountAud).toBe(199);
    expect(quoteServices(["sanative-360"], { virginActiveMember: true })?.amountAud).toBe(959);
    expect(quoteServices(["sanative-360-plus"])?.amountAud).toBe(2399);
    expect(expandPurchasedServiceIds(["sanative-360"])).toEqual(["sanative-360", "dexa-scan", "vo2-max"]);
    expect(expandPurchasedServiceIds(["sanative-360-plus"])).toEqual([
      "sanative-360-plus",
      "dexa-scan",
      "vo2-max",
    ]);
    expect(serviceById("health-check")?.sections[0]?.bullets.map((bullet) => bullet.text)).toEqual([
      "Up to 85 biomarkers",
      "Initial doctor referral, 15 minutes",
      "Blood collection",
      "Doctor consultation, 30 minutes",
      "12-month app access",
    ]);
    expect(serviceById("sanative-360")?.sections[0]?.bullets.map((bullet) => bullet.text)).toContain(
      "Personalised action plan"
    );
    expect(serviceById("sanative-360-plus")?.sections[0]?.bullets.map((bullet) => bullet.text)).toContain(
      "Quarterly progress tracking"
    );
    expect(serviceById("health-check")?.sections[1]?.bullets.map((bullet) => bullet.text)).toEqual([
      "Public price $299",
      "Virgin Active upfront price $199",
      "Virgin Active discount 33%",
      "Member saving $100",
    ]);
    expect(serviceById("sanative-360")?.sections[1]?.bullets.map((bullet) => bullet.text)).toEqual([
      "Public price $1,199",
      "Virgin Active upfront price $959",
      "Virgin Active discount 20%",
      "Member saving $240",
      "Weekly equivalent direct debit $20",
      "Fortnightly direct debit $40",
      "Annual direct debit total $1,040",
      "Upfront upgrade after Check Up $760",
    ]);
    expect(serviceById("sanative-360-plus")?.sections[1]?.bullets.map((bullet) => bullet.text)).toEqual([
      "Public price $2,399",
      "Virgin Active upfront price $1,799",
      "Virgin Active discount 25%",
      "Member saving $600",
      "Weekly equivalent direct debit $40",
      "Fortnightly direct debit $80",
      "Annual direct debit total $2,080",
      "Upfront upgrade after Check Up $1,600",
    ]);
    const source = read("src/lib/portal/service-catalogue.ts");
    expect(source).not.toMatch(/everlab/i);
    expect(source).not.toContain("10 to 30");
    expect(source).not.toContain("four scans");
    expect(source).not.toContain("Accredited Practising");
    for (const service of SERVICE_CATALOGUE) {
      expect(service.resources).toEqual([]);
      expect(service.cardDescription).not.toMatch(/everlab/i);
      if (!service.image) continue;
      expect(service.image.src.startsWith("/images/")).toBe(true);
      expect(service.image.src.toLowerCase()).not.toContain("everlab");
      expect(existsSync(join(ROOT, "public", service.image.src.replace(/^\//, "")))).toBe(true);
    }
    expect(SERVICE_CATALOGUE.filter((service) => service.image).map((service) => service.id)).toEqual([
      "health-check",
      "dexa-scan",
      "vo2-max",
      "nutrition-consult",
    ]);
    expect(serviceById("health-check")?.image?.src).toBe("/images/portal/services/biomarkers.webp");
    expect(serviceById("dexa-scan")?.image?.src).toBe("/images/portal/services/dexa-scan.webp");
    expect(serviceById("vo2-max")?.image?.src).toBe("/images/portal/services/vo2-max.webp");
    expect(
      serviceById("dexa-scan")
        ?.sections.flatMap((section) => section.bullets)
        .some((bullet) => bullet.href || bullet.hrefLabel)
    ).toBe(false);
    expect(PRICE_TO_BE_CONFIRMED).toBe("Price to be confirmed");
    expect(formatServicePrice(279)).toBe("$279");
    expect(quoteServices(["doctor-consult", "nutrition-consult"])).toMatchObject({
      amountAud: 448,
      amountCents: 44800,
    });
    expect(quoteServices(["dexa-scan", "vo2-max", "doctor-consult", "nutrition-consult"])?.amountAud).toBe(
      279 + 449 + 199 + 249
    );
    expect(quoteServices([])).toBeNull();
    expect(quoteServices(["missing"])).toBeNull();
  });

  it("shows the assistant row where the spec includes it", () => {
    expect(serviceById("doctor-consult")?.showAssistantRow).toBe(true);
    expect(serviceById("dexa-scan")?.showAssistantRow).toBe(false);
    expect(serviceById("vo2-max")?.showAssistantRow).toBe(true);
    expect(serviceById("nutrition-consult")?.showAssistantRow).toBe(true);
    expect(serviceById("health-check")?.showAssistantRow).toBe(true);
    expect(serviceById("sanative-360")?.showAssistantRow).toBe(true);
    expect(serviceById("sanative-360-plus")?.showAssistantRow).toBe(true);
    expect(assistantLabel("Doctor Consult")).toBe("Tell me about the Doctor Consult");
  });

  it("filters by category and search", () => {
    expect(filterServices(SERVICE_CATALOGUE, "all", "").map((service) => service.id)).toHaveLength(7);
    expect(filterServices(SERVICE_CATALOGUE, "packages", "").map((service) => service.id)).toEqual([
      "health-check",
      "sanative-360",
      "sanative-360-plus",
    ]);
    expect(filterServices(SERVICE_CATALOGUE, "scans", "").map((service) => service.id)).toEqual(["dexa-scan"]);
    expect(filterServices(SERVICE_CATALOGUE, "consults", "").map((service) => service.id)).toEqual([
      "doctor-consult",
      "nutrition-consult",
    ]);
    expect(filterServices(SERVICE_CATALOGUE, "other", "vo2").map((service) => service.id)).toEqual(["vo2-max"]);
    expect(filterServices(SERVICE_CATALOGUE, "blood", "")).toEqual([]);
    expect(filterServices(SERVICE_CATALOGUE, "all", "bone").map((service) => service.id)).toEqual([
      "dexa-scan",
    ]);
    expect(filterServices(SERVICE_CATALOGUE, "all", "quarterly").map((service) => service.id)).toEqual([
      "sanative-360-plus",
    ]);
    expect(filterServices(SERVICE_CATALOGUE, "all", "no-such-service")).toEqual([]);
  });

  it("reads a service id from the list URL and ignores anything else", () => {
    expect(serviceIdFromPath("/dashboard/services")).toBeNull();
    expect(serviceIdFromPath("/dashboard/services/doctor-consult")).toBe("doctor-consult");
    expect(serviceIdFromPath("/dashboard/services/doctor-consult?x=1")).toBe("doctor-consult");
    expect(serviceIdFromPath("/dashboard/services/missing")).toBe("missing");
    expect(serviceById("missing")).toBeNull();
    expect(serviceIdFromPath("/dashboard/health")).toBeNull();
    expect(serviceIdFromPath("/dashboard/services/doctor-consult/extra")).toBeNull();
  });

  it("keeps resource and zoom behaviour ready without shipping diagrams", () => {
    expect(resourceOverflow(0)).toBe(0);
    expect(resourceOverflow(2)).toBe(0);
    expect(resourceOverflow(4)).toBe(2);
    expect(stepZoom(1, "out")).toBe(1);
    expect(stepZoom(1, "in")).toBe(1.25);
    expect(stepZoom(2, "in")).toBe(2);
    expect(stepZoom(2, "out")).toBe(1.5);
    const panel = read("src/components/portal/services/ServicePanel.tsx");
    expect(panel).toContain("Images not for diagnostic use");
    expect(panel).toContain("md:w-[544px]");
    expect(panel).toContain("h-64");
    expect(panel).toContain("h-14");
    expect(read("src/components/portal/services/ServiceCatalogue.tsx")).toContain("CatalogueIcon");
    expect(read("src/components/portal/services/ServiceCatalogue.tsx")).toContain("The Clinic");
    const catalogue = read("src/components/portal/services/ServiceCatalogue.tsx");
    const programs = read("src/components/portal/services/MembershipRows.tsx");
    const row = read("src/components/portal/services/CatalogueRow.tsx");
    expect(catalogue).toContain("MembershipRows");
    expect(programs).toContain("getProgramCardsForGender");
    expect(programs).toContain("hasLiverBiomarkerInsights");
    expect(programs.indexOf("liverRow")).toBeLessThan(programs.indexOf("supplementsRow"));
    expect(programs).not.toContain("BIOMARKERS_HERO");
    expect(programs).not.toContain("/dashboard/biomarkers/quiz");
    expect(read("src/lib/programs/catalog.ts")).toContain('title: "Get My Biomarkers"');
    expect(read("src/components/dashboard/ProgramGridDashboard.tsx")).toContain("Get my biomarkers");
    expect(row).toContain("h-[192px]");
    expect(row).toContain("rounded-2xl border");
    expect(programs).toContain("ProgramPanel");
    expect(programs).toContain('purchasable ? "Purchase"');
    const purchase = read("src/lib/portal/program-purchase.ts");
    expect(purchase).toContain("invoice_settings?.default_payment_method");
    expect(purchase).toContain("off_session: true");
    const programPanel = read("src/components/portal/services/ProgramPanel.tsx");
    expect(programPanel).toContain("md:w-[544px]");
    expect(programPanel).toContain("/api/portal/checkout/saved-card");
    const quizPage = read("src/app/dashboard/programs/[program]/page.tsx");
    expect(quizPage).toContain('searchParams.get("quiz") === "1"');
  });

  it("uses photographs already published on the site for each program", () => {
    const catalog = read("src/lib/programs/catalog.ts");
    expect(catalog).not.toMatch(/everlab/i);
    expect(catalog).not.toContain("WM_quiz");
    expect(catalog).not.toContain("Main_man");
    expect(catalog).not.toContain("welcome-female");
    const sources = [
      "images/membership/WM_4.webp",
      "images/membership/men-check-hair.webp",
      "images/membership/wm_3_male.webp",
      "images/womens-health-doctor.webp",
    ];
    for (const src of sources) {
      expect(catalog).toContain(`/${src}`);
      expect(existsSync(join(ROOT, "public", src))).toBe(true);
    }
  });
});

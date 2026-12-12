// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { createLintRegressionFixtures } from "@/components/dev/lintRegressionFixtures";
import { ReportPreview } from "@/components/reports/ReportPreview";
import { buildProposalPdfReport, withPdfPhotos } from "@/lib/digital-proposals/pdfReport";
import { SALES_APPRAISAL_TEMPLATE_IDS } from "@/lib/reports/templates/sales-appraisal/ids";
import { LEASE_APPRAISAL_TEMPLATE_IDS } from "@/lib/reports/templates/lease-appraisal/ids";
import { PhotoFrames } from "./PhotoFrames";
import { PropertyGallery, propertyPhotos } from "./havenly/PropertyGallery";
import { createProposalFixture } from "@/lib/digital-proposals/fixtures";

const url = "https://assets.example.org/house.jpg";
const frames = [{ imageUrl: url, edge: "bottom" as const, trim: 20, focus: 62 }];
const selection = { heroImageUrl: url, gallery: [url], frames };

it.each(["haven-properties-str", ...SALES_APPRAISAL_TEMPLATE_IDS, ...LEASE_APPRAISAL_TEMPLATE_IDS])(
  "uses the frozen framing on the %s print cover", template_id => {
    const fixtures = createLintRegressionFixtures();
    const source = template_id.includes("sales") ? fixtures.sales : template_id.includes("lease") ? fixtures.lease : fixtures.report;
    const pdf = withPdfPhotos(buildProposalPdfReport({ ...source.final_report_json!, template_id })!, selection);
    const markup = renderToStaticMarkup(<PhotoFrames frames={frames}><ReportPreview report={pdf} printMode /></PhotoFrames>);
    const doc = new DOMParser().parseFromString(markup, "text/html");
    const cover = doc.querySelector<HTMLImageElement>(`img[src="${url}"]`);
    expect(cover?.style.minHeight).toBe("125%");
    expect(cover?.style.objectPosition).toBe("62% 40%");
  },
);

it("crops the property gallery but leaves comparable evidence showing the same URL untouched", () => {
  const property = { ...createProposalFixture().property, ...selection };
  const props = { index: 0, select: () => {}, label: "Photos" };
  const html = renderToStaticMarkup(<PhotoFrames frames={frames}>
    <PropertyGallery {...props} photos={propertyPhotos(property)} />
    <PropertyGallery {...props} photos={[{ src: url, alt: "Comparable" }]} />
  </PhotoFrames>);
  const images = new DOMParser().parseFromString(html, "text/html").querySelectorAll("img");
  expect(images[0].style.minHeight).toBe("125%");
  expect(images[1].style.minHeight).toBe("");
});

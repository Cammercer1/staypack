import { z } from "zod";
import type { StrAppraisal, StrAppraisalRow } from "@/lib/str-appraisals/types";
import type { FinalReportJson, Listing } from "@/lib/types";
import { appraisalQuerySchema, createStrAppraisalSchema } from "@/lib/str-appraisals/validation";
import { MAX_LANDING_IMAGES } from "@/lib/listings/collateralImageLimits";

export const appraisalKindSchema = z.enum(["str", "lease", "sales"]);
export type WorkspaceAppraisalKind = z.infer<typeof appraisalKindSchema>;
export const appraisalKindLabels = { str: "Short-term rental", lease: "Rental", sales: "Sales" } as const;
export const workspaceQuerySchema = appraisalQuerySchema.extend({ kind: appraisalKindSchema.optional() });
const appraisalPhotoChoice = z.object({
  cover: z.string().min(1).nullable(),
  reviewToken: z.string().min(1).max(181000).optional(),
  selected: z.array(z.string().min(1)).max(MAX_LANDING_IMAGES),
}).strict().refine(({ cover, selected }) =>
  new Set(selected).size === selected.length && (cover ? selected.includes(cover) : !selected.length),
  "Include the cover in your selected photos.");
export type AppraisalPhotoChoice = z.infer<typeof appraisalPhotoChoice>;
export const createAppraisalSchema = createStrAppraisalSchema.extend({
  kind: appraisalKindSchema, photos: appraisalPhotoChoice.optional(),
});
export type AppraisalInputs = { version: 1; listing: Listing; photosCleared?: true };
export type WorkspaceAppraisal = StrAppraisal & {
  kind: WorkspaceAppraisalKind;
  inputs_json: AppraisalInputs | null;
  input_revision: number;
  document_json: FinalReportJson | null;
  document_revision: number | null;
};
export type WorkspaceAppraisalRow = StrAppraisalRow & { kind: WorkspaceAppraisalKind };
export function appraisalPath(id: string, kind: WorkspaceAppraisalKind) {
  return kind === "str" ? `/short-term-rentals/appraisals/${id}` : `/appraisals/${id}`;
}

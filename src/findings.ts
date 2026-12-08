import { z } from "zod";

export const severitySchema = z.enum(["critical", "high", "medium", "low", "info"]);
export const findingStatusSchema = z.enum(["open", "confirmed", "false-positive", "fixed"]);

export const evidenceSchema = z.object({
  file: z.string().min(1),
  line: z.number().int().positive().optional(),
  note: z.string().optional(),
});

export const cellRefSchema = z.object({ role: z.string(), entity: z.string(), action: z.string() });

export const findingSchema = z.object({
  id: z.string().min(1),
  severity: severitySchema,
  title: z.string().min(1),
  entry: z.string().optional().describe("Surface entry id"),
  cell: cellRefSchema.optional(),
  expected: z.string().min(1).describe("What the policy says should happen"),
  actual: z.string().min(1).describe("What the code lets happen"),
  evidence: z.array(evidenceSchema).min(1),
  status: findingStatusSchema.default("open"),
  fix: z.string().optional(),
});

export const findingsSchema = z.object({
  version: z.literal(1),
  generatedAt: z.string().min(1),
  scope: z.string().min(1).describe("What was examined: 'full audit', 'PR #12', 'feature: refunds'"),
  findings: z.array(findingSchema),
});

export type Severity = z.infer<typeof severitySchema>;
export type Finding = z.infer<typeof findingSchema>;
export type Findings = z.infer<typeof findingsSchema>;

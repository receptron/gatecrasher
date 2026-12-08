import { z } from "zod";
import { isPermittedIncludeGlob } from "./includeGlob.js";

const idSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_.-]*$/, "lowercase letters, digits, '_', '.', '-'; must start with a letter");

export const roleSchema = z.object({
  id: idSchema,
  description: z.string().min(1),
  identifiedBy: z.string().min(1).describe("How the code recognises this role, e.g. a token claim or a lookup"),
});

export const sensitiveFieldSchema = z.object({
  name: z.string().min(1),
  reason: z.string().min(1),
});

export const entitySchema = z.object({
  id: idSchema,
  store: z.string().min(1).describe("Where it lives, e.g. 'firestore:restaurants/{restaurantId}' or 'postgres:orders'"),
  owner: z.string().min(1).describe("Who owns a record and how that is recorded, e.g. 'restaurant owner: data.uid'"),
  tenant: z.string().optional().describe("The tenancy boundary, if any, e.g. 'restaurantId'"),
  sensitiveFields: z.array(sensitiveFieldSchema).default([]),
  notes: z.string().optional(),
});

export const modelSchema = z.object({
  version: z.literal(1),
  app: z.object({ name: z.string().min(1), description: z.string().min(1) }),
  roles: z.array(roleSchema).min(1),
  entities: z.array(entitySchema).min(1),
});

export const entryKindSchema = z.enum(["http", "rpc", "rules", "trigger", "schedule", "page", "other"]);

export const locationSchema = z.object({
  file: z.string().min(1).describe("Repository-relative path with forward slashes"),
  line: z.number().int().positive().optional(),
});

export const operationSchema = z.object({ entity: idSchema, action: idSchema });

export const entrySchema = z.object({
  id: z.string().min(1),
  kind: entryKindSchema,
  name: z.string().min(1),
  location: locationSchema,
  auth: z.string().min(1).describe("What the code actually checks before acting, in plain words"),
  operations: z.array(operationSchema).min(1),
  notes: z.string().optional(),
});

export const surfaceSchema = z.object({
  version: z.literal(1),
  include: z
    .array(
      z
        .string()
        .refine(
          isPermittedIncludeGlob,
          "include globs must be positive and repository-relative, use '/', and contain only letters, digits and _ . - / * @ +",
        ),
    )
    .min(1)
    .describe("Globs of files that can define entry points; a changed file matching one but listed nowhere is flagged"),
  entries: z.array(entrySchema),
});

export const decisionSchema = z.enum(["allow", "deny", "conditional", "undecided"]);

export const ruleSchema = z
  .object({
    role: idSchema,
    entity: idSchema,
    action: idSchema,
    decision: decisionSchema,
    condition: z.string().min(1).optional(),
    rationale: z.string().optional(),
  })
  .refine((rule) => rule.decision !== "conditional" || rule.condition !== undefined, {
    message: "a conditional rule needs a condition",
    path: ["condition"],
  })
  .refine((rule) => rule.decision !== "undecided" || (rule.rationale ?? "").trim().length > 0, {
    message: "an undecided rule needs a rationale with the evidence for each side",
    path: ["rationale"],
  });

export const policySchema = z.object({
  version: z.literal(1),
  actions: z.array(idSchema).min(1),
  rules: z.array(ruleSchema),
});

export type Role = z.infer<typeof roleSchema>;
export type Entity = z.infer<typeof entitySchema>;
export type Model = z.infer<typeof modelSchema>;
export type Entry = z.infer<typeof entrySchema>;
export type Operation = z.infer<typeof operationSchema>;
export type Surface = z.infer<typeof surfaceSchema>;
export type Decision = z.infer<typeof decisionSchema>;
export type Rule = z.infer<typeof ruleSchema>;
export type Policy = z.infer<typeof policySchema>;

import { z } from "zod";
import { isPermittedIncludeGlob } from "./includeGlob.js";

const idSchema = z
  .string()
  .regex(/^[a-z][a-z0-9_.-]*$/, "lowercase letters, digits, '_', '.', '-'; must start with a letter");

const hasText = (value: string | undefined): boolean => (value ?? "").trim().length > 0;

export const roleKindSchema = z.enum(["user", "service"]);

export const roleSchema = z.object({
  id: idSchema,
  kind: roleKindSchema.default("user").describe("'service' is a signed external caller or a device holding a key"),
  description: z.string().min(1),
  identifiedBy: z.string().min(1).describe("How the code recognises this role, e.g. a token claim or a lookup"),
  notes: z.string().optional().describe("Evidence, with file references"),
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
export const entryStatusSchema = z.enum(["active", "inert", "disabled"]);

export const locationSchema = z.object({
  file: z.string().min(1).describe("Repository-relative path with forward slashes"),
  line: z.number().int().positive().optional(),
});

export const operationSchema = z.object({
  entity: idSchema,
  action: idSchema,
  indirect: z
    .boolean()
    .default(false)
    .describe("Performed by server code as a consequence of the call, not by the caller's own permission"),
  via: z.string().optional().describe("How the indirect effect happens, e.g. 'admin SDK increments orderCount'"),
});

export const entrySchema = z
  .object({
    id: z.string().min(1),
    kind: entryKindSchema,
    status: entryStatusSchema.default("active"),
    name: z.string().min(1),
    locations: z.array(locationSchema).min(1).describe("Every file that implements the entry; the first is primary"),
    auth: z.string().min(1).describe("What the code actually checks before acting, in plain words"),
    operations: z.array(operationSchema),
    notes: z.string().optional(),
  })
  .refine((entry) => entry.status !== "active" || entry.operations.length > 0, {
    message: "an active entry must perform at least one operation; mark it 'inert' or 'disabled' otherwise",
    path: ["operations"],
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

export const evidenceRefSchema = z.object({
  file: z.string().min(1),
  line: z.number().int().positive().optional(),
  says: z.string().min(1).describe("What this place shows about the intended decision"),
});

export const ruleSchema = z
  .object({
    role: idSchema,
    entity: idSchema,
    action: idSchema,
    decision: decisionSchema,
    condition: z.string().min(1).optional(),
    conditionRef: idSchema.optional().describe("Id of a named condition in policy.conditions"),
    rationale: z.string().optional(),
    evidence: z.array(evidenceRefSchema).default([]),
    recommendation: z.string().optional().describe("For an undecided cell: the answer you recommend, and why"),
    question: idSchema.optional().describe("Shared by undecided cells that one human answer settles"),
  })
  .refine((rule) => rule.decision !== "conditional" || hasText(rule.condition) !== (rule.conditionRef !== undefined), {
    message: "a conditional rule needs exactly one of condition or conditionRef",
    path: ["condition"],
  })
  .refine(
    (rule) => rule.decision === "conditional" || (rule.condition === undefined && rule.conditionRef === undefined),
    {
      message: "only a conditional rule may carry a condition",
      path: ["condition"],
    },
  )
  .refine((rule) => rule.decision !== "undecided" || hasText(rule.rationale), {
    message: "an undecided rule needs a rationale with the evidence for each side",
    path: ["rationale"],
  });

export const defaultRuleSchema = z.object({
  role: idSchema,
  decision: z.literal("deny").describe("Only deny can be a default, so a cell nobody wrote fails closed"),
  rationale: z.string().min(1),
});

export const conditionSchema = z.object({ id: idSchema, text: z.string().min(1) });

export const policySchema = z.object({
  version: z.literal(1),
  actions: z.array(idSchema).min(1),
  defaults: z.array(defaultRuleSchema).default([]),
  conditions: z.array(conditionSchema).default([]),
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

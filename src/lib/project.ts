import { z } from "zod";

export const layerSchema = z.object({
  id: z.string().optional(),
  name: z.string(),
  topTwt: z.number().finite().nonnegative(),
  velocity: z.number().finite().positive(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  uncertaintyPct: z.number().finite().nonnegative().optional(),
});

const checkshotSchema = z.object({
  twt: z.number().finite().nonnegative(),
  depth: z.number().finite().nonnegative(),
});

export const projectSchema = z.object({
  version: z.literal(2),
  layers: z.array(layerSchema),
  rmsText: z.string(),
  checkshotText: z.string(),
  validationText: z.string().optional(),
  fittedCheckshots: z.array(checkshotSchema).optional(),
  scenarioPct: z.number().finite().min(1).max(99).optional(),
  showScenarios: z.boolean().optional(),
  maxTwt: z.number().finite().min(500).max(12000),
  showProfileLabels: z.boolean(),
  showReferenceLines: z.boolean(),
  showFunctionLabels: z.boolean(),
  exportDpi: z.union([z.literal(96), z.literal(150), z.literal(300), z.literal(600)]),
});

export type SeisDepthProject = z.infer<typeof projectSchema>;

export function parsePicks(text: string, kind: "rms" | "checkshot", minimum = 2) {
  const picks: { twt: number; value: number; line: number }[] = [];
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    if (!raw.trim()) continue;
    const line = index + 1;
    const fields = raw.trim().split(/[,;\t]/).flatMap((field) => field.trim().split(/\s+/));
    const [twt, value] = fields.map(Number);
    const previous = picks.at(-1);
    if (fields.length !== 2 || fields.some((field) => !field) || !Number.isFinite(twt) || !Number.isFinite(value)) {
      throw new Error(`Line ${line}: enter two numbers.`);
    }
    if (twt < 0) throw new Error(`Line ${line}: TWT must be zero or greater.`);
    if (kind === "rms" && value <= 0) throw new Error(`Line ${line}: RMS velocity must be positive.`);
    if (kind === "checkshot" && value < 0) throw new Error(`Line ${line}: observed depth must be zero or greater.`);
    if (previous && twt <= previous.twt) {
      throw new Error(`Line ${line}: ${twt === previous.twt ? "duplicate TWT" : "TWT is out of order"}.`);
    }
    if (kind === "checkshot" && previous && value <= previous.value) {
      throw new Error(`Line ${line}: checkshot depths must increase with TWT.`);
    }
    if (kind === "rms" && previous) {
      const energy = value ** 2 * twt - previous.value ** 2 * previous.twt;
      if (!Number.isFinite(energy) || energy <= 0 || !Number.isFinite(energy / (twt - previous.twt))) {
        throw new Error(`Line ${line}: Dix interval velocity is undefined or non-positive.`);
      }
    }
    picks.push({ twt, value, line });
  }
  if (picks.length < minimum) throw new Error(minimum === 1 ? "Enter at least one pick." : "Enter at least two picks.");
  return picks;
}

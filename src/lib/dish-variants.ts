import { z } from "zod";

export const DishOptionSchema = z.object({
  id: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(80),
  pricePaise: z.number().int().min(0).max(200_000),
  isAvailable: z.boolean().default(true),
});

export const CustomizationGroupSchema = z
  .object({
    id: z.string().trim().min(1).max(60),
    name: z.string().trim().min(1).max(80),
    required: z.boolean().default(false),
    minSelect: z.number().int().min(0).max(10).default(0),
    maxSelect: z.number().int().min(1).max(10).default(1),
    options: z.array(DishOptionSchema).min(1).max(20),
  })
  .refine((g) => g.maxSelect >= g.minSelect, {
    message: "maxSelect must be >= minSelect",
  })
  .refine((g) => !g.required || g.minSelect >= 1, {
    message: "Required customization group must have minSelect >= 1",
  });

export const CustomizationGroupsSchema = z.array(CustomizationGroupSchema).max(10);

export const SelectedOptionInputSchema = z.object({
  groupId: z.string().trim().min(1).max(60),
  optionId: z.string().trim().min(1).max(60),
});

export type DishCustomizationGroup = z.infer<typeof CustomizationGroupSchema>;
export type SelectedOptionInput = z.infer<typeof SelectedOptionInputSchema>;

export interface ResolvedCustomizationOption {
  groupId: string;
  groupName: string;
  optionId: string;
  optionName: string;
  pricePaise: number;
}

export function validateAndPriceDishCustomizations(
  groupsRaw: unknown,
  selectedInputs: SelectedOptionInput[] = [],
):
  | {
      valid: true;
      extraPricePaise: number;
      resolvedOptions: ResolvedCustomizationOption[];
    }
  | {
      valid: false;
      code: string;
      message: string;
    } {
  if (groupsRaw === null || groupsRaw === undefined) {
    return { valid: true, extraPricePaise: 0, resolvedOptions: [] };
  }

  const parsedGroups = CustomizationGroupsSchema.safeParse(groupsRaw);
  if (!parsedGroups.success || parsedGroups.data.length === 0) {
    return { valid: true, extraPricePaise: 0, resolvedOptions: [] };
  }

  const groups = parsedGroups.data;
  const groupById = new Map(groups.map((g) => [g.id, g]));
  const selectedByGroup = new Map<string, Set<string>>();

  for (const sel of selectedInputs) {
    const group = groupById.get(sel.groupId);
    if (!group) {
      return {
        valid: false,
        code: "INVALID_CUSTOMIZATION_GROUP",
        message: `Unknown customization group: ${sel.groupId}`,
      };
    }
    const opt = group.options.find((o) => o.id === sel.optionId);
    if (!opt) {
      return {
        valid: false,
        code: "INVALID_CUSTOMIZATION_OPTION",
        message: `Unknown option ${sel.optionId} in ${group.name}.`,
      };
    }
    if (!opt.isAvailable) {
      return {
        valid: false,
        code: "CUSTOMIZATION_OPTION_UNAVAILABLE",
        message: `Option "${opt.name}" in ${group.name} is currently unavailable.`,
      };
    }
    const set = selectedByGroup.get(group.id) ?? new Set<string>();
    set.add(opt.id);
    selectedByGroup.set(group.id, set);
  }

  const resolvedOptions: ResolvedCustomizationOption[] = [];
  let extraPricePaise = 0;

  for (const group of groups) {
    const chosenIds = selectedByGroup.get(group.id) ?? new Set<string>();
    const minNeeded = group.required ? Math.max(1, group.minSelect) : group.minSelect;
    if (chosenIds.size < minNeeded) {
      return {
        valid: false,
        code: "MISSING_REQUIRED_CUSTOMIZATION",
        message: `Please select at least ${minNeeded} option(s) for ${group.name}.`,
      };
    }
    if (chosenIds.size > group.maxSelect) {
      return {
        valid: false,
        code: "TOO_MANY_CUSTOMIZATIONS",
        message: `You can select at most ${group.maxSelect} option(s) for ${group.name}.`,
      };
    }
    for (const opt of group.options) {
      if (chosenIds.has(opt.id)) {
        extraPricePaise += opt.pricePaise;
        resolvedOptions.push({
          groupId: group.id,
          groupName: group.name,
          optionId: opt.id,
          optionName: opt.name,
          pricePaise: opt.pricePaise,
        });
      }
    }
  }

  return {
    valid: true,
    extraPricePaise,
    resolvedOptions,
  };
}

export function computeUnitPriceInr(basePriceInr: number, extraPricePaise: number): number {
  const basePaise = Math.round(basePriceInr * 100);
  const totalPaise = basePaise + Math.max(0, Math.round(extraPricePaise));
  return Math.round(totalPaise / 100);
}

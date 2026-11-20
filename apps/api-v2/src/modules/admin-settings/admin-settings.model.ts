import { z } from 'zod';
export const settingsPatch = z
  .object({
    revision: z.string().regex(/^[a-f0-9]{64}$/),
    values: z
      .object({
        salesMaintenance: z.boolean().optional(),
        catalogSyncIntervalSeconds: z
          .union([
            z.literal(0),
            z.literal(300),
            z.literal(600),
            z.literal(900),
            z.literal(1800),
            z.literal(3600),
          ])
          .optional(),
        paymentEnabled: z.boolean().optional(),
        purchaseEnabled: z.boolean().optional(),
        botPollingEnabled: z.boolean().optional(),
      })
      .strict()
      .refine((value) => Object.keys(value).length > 0),
  })
  .strict();

import { z } from "zod";
export const documentItem = z.object({
  productId: z.string(),
  name: z.string(),
  quantity: z.number().int().min(1).max(10000),
  unitPriceMinor: z.number().int().min(0).max(2_000_000_000),
});
export const documentItems = z.array(documentItem).min(1).max(30);
export function documentTotal(items: z.infer<typeof documentItems>) {
  const total = items.reduce((sum, item) => sum + item.quantity * item.unitPriceMinor, 0);
  if (!Number.isSafeInteger(total) || total > 2_000_000_000)
    throw new Error("Document total exceeds the supported limit");
  return total;
}

-- Add optional barcode column to gym_store_items with uniqueness across active products
ALTER TABLE public.gym_store_items
  ADD COLUMN IF NOT EXISTS barcode TEXT;

CREATE INDEX IF NOT EXISTS idx_store_items_barcode
  ON public.gym_store_items(barcode)
  WHERE barcode IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_store_items_barcode_unique
  ON public.gym_store_items(barcode)
  WHERE barcode IS NOT NULL AND is_archived = FALSE;

NOTIFY pgrst, 'reload schema';

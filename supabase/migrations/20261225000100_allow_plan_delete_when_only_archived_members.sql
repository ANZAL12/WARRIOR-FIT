-- ============================================================================
-- WARRIOR FIT — Allow deleting unused plans when referenced only by archived
-- (deleted) members, preserving archived member payment & attendance history.
-- ============================================================================

ALTER TABLE public.members
  DROP CONSTRAINT IF EXISTS members_membership_plan_id_fkey;

ALTER TABLE public.members
  ADD CONSTRAINT members_membership_plan_id_fkey
  FOREIGN KEY (membership_plan_id)
  REFERENCES public.membership_plans(id)
  ON DELETE SET NULL;

-- Compare the final merged rows, including nullable fields and supplemental JSON.
-- Bytewise trigger comparisons miss equal JSON stored out of line by TOAST.
BEGIN;
SET LOCAL lock_timeout = '1s';
CREATE OR REPLACE FUNCTION holo_rpc_private.skip_unchanged_catalogue_write()
RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN
  IF NEW IS NOT DISTINCT FROM OLD THEN RETURN NULL; END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION holo_rpc_private.skip_unchanged_catalogue_write() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE TRIGGER skip_unchanged_catalogue_write BEFORE UPDATE ON public.tcg_cards
FOR EACH ROW EXECUTE FUNCTION holo_rpc_private.skip_unchanged_catalogue_write();
CREATE OR REPLACE TRIGGER skip_unchanged_catalogue_write BEFORE UPDATE ON public.tcg_card_external_sources
FOR EACH ROW EXECUTE FUNCTION holo_rpc_private.skip_unchanged_catalogue_write();
COMMIT;

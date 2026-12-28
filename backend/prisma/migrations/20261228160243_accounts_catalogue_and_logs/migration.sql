-- Links sent by email: resetting a password and confirming an address.
CREATE TYPE "AccountTokenPurpose" AS ENUM ('SET_PASSWORD', 'CONFIRM_EMAIL');

CREATE TABLE "account_tokens" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "user_id" UUID NOT NULL,
  "purpose" "AccountTokenPurpose" NOT NULL,
  "token_hash" TEXT NOT NULL,
  "expires_at" TIMESTAMPTZ(3) NOT NULL,
  "used_at" TIMESTAMPTZ(3),
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "account_tokens_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "account_tokens_token_hash_key" ON "account_tokens"("token_hash");
CREATE INDEX "account_tokens_user_id_purpose_idx" ON "account_tokens"("user_id", "purpose");
ALTER TABLE "account_tokens" ADD CONSTRAINT "account_tokens_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "users" ADD COLUMN "email_confirmed_at" TIMESTAMPTZ(3);

-- Emails can now go to staff as well as patients.
ALTER TABLE "notifications" ALTER COLUMN "patient_id" DROP NOT NULL, ADD COLUMN "user_id" UUID;
CREATE INDEX "notifications_user_id_idx" ON "notifications"("user_id");
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_one_receiver"
  CHECK (num_nonnulls("patient_id", "user_id") = 1);

-- Each result keeps the units and normal ranges it was entered with. Changing a test later
-- must not change a report that was already approved.
ALTER TABLE "lab_results" ADD COLUMN "fields" JSONB;
ALTER TABLE "lab_results" DISABLE TRIGGER lab_results_only_approval;
UPDATE "lab_results" r SET "fields" = t."fields"
  FROM "lab_order_items" i JOIN "lab_tests" t ON t."id" = i."test_id" WHERE i."id" = r."item_id";
ALTER TABLE "lab_results" ENABLE TRIGGER lab_results_only_approval;
ALTER TABLE "lab_results" ALTER COLUMN "fields" SET NOT NULL;

DROP TRIGGER lab_results_only_approval ON lab_results;
CREATE TRIGGER lab_results_only_approval
  BEFORE UPDATE ON lab_results
  FOR EACH ROW
  WHEN (
    OLD.approved_by IS NOT NULL
    OR (NEW.id, NEW.item_id, NEW.version, NEW."values", NEW.fields, NEW.entered_by, NEW.correction_reason, NEW.created_at)
       IS DISTINCT FROM
       (OLD.id, OLD.item_id, OLD.version, OLD."values", OLD.fields, OLD.entered_by, OLD.correction_reason, OLD.created_at)
  )
  EXECUTE FUNCTION reject_change();

-- Department logs read one branch, newest first.
CREATE INDEX "audit_logs_branch_id_created_at_idx" ON "audit_logs"("branch_id", "created_at");

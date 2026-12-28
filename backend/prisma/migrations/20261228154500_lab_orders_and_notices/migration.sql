-- A repeated request must not order, and later bill, the same tests twice.
ALTER TABLE "lab_orders" ADD COLUMN "idempotency_key" TEXT NOT NULL;
CREATE UNIQUE INDEX "lab_orders_idempotency_key_key" ON "lab_orders"("idempotency_key");

-- Reports have no session, so the branch that phones the patient is stored on the notice.
ALTER TABLE "notifications" ADD COLUMN "branch_id" UUID;
UPDATE "notifications" n SET "branch_id" = s."branch_id" FROM "sessions" s WHERE s."id" = n."session_id";
CREATE INDEX "notifications_branch_id_idx" ON "notifications"("branch_id");
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_branch_id_fkey"
  FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE SEQUENCE lab_barcode_seq START 88001;

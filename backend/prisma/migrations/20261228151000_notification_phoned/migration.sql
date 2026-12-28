-- Reception records who has been phoned when an email could not reach the patient.
ALTER TABLE "notifications" ADD COLUMN "phoned_at" TIMESTAMPTZ(3), ADD COLUMN "phoned_by" UUID;
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_phoned_by_fkey"
  FOREIGN KEY ("phoned_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

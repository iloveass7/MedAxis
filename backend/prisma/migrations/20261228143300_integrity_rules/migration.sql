-- Rules that must hold even if the application has a bug.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Emails are compared without regard to case, so they are stored in lower case.
ALTER TABLE users
  ADD CONSTRAINT users_email_lowercase CHECK (email = lower(email));

ALTER TABLE doctors
  ADD CONSTRAINT doctors_fee_not_negative CHECK (fee_paisa >= 0);

-- Sessions
ALTER TABLE sessions
  ADD CONSTRAINT sessions_ends_after_start CHECK (ends_at > starts_at),
  ADD CONSTRAINT sessions_positive_sizes CHECK (slot_minutes > 0 AND capacity > 0),
  ADD CONSTRAINT sessions_delay_not_negative CHECK (delay_minutes >= 0),
  -- A doctor cannot be in two places. Ranges exclude their end, so back-to-back sessions are fine.
  ADD CONSTRAINT sessions_doctor_no_overlap
    EXCLUDE USING gist (doctor_id WITH =, tstzrange(starts_at, ends_at) WITH &&)
    WHERE (status <> 'CANCELLED');

-- Appointments. Cancelled ones free both the serial and the patient.
ALTER TABLE appointments
  ADD CONSTRAINT appointments_serial_positive CHECK (serial_no >= 1);

CREATE UNIQUE INDEX appointments_active_serial_key
  ON appointments (session_id, serial_no) WHERE status <> 'CANCELLED';

CREATE UNIQUE INDEX appointments_active_patient_key
  ON appointments (session_id, patient_id) WHERE status <> 'CANCELLED';

ALTER TABLE reviews
  ADD CONSTRAINT reviews_rating_range CHECK (rating BETWEEN 1 AND 5);

-- Lab
ALTER TABLE lab_tests
  ADD CONSTRAINT lab_tests_price_not_negative CHECK (price_paisa >= 0);

ALTER TABLE lab_results
  ADD CONSTRAINT lab_results_approver_differs CHECK (approved_by <> entered_by),
  ADD CONSTRAINT lab_results_approval_complete
    CHECK ((approved_by IS NULL) = (approved_at IS NULL));

-- Money
ALTER TABLE invoices
  ADD CONSTRAINT invoices_discount_not_negative CHECK (discount_paisa >= 0);

ALTER TABLE invoice_items
  ADD CONSTRAINT invoice_items_amount_not_negative CHECK (amount_paisa >= 0);

ALTER TABLE payments
  ADD CONSTRAINT payments_amount_positive CHECK (amount_paisa > 0);

-- Append-only tables
CREATE FUNCTION reject_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows cannot be changed or deleted', TG_TABLE_NAME
    USING ERRCODE = 'restrict_violation';
END;
$$;

CREATE TRIGGER audit_logs_append_only
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE TRIGGER payments_append_only
  BEFORE UPDATE OR DELETE ON payments
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE TRIGGER lab_events_append_only
  BEFORE UPDATE OR DELETE ON lab_events
  FOR EACH ROW EXECUTE FUNCTION reject_change();

-- A lab result can be approved once. Nothing else about it ever changes.
CREATE TRIGGER lab_results_no_delete
  BEFORE DELETE ON lab_results
  FOR EACH ROW EXECUTE FUNCTION reject_change();

CREATE TRIGGER lab_results_only_approval
  BEFORE UPDATE ON lab_results
  FOR EACH ROW
  WHEN (
    OLD.approved_by IS NOT NULL
    OR (NEW.id, NEW.item_id, NEW.version, NEW."values", NEW.entered_by, NEW.correction_reason, NEW.created_at)
       IS DISTINCT FROM
       (OLD.id, OLD.item_id, OLD.version, OLD."values", OLD.entered_by, OLD.correction_reason, OLD.created_at)
  )
  EXECUTE FUNCTION reject_change();

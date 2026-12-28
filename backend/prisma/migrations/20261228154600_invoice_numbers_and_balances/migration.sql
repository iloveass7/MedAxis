-- A short number that staff and patients can read out, such as INV-9001.
CREATE SEQUENCE invoice_number_seq START 9001;
ALTER TABLE "invoices" ADD COLUMN "number" TEXT;
UPDATE "invoices" SET "number" = 'INV-' || nextval('invoice_number_seq');
ALTER TABLE "invoices" ALTER COLUMN "number" SET NOT NULL;
CREATE UNIQUE INDEX "invoices_number_key" ON "invoices"("number");

-- The one place where balances are worked out. Nothing stores a balance, so it cannot go stale.
CREATE VIEW invoice_balances AS
SELECT
  b.invoice_id,
  b.gross,
  b.paid,
  b.total,
  greatest(b.total - b.paid, 0) AS due,
  greatest(b.paid - b.total, 0) AS refund_due
FROM (
  SELECT
    i.id AS invoice_id,
    lines.gross,
    money.paid,
    -- Nothing is owed for a void invoice, or once every appointment on it is cancelled.
    CASE
      WHEN i.status = 'VOID' OR lines.all_cancelled THEN 0
      ELSE greatest(lines.gross - i.discount_paisa, 0)
    END AS total
  FROM invoices i
  CROSS JOIN LATERAL (
    SELECT
      coalesce(sum(item.amount_paisa), 0) AS gross,
      coalesce(bool_and(coalesce(a.status = 'CANCELLED', false)), false) AS all_cancelled
    FROM invoice_items item
    LEFT JOIN appointments a ON a.id = item.appointment_id
    WHERE item.invoice_id = i.id
  ) AS lines
  CROSS JOIN LATERAL (
    SELECT coalesce(sum(CASE p.type WHEN 'PAYMENT' THEN p.amount_paisa ELSE -p.amount_paisa END), 0) AS paid
    FROM payments p
    WHERE p.invoice_id = i.id
  ) AS money
) AS b;

-- Prisma sends times without a zone and expects the database to read them as UTC. On a server
-- set to another zone, every saved time would be wrong by the difference.
-- Set on the database, not the connection, because connection poolers ignore such options.
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET timezone TO ''UTC''', current_database());
END;
$$;

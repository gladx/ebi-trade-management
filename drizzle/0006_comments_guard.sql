-- Comments are taken back with deleted_at, never removed: the log refers to them.
CREATE TRIGGER comments_no_delete BEFORE DELETE ON comments
BEGIN
  SELECT RAISE(ABORT, 'comments are soft-deleted only');
END;

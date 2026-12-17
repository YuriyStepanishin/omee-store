ALTER TABLE categories ADD COLUMN section text
  CHECK (section IN ('hair', 'body', 'accessories'));

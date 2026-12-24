-- Owner is a single distinct role. '*' must never be a grantable admin
-- permission that makes a manager owner-equivalent.
DELETE FROM admin_permissions WHERE permission = '*';

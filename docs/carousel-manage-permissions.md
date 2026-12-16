# Carousel manage write permissions

Production PATCH requests returned PostgreSQL 42501 because authenticated
users may update only description and tags on public.media. Carousel order,
cover storage path and thumbnail path are intentionally restricted columns.

The manage API now uses the existing server-only Supabase admin client
only after verifying the session, loading the authenticated owner's carousel,
and validating the requested list as a subset/permutation of existing items.
The write is still filtered by post ID, verified owner ID, carousel type,
and the exact original JSONB array. No role grants or RLS policies are changed.

Verification: production logs confirmed 42501; a read-only database privilege
query confirmed authenticated cannot update carousel_items/storage_path/
thumbnail_path and service_role can update all three.

Deployment smoke tests (authenticated owner): reorder with and without changing
the cover, refresh the public carousel and reopen Manage Uploads to confirm
persistence, remove an item while retaining two or more, verify the post ID
and engagement are unchanged, and verify stale edits and non-owner writes are
rejected. A production write test has not been performed.

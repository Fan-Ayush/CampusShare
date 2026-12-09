/*
# Tighten CampusShare database privileges

1. Purpose
- Remove broad inherited table privileges from the public and authenticated roles.
- Preserve only the exact read/write operations required by the CampusShare experience.
- Keep profile-rating aggregation available to the trusted backend without exposing a public SECURITY DEFINER RPC.

2. Security changes
- Catalog tables remain publicly readable but are not writable by browser roles.
- Profiles and resources remain publicly readable where their row policies allow it, while user writes are limited to owner-owned columns.
- Individual profile ratings remain non-readable and writable only through a user's own rating row.
- Reports remain readable and editable only by their reporter while pending.
- The aggregate rating function is callable only by `service_role`, which is appropriate for the FastAPI/admin server path.

3. Important notes
- No records are changed or deleted.
- Existing Row Level Security policies remain in place.
- The previous schema migration is intentionally reused so this privilege correction is safe to replay.
*/

REVOKE ALL ON TABLE public.colleges, public.branches, public.subjects, public.profiles, public.resources, public.profile_ratings, public.reports FROM anon, authenticated;

GRANT SELECT ON public.colleges, public.branches, public.subjects TO anon, authenticated;
GRANT SELECT ON public.profiles, public.resources TO anon, authenticated;

GRANT INSERT (display_name, username, account_type, college_name, college_id, branch_name, branch_id, semester, bio, profile_picture) ON public.profiles TO authenticated;
GRANT UPDATE (display_name, username, college_name, college_id, branch_name, branch_id, semester, bio, profile_picture) ON public.profiles TO authenticated;
GRANT DELETE ON public.profiles TO authenticated;

GRANT INSERT (title, description, subject, subject_id, college_name, college_id, branch_name, branch_id, semester, resource_type, file_path, external_url, is_public) ON public.resources TO authenticated;
GRANT UPDATE (title, description, subject, subject_id, college_name, college_id, branch_name, branch_id, semester, resource_type, file_path, external_url, is_public) ON public.resources TO authenticated;
GRANT DELETE ON public.resources TO authenticated;

GRANT INSERT (profile_id, rating) ON public.profile_ratings TO authenticated;
GRANT UPDATE (rating) ON public.profile_ratings TO authenticated;
GRANT DELETE ON public.profile_ratings TO authenticated;

GRANT INSERT (target_type, target_id, reason, description) ON public.reports TO authenticated;
GRANT SELECT (id, reporter_id, target_type, target_id, reason, description, status, created_at, updated_at) ON public.reports TO authenticated;
GRANT UPDATE (reason, description) ON public.reports TO authenticated;
GRANT DELETE ON public.reports TO authenticated;

REVOKE EXECUTE ON FUNCTION public.get_profile_average(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_profile_average(uuid) TO service_role;

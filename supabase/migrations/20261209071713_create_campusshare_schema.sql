/*
# Create the CampusShare academic resource database

1. Purpose
- Establish the first production-ready database foundation for CampusShare.
- Use Supabase Auth as the identity source; no custom password or user table is created.
- Keep the schema ready for multiple colleges while still allowing the registration form to accept manually entered college and branch names.

2. New Tables
- `profiles`
  - Public academic identity for each authenticated student or teacher.
  - Stores display name, unique username, account type, college and branch details, optional semester, bio, and profile picture path.
- `colleges`
  - Future-ready catalog of colleges managed by trusted server-side administration.
- `branches`
  - Academic branches linked to a college.
- `subjects`
  - Academic subjects optionally linked to a branch.
- `resources`
  - Metadata for uploaded files and external educational links.
  - Files are referenced by storage path; raw file contents are not stored in PostgreSQL.
  - Includes moderation and visibility fields that are not writable by normal users.
- `profile_ratings`
  - One private 1-to-10 rating per authenticated user and profile.
  - Individual ratings are never exposed through table reads.
- `reports`
  - User-submitted reports for profiles or resources with a server-managed review status.

3. Security
- Enable Row Level Security on every table.
- Public visitors can read only public profile/catalog/resource data.
- Authenticated users can create and manage only their own profiles, resources, ratings, and reports.
- Ownership columns default from `auth.uid()` and are not client-writable.
- Moderation, review, ownership, and timestamp columns are protected with column-level grants.
- A secure aggregate function exposes only a profile's average rating, never rating rows or reviewer identities.
- Create a private storage bucket for resource files with per-user folder policies.

4. Integrity and indexing
- Add foreign keys, uniqueness constraints, validation checks, and indexes for search/filter fields.
- Enforce student semester requirements and teacher semester absence.
- Enforce safe external URL formats and supported file extensions at the database boundary.
- Add an updated timestamp trigger for mutable records.

5. Important notes
- Admin accounts are not creatable through public registration. Admin authorization should be assigned and checked by the trusted backend using immutable server-side authorization metadata.
- The frontend can use the existing FastAPI service layer, while this schema is ready for a trusted backend or direct Supabase data access.
- No sample users, resources, ratings, or statistics are inserted.
*/

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.colleges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  college_name text NOT NULL CHECK (char_length(trim(college_name)) BETWEEN 2 AND 160),
  location text CHECK (location IS NULL OR char_length(trim(location)) <= 160),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS colleges_name_lower_key
  ON public.colleges (lower(trim(college_name)));

CREATE TABLE IF NOT EXISTS public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  college_id uuid REFERENCES public.colleges(id) ON DELETE CASCADE,
  branch_name text NOT NULL CHECK (char_length(trim(branch_name)) BETWEEN 2 AND 160),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS branches_college_name_lower_key
  ON public.branches (college_id, lower(trim(branch_name)));

CREATE TABLE IF NOT EXISTS public.subjects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  subject_name text NOT NULL CHECK (char_length(trim(subject_name)) BETWEEN 2 AND 160),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS subjects_branch_name_lower_key
  ON public.subjects (branch_id, lower(trim(subject_name)));

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  display_name text NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 120),
  username text NOT NULL CHECK (username ~ '^[A-Za-z0-9_]{3,32}$'),
  account_type text NOT NULL CHECK (account_type IN ('Student', 'Teacher')),
  college_name text NOT NULL CHECK (char_length(trim(college_name)) BETWEEN 2 AND 160),
  college_id uuid REFERENCES public.colleges(id) ON DELETE SET NULL,
  branch_name text NOT NULL CHECK (char_length(trim(branch_name)) BETWEEN 2 AND 160),
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  semester text CHECK (semester IS NULL OR char_length(trim(semester)) BETWEEN 1 AND 40),
  bio text CHECK (bio IS NULL OR char_length(bio) <= 1200),
  profile_picture text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_student_semester_check CHECK (
    (account_type = 'Student' AND semester IS NOT NULL AND char_length(trim(semester)) > 0)
    OR (account_type = 'Teacher' AND semester IS NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS profiles_username_lower_key
  ON public.profiles (lower(username));
CREATE INDEX IF NOT EXISTS profiles_account_type_idx ON public.profiles (account_type);
CREATE INDEX IF NOT EXISTS profiles_college_idx ON public.profiles (college_id);
CREATE INDEX IF NOT EXISTS profiles_branch_idx ON public.profiles (branch_id);

CREATE TABLE IF NOT EXISTS public.resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  uploader_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(trim(title)) BETWEEN 2 AND 180),
  description text CHECK (description IS NULL OR char_length(description) <= 2500),
  subject text NOT NULL CHECK (char_length(trim(subject)) BETWEEN 2 AND 160),
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  college_name text NOT NULL CHECK (char_length(trim(college_name)) BETWEEN 2 AND 160),
  college_id uuid REFERENCES public.colleges(id) ON DELETE SET NULL,
  branch_name text NOT NULL CHECK (char_length(trim(branch_name)) BETWEEN 2 AND 160),
  branch_id uuid REFERENCES public.branches(id) ON DELETE SET NULL,
  semester text CHECK (semester IS NULL OR char_length(trim(semester)) BETWEEN 1 AND 40),
  resource_type text NOT NULL CHECK (resource_type IN ('Notes', 'PDFs', 'Presentations', 'Assignments', 'Question Papers', 'Reference Materials', 'YouTube Links', 'Educational Website Links')),
  file_path text CHECK (file_path IS NULL OR file_path ~* '\\.(pdf|ppt|pptx|doc|docx)$'),
  external_url text CHECK (external_url IS NULL OR external_url ~* '^https?://'),
  is_public boolean NOT NULL DEFAULT true,
  moderation_status text NOT NULL DEFAULT 'published' CHECK (moderation_status IN ('published', 'hidden', 'removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT resources_source_check CHECK (
    (resource_type IN ('YouTube Links', 'Educational Website Links') AND external_url IS NOT NULL AND file_path IS NULL)
    OR (resource_type NOT IN ('YouTube Links', 'Educational Website Links') AND (file_path IS NOT NULL OR external_url IS NOT NULL))
  )
);

CREATE INDEX IF NOT EXISTS resources_created_at_idx ON public.resources (created_at DESC);
CREATE INDEX IF NOT EXISTS resources_type_idx ON public.resources (resource_type);
CREATE INDEX IF NOT EXISTS resources_subject_idx ON public.resources (lower(subject));
CREATE INDEX IF NOT EXISTS resources_college_idx ON public.resources (college_id);
CREATE INDEX IF NOT EXISTS resources_branch_idx ON public.resources (branch_id);
CREATE INDEX IF NOT EXISTS resources_uploader_idx ON public.resources (uploader_id);
CREATE INDEX IF NOT EXISTS resources_public_status_idx ON public.resources (is_public, moderation_status);

CREATE TABLE IF NOT EXISTS public.profile_ratings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rated_by uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 10),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profile_ratings_one_per_user UNIQUE (profile_id, rated_by),
  CONSTRAINT profile_ratings_not_self CHECK (profile_id <> rated_by)
);

CREATE INDEX IF NOT EXISTS profile_ratings_profile_idx ON public.profile_ratings (profile_id);

CREATE TABLE IF NOT EXISTS public.reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  target_type text NOT NULL CHECK (target_type IN ('profile', 'resource')),
  target_id uuid NOT NULL,
  reason text NOT NULL CHECK (char_length(trim(reason)) BETWEEN 2 AND 120),
  description text CHECK (description IS NULL OR char_length(description) <= 1200),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'reviewed', 'dismissed')),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  action_notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS reports_status_idx ON public.reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS reports_target_idx ON public.reports (target_type, target_id);
CREATE INDEX IF NOT EXISTS reports_reporter_idx ON public.reports (reporter_id);

DROP TRIGGER IF EXISTS colleges_set_updated_at ON public.colleges;
CREATE TRIGGER colleges_set_updated_at BEFORE UPDATE ON public.colleges FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS branches_set_updated_at ON public.branches;
CREATE TRIGGER branches_set_updated_at BEFORE UPDATE ON public.branches FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS subjects_set_updated_at ON public.subjects;
CREATE TRIGGER subjects_set_updated_at BEFORE UPDATE ON public.subjects FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS profiles_set_updated_at ON public.profiles;
CREATE TRIGGER profiles_set_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS resources_set_updated_at ON public.resources;
CREATE TRIGGER resources_set_updated_at BEFORE UPDATE ON public.resources FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS profile_ratings_set_updated_at ON public.profile_ratings;
CREATE TRIGGER profile_ratings_set_updated_at BEFORE UPDATE ON public.profile_ratings FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
DROP TRIGGER IF EXISTS reports_set_updated_at ON public.reports;
CREATE TRIGGER reports_set_updated_at BEFORE UPDATE ON public.reports FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.colleges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profile_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

GRANT SELECT ON public.colleges, public.branches, public.subjects TO anon, authenticated;
GRANT SELECT ON public.profiles TO anon, authenticated;
GRANT SELECT ON public.resources TO anon, authenticated;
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
GRANT SELECT, INSERT, UPDATE, DELETE ON public.colleges, public.branches, public.subjects, public.profiles, public.resources, public.profile_ratings, public.reports TO service_role;

DROP POLICY IF EXISTS "Anyone can read active colleges" ON public.colleges;
CREATE POLICY "Anyone can read active colleges" ON public.colleges FOR SELECT TO anon, authenticated USING (is_active = true);
DROP POLICY IF EXISTS "No public college inserts" ON public.colleges;
CREATE POLICY "No public college inserts" ON public.colleges FOR INSERT TO anon, authenticated WITH CHECK (false);
DROP POLICY IF EXISTS "No public college updates" ON public.colleges;
CREATE POLICY "No public college updates" ON public.colleges FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "No public college deletes" ON public.colleges;
CREATE POLICY "No public college deletes" ON public.colleges FOR DELETE TO anon, authenticated USING (false);

DROP POLICY IF EXISTS "Anyone can read active branches" ON public.branches;
CREATE POLICY "Anyone can read active branches" ON public.branches FOR SELECT TO anon, authenticated USING (is_active = true);
DROP POLICY IF EXISTS "No public branch inserts" ON public.branches;
CREATE POLICY "No public branch inserts" ON public.branches FOR INSERT TO anon, authenticated WITH CHECK (false);
DROP POLICY IF EXISTS "No public branch updates" ON public.branches;
CREATE POLICY "No public branch updates" ON public.branches FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "No public branch deletes" ON public.branches;
CREATE POLICY "No public branch deletes" ON public.branches FOR DELETE TO anon, authenticated USING (false);

DROP POLICY IF EXISTS "Anyone can read active subjects" ON public.subjects;
CREATE POLICY "Anyone can read active subjects" ON public.subjects FOR SELECT TO anon, authenticated USING (is_active = true);
DROP POLICY IF EXISTS "No public subject inserts" ON public.subjects;
CREATE POLICY "No public subject inserts" ON public.subjects FOR INSERT TO anon, authenticated WITH CHECK (false);
DROP POLICY IF EXISTS "No public subject updates" ON public.subjects;
CREATE POLICY "No public subject updates" ON public.subjects FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "No public subject deletes" ON public.subjects;
CREATE POLICY "No public subject deletes" ON public.subjects FOR DELETE TO anon, authenticated USING (false);

DROP POLICY IF EXISTS "Anyone can read public profiles" ON public.profiles;
CREATE POLICY "Anyone can read public profiles" ON public.profiles FOR SELECT TO anon, authenticated USING (true);
DROP POLICY IF EXISTS "Users can create own profile" ON public.profiles;
CREATE POLICY "Users can create own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);
DROP POLICY IF EXISTS "Users can delete own profile" ON public.profiles;
CREATE POLICY "Users can delete own profile" ON public.profiles FOR DELETE TO authenticated USING (auth.uid() = id);

DROP POLICY IF EXISTS "Anyone can read published resources" ON public.resources;
CREATE POLICY "Anyone can read published resources" ON public.resources FOR SELECT TO anon, authenticated USING (is_public = true AND moderation_status = 'published');
DROP POLICY IF EXISTS "Owners can read own resources" ON public.resources;
CREATE POLICY "Owners can read own resources" ON public.resources FOR SELECT TO authenticated USING (uploader_id = auth.uid());
DROP POLICY IF EXISTS "Users can create own resources" ON public.resources;
CREATE POLICY "Users can create own resources" ON public.resources FOR INSERT TO authenticated WITH CHECK (uploader_id = auth.uid());
DROP POLICY IF EXISTS "Users can update own resources" ON public.resources;
CREATE POLICY "Users can update own resources" ON public.resources FOR UPDATE TO authenticated USING (uploader_id = auth.uid()) WITH CHECK (uploader_id = auth.uid());
DROP POLICY IF EXISTS "Users can delete own resources" ON public.resources;
CREATE POLICY "Users can delete own resources" ON public.resources FOR DELETE TO authenticated USING (uploader_id = auth.uid());

DROP POLICY IF EXISTS "Ratings are never directly readable" ON public.profile_ratings;
CREATE POLICY "Ratings are never directly readable" ON public.profile_ratings FOR SELECT TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "Users can submit own profile ratings" ON public.profile_ratings;
CREATE POLICY "Users can submit own profile ratings" ON public.profile_ratings FOR INSERT TO authenticated WITH CHECK (rated_by = auth.uid() AND profile_id <> auth.uid());
DROP POLICY IF EXISTS "Users can update own profile ratings" ON public.profile_ratings;
CREATE POLICY "Users can update own profile ratings" ON public.profile_ratings FOR UPDATE TO authenticated USING (rated_by = auth.uid()) WITH CHECK (rated_by = auth.uid() AND profile_id <> auth.uid());
DROP POLICY IF EXISTS "Users can delete own profile ratings" ON public.profile_ratings;
CREATE POLICY "Users can delete own profile ratings" ON public.profile_ratings FOR DELETE TO authenticated USING (rated_by = auth.uid());

DROP POLICY IF EXISTS "Users can read own reports" ON public.reports;
CREATE POLICY "Users can read own reports" ON public.reports FOR SELECT TO authenticated USING (reporter_id = auth.uid());
DROP POLICY IF EXISTS "Users can create own reports" ON public.reports;
CREATE POLICY "Users can create own reports" ON public.reports FOR INSERT TO authenticated WITH CHECK (reporter_id = auth.uid());
DROP POLICY IF EXISTS "Users can edit pending own reports" ON public.reports;
CREATE POLICY "Users can edit pending own reports" ON public.reports FOR UPDATE TO authenticated USING (reporter_id = auth.uid() AND status = 'pending') WITH CHECK (reporter_id = auth.uid() AND status = 'pending');
DROP POLICY IF EXISTS "Users can delete pending own reports" ON public.reports;
CREATE POLICY "Users can delete pending own reports" ON public.reports FOR DELETE TO authenticated USING (reporter_id = auth.uid() AND status = 'pending');

CREATE OR REPLACE FUNCTION public.get_profile_average(p_profile_id uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT round(avg(rating)::numeric, 1)
  FROM public.profile_ratings
  WHERE profile_id = p_profile_id;
$$;

REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_profile_average(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_profile_average(uuid) TO anon, authenticated;

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'campusshare-resources',
  'campusshare-resources',
  false,
  26214400,
  ARRAY['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Users can read own resource files" ON storage.objects;
CREATE POLICY "Users can read own resource files" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'campusshare-resources' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Users can upload own resource files" ON storage.objects;
CREATE POLICY "Users can upload own resource files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'campusshare-resources' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Users can update own resource files" ON storage.objects;
CREATE POLICY "Users can update own resource files" ON storage.objects FOR UPDATE TO authenticated USING (bucket_id = 'campusshare-resources' AND (storage.foldername(name))[1] = auth.uid()::text) WITH CHECK (bucket_id = 'campusshare-resources' AND (storage.foldername(name))[1] = auth.uid()::text);
DROP POLICY IF EXISTS "Users can delete own resource files" ON storage.objects;
CREATE POLICY "Users can delete own resource files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'campusshare-resources' AND (storage.foldername(name))[1] = auth.uid()::text);

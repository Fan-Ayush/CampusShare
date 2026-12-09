# Project memory

## Product intent & audience

- CampusShare: academic resource-sharing platform for college students and teachers.
- Users create public profiles, upload educational materials, and browse/access study resources.
- Moderation exists (user reports, moderation fields), implying trust/safety is a product concern.

## Brand personality & voice

- Modern, trustworthy, academic-but-approachable; production-quality rather than prototype feel.

## Visual design & UX direction

- Built with Vite + React, Tailwind CSS, shadcn/ui components, Lucide React icons (per template; no extra UI/icon packages unless requested).

## Decisions, constraints & rationale

- Data layer: relational database with 7 tables — profiles, resources, file metadata, colleges, branches, subjects, ratings — plus reports/moderation fields.
- College/branch/subject catalogs added upfront as future-ready taxonomy for organizing resources.
- Security posture is strict:
  - Row-level security enabled on all tables; ownership checks enforced.
  - Public roles limited to intended privileges; broad default grants tightened after a security audit.
  - Ratings are private; only the average is exposed via a helper restricted to the trusted backend.
  - Resource files stored in a private bucket with allowed file types and size limits.
  - Security advisor reports zero findings.
- Search-friendly indexes and validation rules added at the schema level.
- Deliberately no seed/fake data (no placeholder users, resources, ratings, or stats).
- FastAPI backend service exists but is not yet connected to these tables for live app data.

## Open questions & assumptions

- Assumed roles distinction (student vs. teacher) matters for permissions/features — exact capability differences not yet defined.
- FastAPI-to-database connection is pending; auth flow and how backend identities map to RLS policies still unresolved.
- Upload specifics (exact allowed types, size limits, quota per user) not yet surfaced in UI requirements.
- Moderation workflow (who reviews reports, escalation) undefined.
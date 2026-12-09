-- Photo uploads: JPG and PNG only (presentation feedback). The app's file pickers
-- now offer just those two; this makes the storage buckets refuse anything else too,
-- so the rule holds even for an upload that doesn't come from the app.
-- (WebP was allowed before. The app always converted photos to JPG before uploading,
-- so no WebP files exist and nothing already uploaded is affected.)
-- Run once after 13_hazard_photos.sql: SQL Editor → New query → paste → Run.

update storage.buckets
set allowed_mime_types = array['image/jpeg', 'image/png']
where id in ('avatars', 'hazard-photos');

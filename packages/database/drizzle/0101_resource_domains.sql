-- #987: the web domains a connection resource answers on or names as its
-- own (a Vercel project's production domains, an app's seller website, a
-- Search Console property, a health check's URL), reported by discover and
-- used to suggest which resources of different sources belong to one
-- product. Nullable and without a default: existing rows keep working with
-- no domain until the next discovery reports one. Additive only; no row is
-- rewritten.
ALTER TABLE "connection_resources" ADD COLUMN "domains" text[];

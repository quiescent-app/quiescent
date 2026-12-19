# Netlify staging

> Archived Netlify setup. The API now runs on Vercel and shares `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` across S3 and SES. See [the API environment example](../apps/web/api/.env.example).

The web UI and Express API deploy together to the existing `quiescent-staging` Netlify project (`d7d71a7c-b89a-47a3-abee-5dda6f006c91`). The site URL is `https://quiescent-staging.netlify.app`. The repository root is the build base; `netlify.toml` defines the build, publish directory, function, and redirects.

The default build API URL remains staging. The `main` branch has an explicit production API URL override for the separate [production project](netlify-production.md). Both projects use Netlify's production deploy context; do not set a shared production-context API URL for both sites.

The function uses Netlify's `nft` dependency tracing to include native dependencies such as Sharp, and the adapter strips the `/.netlify/functions/api` prefix before Express routes requests. Terraform defaults `staging_web_origins` to the staging site URL; ensure any local tfvars do not override it with an empty list. If staging CORS was added manually, import that configuration into the existing Terraform state before applying: `terraform import 'aws_s3_bucket_cors_configuration.photos["staging"]' quiescent-photos-094525992854-staging` (use shell-appropriate quoting).

Connect `quiescent-app/quiescent` to the project and select `staging` as its production branch. Keep branch deploys and deploy previews disabled until they have distinct API origins and cookie policies. Merge deployment changes to `staging` before expecting an automatic deploy.

Set these Netlify environment variables in the production deploy context with **Functions** scope: `DATABASE_URL` (isolated Neon staging connection), `JWT_SECRET` (new random secret of at least 32 bytes), `WEB_ORIGIN` (`https://quiescent-staging.netlify.app`), `API_BASE_PATH` (`/api`), `AWS_REGION` (`us-east-2`), `S3_PHOTO_BUCKET` (`quiescent-photos-094525992854-staging`). The public `VITE_API_BASE_URL` is already set in `netlify.toml` for the build.

Create the Neon staging database and apply the committed Drizzle migrations using `pnpm --filter @quiescent/api db:migrate` with its `DATABASE_URL` set locally. Do this before the first deploy. The staging S3 bucket already exists; update its CORS with `staging_web_origins = ["https://quiescent-staging.netlify.app"]` through the existing Terraform state after inspecting the plan. Do not create a second bucket.

Validate with `pnpm -r --if-present lint`, `pnpm --filter @quiescent/api test`, and `netlify build --filter @quiescent/web`. After the first deploy, check direct page navigation, API 404 responses, login and refresh after reload, logout, article operations, and photo upload/read/delete. Roll back application failures by publishing the prior successful Netlify deploy; database migrations need a separate forward fix.

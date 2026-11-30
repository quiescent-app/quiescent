# Netlify staging

The web UI and Express API deploy together to the existing `quiescent-staging` Netlify project (`d7d71a7c-b89a-47a3-abee-5dda6f006c91`). The site URL is `https://quiescent-staging.netlify.app`. The repository root is the build base; `netlify.toml` defines the build, publish directory, function, and redirects.

Connect `quiescent-app/quiescent` to the project and select `staging` as its production branch. Keep branch deploys and deploy previews disabled until they have distinct API origins and cookie policies. Merge deployment changes to `staging` before expecting an automatic deploy.

Set these Netlify environment variables in the production deploy context with **Functions** scope: `DATABASE_URL` (isolated Neon staging connection), `JWT_SECRET` (new random secret of at least 32 bytes), `WEB_ORIGIN` (`https://quiescent-staging.netlify.app`), `API_BASE_PATH` (`/api`), `AWS_REGION` (`us-east-2`), `S3_PHOTO_BUCKET` (`quiescent-photos-094525992854-staging`), and `S3_ACCESS_KEY_ID`/`S3_SECRET_ACCESS_KEY` (staging-only AWS credentials authorized for that bucket). Set `S3_SESSION_TOKEN` too if using temporary credentials. The public `VITE_API_BASE_URL` is already set in `netlify.toml` for the build.

Create the Neon staging database and apply the committed Drizzle migrations using `pnpm --filter @quiescent/api db:migrate` with its `DATABASE_URL` set locally. Do this before the first deploy. The staging S3 bucket already exists; update its CORS with `staging_web_origins = ["https://quiescent-staging.netlify.app"]` through the existing Terraform state after inspecting the plan. Do not create a second bucket.

Validate with `pnpm -r --if-present lint`, `pnpm --filter @quiescent/api test`, and `netlify build --filter @quiescent/web`. After the first deploy, check direct page navigation, API 404 responses, login and refresh after reload, logout, article operations, and photo upload/read/delete. Roll back application failures by publishing the prior successful Netlify deploy; database migrations need a separate forward fix.

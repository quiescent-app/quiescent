# Netlify production with Cloudflare DNS

The production web UI and Express API run together at `https://quiescent.app`, with API routes under `/api`. Use a separate Netlify project connected to `quiescent-app/quiescent`, with `main` as its production branch. Staging continues to use its own project and `staging` branch. The Chrome extension release is separate.

Repository configuration prepares the deployment; it does not create cloud resources, apply migrations, change DNS, or publish a site. Complete the steps below when ready to release.

## Netlify configuration

Create the production project with automatic publishing stopped until setup is complete. Use the repository root as the build base and the checked-in `netlify.toml` for build, publish, function, and redirect settings. Disable branch deploys and deploy previews. The `main` branch override sets `VITE_API_BASE_URL=https://quiescent.app/api`; the default remains the staging API URL. Both projects use Netlify's production deploy context.

Set these variables on the production project in the **production deploy context**, with **Functions** scope. Local `.env` files are ignored by Git and are not uploaded as Netlify environment configuration. Copy your configured production values through Netlify's environment variable controls; never commit them.

| Variable | Production value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Isolated production Neon connection string |
| `JWT_SECRET` | Production-only random secret containing at least 32 bytes |
| `WEB_ORIGIN` | `https://quiescent.app` |
| `API_BASE_PATH` | `/api` |
| `AWS_REGION` | `us-east-2` |
| `SES_FROM_EMAIL` | `noreply@quiescent.app` |
| `S3_PHOTO_BUCKET` | Existing `photo_bucket_names.production` Terraform output |
| `S3_ACCESS_KEY_ID` | Dedicated production AWS identity's access key |
| `S3_SECRET_ACCESS_KEY` | Corresponding secret access key |
| `S3_SESSION_TOKEN` | Required only for temporary AWS credentials; renew before expiry |

`VITE_API_BASE_URL` is public build configuration already supplied by `netlify.toml`. Do not expose database or AWS secrets through `VITE_` variables. Netlify's `nft` bundler and native dependency settings are shared with staging.

## Transactional email

The production API user `quiescent-prod-user` in AWS account `094525992854`
has the inline policy [quiescent-ses-production](../iam/quiescent-ses-production.json).
It grants `ses:SendEmail` from `noreply@quiescent.app` using the verified
`quiescent.app` identity in `us-east-2`. This inline policy is managed outside
the root Terraform state. Changes to the shared production user's credentials
affect both photo and email permissions.

The API passes the same server-only credentials to both SDK clients. For local
testing, omit both key variables to use an authorized AWS profile. Staging and
development require their own authorized sender. Keep production credentials
out of both. Only use an HTTPS `WEB_ORIGIN` in production.

Before deploying the API, apply the journaled `0003_password-reset.sql`
migration. Verify the host serves the SPA at /forgot-password and /reset-password.
Request a reset for a controlled account, open the newest link within 15 minutes,
and confirm the previous password and used link fail. The API limits requests
to 3 per email and 20 per client IP per 15 minutes across instances. Check that
the hosting adapter supplies the client address through the request socket.
Delivery errors are logged without the recipient or link. Requests return the
same response for unknown addresses, throttling, and delivery failures.

To check access without sending mail, include the requested region so the
simulator can evaluate organization controls. Expect `allowed` for the sender
below and a denial if you substitute another address.

```bash
aws iam simulate-principal-policy \
  --policy-source-arn arn:aws:iam::094525992854:user/quiescent-prod-user \
  --action-names ses:SendEmail \
  --resource-arns arn:aws:ses:us-east-2:094525992854:identity/quiescent.app \
  --context-entries \
    ContextKeyName=ses:FromAddress,ContextKeyValues=noreply@quiescent.app,ContextKeyType=string \
    ContextKeyName=aws:RequestedRegion,ContextKeyValues=us-east-2,ContextKeyType=string \
  --query 'EvaluationResults[0].EvalDecision'
```

## Database and photo storage

Create an empty, isolated production Neon database; do not copy staging data. Review the committed SQL in `apps/web/api/drizzle/` and apply it once with `pnpm --filter @quiescent/api db:migrate`, using the production `DATABASE_URL` in the command environment. The migration command loads the API package's local `.env` as a fallback, so confirm the target database first. Future schema changes need reviewed, committed migrations; do not generate or run them automatically during Netlify builds.

Reuse the existing production photo bucket and Terraform state. Inspect `terraform output photo_bucket_names` and `terraform output photo_service_policy_arns`. Attach only the production photo-service policy to the dedicated production AWS identity.

The production CORS default is `production_web_origins = ["https://quiescent.app"]`. Check any local `.tfvars`, auto tfvars, or `TF_VAR_production_web_origins` overrides; an empty list overrides this default and disables the production CORS resource. Keep the staging origin intact. Run `terraform validate`, then inspect `terraform plan` against the existing state before applying. The intended infrastructure change is production bucket CORS; stop and reconcile unexpected changes or bucket replacements. If CORS already exists outside Terraform, import it into the existing state before applying.

## Cloudflare DNS and HTTPS

Keep the existing Cloudflare nameservers. Add `quiescent.app` to the production Netlify project's domains, select it as primary, and ensure `www.quiescent.app` is also attached and redirects to the primary domain. Check Netlify's pending DNS verification instructions before creating records.

For the standard Netlify network, configure these Cloudflare records with **DNS only** (gray cloud) and automatic TTL:

| Name | Type | Target |
| --- | --- | --- |
| `@` | CNAME, flattened at the apex | `apex-loadbalancer.netlify.com` |
| `www` | CNAME | The production project's assigned `<site-name>.netlify.app` hostname |

Replace conflicting web A, AAAA, or CNAME records for these names, preserving unrelated records such as MX and email verification TXT records. Add any ownership verification record requested by Netlify. Cloudflare provides DNS only; Netlify handles HTTPS and delivery. Follow [Netlify's external DNS instructions](https://docs.netlify.com/manage/domains/configure-domains/configure-external-dns/) and [Cloudflare's apex record instructions](https://developers.cloudflare.com/dns/manage-dns-records/how-to/create-zone-apex/).

Wait for DNS verification and a valid Netlify-managed certificate covering both hostnames before announcing the site. Verify HTTPS and the `www` redirect; `.app` browsers require HTTPS. Keep the exact application origin as `https://quiescent.app` in auth and S3 configuration.

## Release checks and rollback

Before the PR, run `make lint`, `make test`, and `make build`. Validate Netlify builds for `staging` and `main` using their respective branch configuration and verify the resulting browser API URLs. API tests initialize PGlite from exported schema, so they do not prove migration history; verify the committed migrations against a fresh test database separately before initializing production.

After setup and merging the PR to `main`, resume publishing and deploy the selected commit. Check:

- HTTPS on both hostnames and `www` redirecting to the apex.
- Direct SPA page navigation and JSON 404 responses for unknown `/api` routes.
- Sign-up, login, refresh after reload, and logout; refresh cookies must be Secure and HttpOnly.
- Article operations and photo upload, read, and delete using production storage.
- Staging still calls its own API and storage.

Record the commit and Netlify deploy ID. For later application failures, publish the prior successful production deploy. The first release has no prior successful application to restore; stop publishing while fixing it. Database migrations require a separate reviewed forward fix; restoring an application deploy does not revert the database.

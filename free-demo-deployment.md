# Free demo deployment

This is a low-cost prototype path, not a production hosting recommendation:

- **Vercel Hobby** hosts the Next.js frontend.
- **Render Free** hosts one FastAPI web service. Its free web service sleeps after 15 minutes without traffic, takes about a minute to wake, has an ephemeral filesystem, and has limited monthly instance hours.
- **Supabase Free** supplies PostgreSQL, Auth, and private object storage. Free projects may pause after inactivity and have database/storage quotas.
- **Qdrant Cloud Free** supplies a small remote vector database.
- **Groq** is the suggested hosted chat API; **Gemini Embeddings** replaces local Nomic for cloud indexing and search. Provider quotas, model access, prices, and availability can change. Do not enable billing if the requirement is strictly $0; only proceed if the provider dashboard confirms your intended use is free.

Do not upload private, confidential, or copyrighted material to this demo. Uploaded files are stored in Supabase; document passages are sent to the configured embedding and chat providers. Free tiers can sleep, pause, impose quotas, or remove data. This deployment is not suitable for sensitive data or guaranteed availability. The existing local Qwen/Nomic collection and files are not copied; the cloud database and vector collection start empty.

## 1. Prepare Supabase

1. Create a Supabase project on its Free plan and enable email/password authentication.
2. Create a **private** Storage bucket named `nexus-documents`.
3. Use the project's SQL editor as the database administrator to run [`backend/migrations/postgres_roles.sql`](../backend/migrations/postgres_roles.sql). Set strong passwords for `nexus_migrator`, `nexus_runtime`, and `nexus_worker` out of band.
4. From the backend environment, run Alembic against the new database using the `nexus_migrator` connection with TLS:

   ```powershell
   cd backend
   $env:MIGRATIONS_DATABASE_URL = "postgresql+asyncpg://nexus_migrator:<URL-encoded-password>@<database-host>:5432/postgres?sslmode=require"
   .\venv\Scripts\alembic.exe upgrade head
   Remove-Item Env:MIGRATIONS_DATABASE_URL
   ```

   Use the connection details appropriate for your Supabase project's networking. Never paste passwords or connection strings into chat or commit them.
5. Run [`backend/migrations/postgres_runtime_grants.sql`](../backend/migrations/postgres_runtime_grants.sql) as the database administrator. Run [`backend/tests/postgres_rls.sql`](../backend/tests/postgres_rls.sql) using the `nexus_runtime` role against this new database.

Keep the three database roles separate. The Render API needs a TLS-enabled `nexus_runtime` URL as `DATABASE_URL` and a TLS-enabled `nexus_worker` URL as `INGESTION_WORKER_DATABASE_URL`. Do not give the app a database-owner, superuser, or `BYPASSRLS` account.

## 2. Create cloud model and vector credentials

1. Create a small free Qdrant Cloud cluster and copy its HTTPS URL and API key.
2. Create a Groq API key and a Google AI Studio API key. Check that the selected Groq model and Gemini embedding requests are available without paid billing on your accounts. If either requires billing, stop rather than enabling charges.
3. Do not add these secrets to source files, screenshots, or chat messages.

The initial Blueprint uses Groq's OpenAI-compatible API with `openai/gpt-oss-20b`, and Gemini's `gemini-embedding-001` model with 768-dimensional vectors. Gemini features such as image/video frame description and evidence-claim comparison use `GEMINI_MODEL` and the same Gemini API key. Groq handles grounded text answers. If you change the embedding provider or dimension, use a new Qdrant collection and re-upload/reindex documents; vectors from local Nomic are not compatible.

## 3. Deploy the API on Render

1. Push the project to a GitHub repository without `.env` files, local databases, uploaded files, or Qdrant storage.
2. In Render, create a **Blueprint** from that repository and select [`render.yaml`](../render.yaml). Keep the API on the Free plan.
3. Fill every prompted `sync: false` API variable using the Supabase, Qdrant, and model credentials from the prior steps. Use:
   - `DATABASE_URL`: `nexus_runtime` PostgreSQL connection with TLS.
   - `INGESTION_WORKER_DATABASE_URL`: `nexus_worker` PostgreSQL connection with TLS.
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: backend-only values.
   - `QDRANT_URL` and `QDRANT_API_KEY`.
   - `GROQ_API_KEY`, `GEMINI_API_KEY`, and a unique `SECRET_KEY` of at least 32 characters.
   - Temporary HTTPS placeholders for `FRONTEND_URL` and `CORS_ALLOWED_ORIGINS`; replace them after creating the frontend.
4. The Blueprint sets `INGESTION_WORKER_IN_API=true`. This runs the durable worker inside the API service while it is awake, using the separate `nexus_worker` database role. Do not also launch another worker unless you intentionally want multiple workers.
5. Confirm the Render API's `/health` endpoint responds successfully before continuing.

## 4. Deploy the frontend on Vercel

1. Import the same GitHub repository in Vercel and set the project **Root Directory** to `frontend`.
2. Set these environment variables for the production deployment:
   - `NEXT_PUBLIC_API_URL`: the Render API HTTPS URL.
   - `NEXT_PUBLIC_AUTH_MODE`: `supabase`.
   - `NEXT_PUBLIC_SUPABASE_URL`: the Supabase project URL.
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`: the Supabase publishable/anon key only.
3. Deploy, then copy the Vercel HTTPS URL.
4. Update the Render API's `FRONTEND_URL` and `CORS_ALLOWED_ORIGINS` to that exact URL, then redeploy the API.
5. In Supabase Auth URL Configuration, set the Vercel URL as the site URL and add `<Vercel URL>/reset-password` to allowed redirect URLs.

Never put `SUPABASE_SERVICE_ROLE_KEY`, database credentials, model API keys, or `SECRET_KEY` in any `NEXT_PUBLIC_` variable.

## 5. Smoke-test with non-sensitive data

Create a test account, upload a small public or synthetic PDF, wait until ingestion reports **Ready**, ask one short question, and verify its citation against the source. Also test sign-out/sign-in and that a second account cannot see the first account's documents. The Render API may take a minute to wake after inactivity; Supabase may need to be resumed if its free project has paused.

Do not treat a successful demo deployment as a production/security sign-off. Review the remaining [production-readiness gates](./production-readiness.md) before sharing it with real research users.

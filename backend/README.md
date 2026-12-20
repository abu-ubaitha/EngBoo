# EngBoo Recommendation API

The API reads game attempts from Supabase using the caller's access token, then applies a transparent rule-based recommendation baseline. It does not use a trained machine-learning model and does not need a Supabase service-role key.

## Supabase setup

1. In Supabase Dashboard, enable anonymous sign-ins under Authentication settings. The frontend uses an anonymous Supabase session for attempt storage and API requests.
2. Run [`../supabase/migrations/20261219000000_game_attempts.sql`](../supabase/migrations/20261219000000_game_attempts.sql) in the Supabase SQL Editor. It creates the append-only `game_attempts` table, derives skill and accuracy, enforces unique attempt IDs, and enables row-level security.
3. Keep the existing `leaderboard` table unchanged. The new history table is required because the leaderboard stores only a best score, not each attempt.

The frontend inserts only the attempt fields it owns. Supabase assigns `user_id` from the authenticated JWT, and RLS restricts reads and writes to that Supabase auth identity. Configure the API with the project URL and public anon key only; never put a service-role key in the browser or API environment for this design.

## Run locally

Requires Python 3.10 or newer. From this directory, create and activate a virtual environment, then install the development dependencies:

```powershell
py -m venv .venv
.venv\Scripts\Activate.ps1
py -m pip install -r requirements-dev.txt
```

Copy `.env.example` to `.env` and set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `ALLOWED_ORIGINS`. `ALLOWED_ORIGINS` is a comma-separated list of exact frontend origins, without trailing slashes. The other settings are optional:

| Variable | Default | Purpose |
| --- | --- | --- |
| `ACCURACY_THRESHOLD` | `70` | A skill below this percentage is recommended for a course. |
| `RECENT_ATTEMPTS_WINDOW` | `5` | Number of most recent attempts per game included in the pooled accuracy. |
| `SPELLING_COURSE_URL` | empty | Destination for the Spelling Course button. |
| `GRAMMAR_COURSE_URL` | empty | Destination for the Grammar Course button. |

Run the API from this directory:

```powershell
py -m uvicorn app.asgi:app --reload --host 127.0.0.1 --port 8000
```

The health check is `http://127.0.0.1:8000/health`; interactive API documentation is at `http://127.0.0.1:8000/docs`.

Set `recommendationApiUrl` in the frontend [`../config.js`](../config.js) to `http://localhost:8000` for local development. Serve the frontend over HTTP (for example, with VS Code Live Server) rather than opening the HTML files as `file://` URLs.

## API

`GET /api/recommendations?username=<current EngBoo username>` requires `Authorization: Bearer <Supabase access token>`. The frontend obtains the token from `EngBooAttempts`; it must not send the public anon key as the bearer token.

The response includes `status` (`incomplete`, `recommend`, or `all_good`), per-skill accuracies and attempt counts, strengths and weaknesses, and recommended course details. Both games must have valid attempts before recommendations are produced. Accuracy is pooled over up to the configured number of most recent attempts: total correct answers divided by total questions answered. Exactly 70% meets the default threshold; only a value below it triggers that skill's course.

The endpoint is `GET`-only and CORS is restricted to `ALLOWED_ORIGINS`. It forwards the caller's JWT to Supabase; Supabase validates the token and RLS scopes the query. Missing/invalid sessions return `401`, and upstream Supabase failures return a generic `502`.

## Deploy

1. Deploy this `backend` directory as a Docker build context, or deploy the Python app with `app.asgi:app` as its ASGI entry point. The included Dockerfile listens on the host-provided `PORT` (default `8000`).
2. Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `ALLOWED_ORIGINS` in the hosting provider's environment settings. Set the optional threshold/window and course URLs there if needed. Do not commit `.env` or use a service-role key.
3. Set the frontend's `recommendationApiUrl` in [`../config.js`](../config.js) to the deployed API's HTTPS origin, then deploy the static frontend. Add that exact frontend origin to `ALLOWED_ORIGINS` and redeploy the API if it changes.
4. Verify `/health`, then sign in to EngBoo and complete both games. The new attempt rows should appear in Supabase `game_attempts`; the recommendation section refreshes after a successful save.

## Identity limitation

EngBoo's existing username/password accounts are stored in browser `localStorage`; they are not authenticated by Supabase. The recommendation API therefore treats `username` as a display/filter label, while RLS isolates rows by the browser's Supabase anonymous auth identity. This protects data between distinct Supabase identities, but it cannot securely prove which localStorage account is making a request, and users sharing a browser profile share that anonymous identity. For strong per-account isolation across browsers or devices, migrate EngBoo login to Supabase Auth and bind attempts to that authenticated user before treating local usernames as security identities.

## Tests

Run the backend unit tests from this directory:

```powershell
py -m pytest -q
```

The browser and live Postgres/PostgREST integration harness is documented in [`../dev/README.md`](../dev/README.md). Those tests use a local Supabase stand-in and do not write to the production project.
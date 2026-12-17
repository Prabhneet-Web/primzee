# PRIMZEE on AWS: deployment system design at the lowest sensible cost

Version 3, 10 December 2026. The code for it is built (§ 7); nothing is deployed yet. The steps to deploy are in
`deploy/README.md`.

It covers everything PRIMZEE runs, not only the API:
- the shop website and the admin;
- the API with its background worker and scheduler;
- the database and Redis;
- uploaded images, email and the try-on.

It was reviewed against the AWS Well-Architected Framework (cost, security, reliability, operations, performance,
sustainability). Every claim about the code was checked in the code.

Prices are in US dollars per month, on demand, checked in December 2026 from AWS and third-party price lists. Confirm
them in the AWS Pricing Calculator before ordering. 1 USD ≈ 3.64 QAR.

| At a glance | |
|---|---|
| Where | AWS Mumbai (`ap-south-1`), about 37 ms from Qatar. Backups in Frankfurt (`eu-central-1`). |
| What runs | One Graviton server (API, website, worker, scheduler, Redis), a managed PostgreSQL database, S3 + CloudFront for images and the admin. |
| Monthly cost | About **$46–48** (≈ QAR 170), live and staging. About **$37** after one-year commitments. |
| Data loss limit | About 5 minutes for everyday failures; 1 hour if the whole region is lost. |
| Back online | Minutes for a server fault, under 1 hour for a zone fault, 4 hours for a region loss. |
| Owner to provide | An AWS account (Paid plan, MFA), DNS on Cloudflare, the legal answer on hosting in India (§ 2). |

## Where each part runs

| Part | Address | Runs on | Monthly cost |
|---|---|---|---|
| Shop website (Next.js) | `primzee.com` | A container on the server, behind Caddy (§ 5) | Inside the server's $16 |
| Admin (React) | `admin.primzee.com` | Built files in S3, served by CloudFront's free plan (§ 5) | $0 |
| API, worker, scheduler | `api.primzee.com` | Containers on the same server | Inside the server's $16 |
| Redis | inside the server | A container on the same server | Inside the server's $16 |
| Database (PostgreSQL 16) | private | Amazon RDS, managed | $18, with its disk |
| Uploaded images | `cdn.primzee.com` | S3, served by CloudFront's free plan, copied to Frankfurt | under $1 |
| Try-on | `tryon.primzee.com` | Cloudflare Workers, as today | $0 |
| Email | — | Amazon SES | about $0.50 |
| DNS | — | Cloudflare (DNS only) | $0 |
| Shopper app | App Store, Google Play | Shoppers' phones; it talks to the API | — |

## Summary

- **Where:** Mumbai, with backups in Frankfurt. AWS's two Gulf regions can't be used:
  - **Bahrain** (`me-south-1`) has been unavailable since drone strikes in April 2026, and AWS says data held only
    there can't be recovered.
  - **UAE** (`me-central-1`) was still impaired in November 2026.
  - In both cases, AWS told customers to move to other regions.
- **Design:**
  - **One small server** (EC2 `t4g.medium`, 2 vCPU, 4 GB) runs six Docker containers: the web server (Caddy), the
    website, the API, the worker, the scheduler and Redis.
  - **Money data sits in a managed database** (RDS PostgreSQL). It can be restored to any minute of the last 14 days,
    and it's copied to Frankfurt every hour.
  - **Images and the admin** are served by CloudFront's free plan.
- **Cost, about $46–48 a month,** made up of:
  - the server, $16;
  - the database, $15;
  - its public address, $4;
  - disks, $5;
  - everything else, about $4;
  - staging, $1–3.

  There's no load balancer, NAT gateway or managed Redis. Each would add $15–40 a month without making the shop safer
  at this size (§ 3).
- **Growth:** when the shop outgrows one server, the same images and settings move to the larger design of about
  $200–250 a month, with no code changes (§ 14).
- **Built before the first deploy:** one pull request (§ 7). It fixes three problems found in this review:
  - **Scheduled jobs:** they would have run 3 hours early, so shoppers' reminders would go out at 05:00.
  - **Sign-in cookies:** they would have been sent to the image and try-on hosts.
  - **Website build:** the live website would have been built without the try-on, Google and Apple settings.

  The same pull request adds the server files, backups, release jobs and Terraform. `deploy/README.md` has the steps.

## Decisions taken

| Question | Decision | Why |
|---|---|---|
| Region | Mumbai live, Frankfurt for backups | The Gulf regions are out of service (§ 2). Frankfurt is far from both Mumbai and the Gulf. |
| How the code runs | One EC2 server with Docker Compose | The cheapest setup that keeps money data safe. Fargate costs four to five times more. |
| Database | RDS PostgreSQL 16 `db.t4g.micro`, one zone, 14-day restore | Orders, payments and the wallet need managed backups. A standby copy (Multi-AZ) would double the cost. |
| Website | A container on the same server | $0. The website's cache refresh (`revalidateTag`) is correct only with one copy, which this gives. Vercel's free plan doesn't allow commercial use. |
| Website → API calls | `https://api.primzee.com`, resolved inside the server | They keep the real host name and HTTPS, so the API's host and HTTPS checks pass, and they never leave the server. |
| Admin | S3 + CloudFront free plan at `admin.primzee.com` | $0. A CloudFront response headers policy adds the security headers. |
| Images | S3 + CloudFront free plan at `cdn.primzee.com` | The website already allows only `cdn.primzee.com`. Image addresses are saved in full in the database, so this name can't change later. |
| DNS | Cloudflare, DNS only (grey cloud) | Free. The try-on's custom domain needs the zone on Cloudflare. DNS only keeps one proxy in front of the API. |
| Email | Amazon SES over SMTP; incoming mail via Cloudflare Email Routing | $0.10 per 1,000 emails. Incoming mail to `care@` is free. |
| AWS account | **Paid** plan (not the Free plan) | Free-plan accounts can't use CloudFront's flat-rate plans or commitments, and close after 6 months. Both plans get the same starting credits. |
| Paying less | One-year Savings Plan and RDS reservation, after month 1 | About 30% off the server and database, once their size is proven. |
| CPU credits | Unlimited (the default), with an alarm on extra charges | Standard mode would slow the shop to 20% of the CPU at a busy moment. |
| Builds | GitHub's native arm64 runners | No emulation, and the right image libraries for Graviton. |
| Staging | The same Terraform with `env=staging`, created for a test day and destroyed after | $1–3 a month. Each build rehearses the rebuild after a region loss. It can stay up for client demos at about $1 a day. |
| Live database | Start empty | The local database holds test accounts and orders. Help, legal and Privacy pages come from migrations, and the dashboard's "Ready to open?" card lists the settings to fill. |
| Backups | Restore to any minute for 14 days, plus an hourly copy in Frankfurt that can't be deleted for 14 days (Object Lock) | Covers mistakes, a server or zone failure, a region loss and a stolen key. |
| Secrets | Generated passwords are written once and never kept in Terraform's state. Outside secrets and the signing keys are set by hand in both regions. | A rebuild in Frankfurt keeps the signing key, so every emailed order, reorder and gift card link keeps working. |
| `/django-admin` | Closed at the web server | It can edit every model, including the wallet, payments and books, with only a password. The PRIMZEE admin is the real tool. |
| Logs | App logs kept 30 days; no web-server access log | Fits inside the free 5 GB. The API already logs every request, and the audit trail lives in the database. |

## 1. What has to run

| Part | How it runs | Notes |
|---|---|---|
| API | gunicorn, 2 processes × 8 threads, port 8000 | Serves the shop, app, admin and payment webhooks. Health check: `GET /api/v1/health`. Threads keep the API responsive while a WhatsApp send (up to 10 s) or an address lookup (up to 5 s) is waiting. |
| Website | Next.js `server.js`, port 3000 | Server-renders the shop and caches catalogue pages. The API tells it to refresh (`/api/revalidate`). |
| Worker | `celery worker`, 2 processes | Sends messages, publishes the try-on, refreshes the website. Late acknowledgement is on: a task cut off mid-way runs again. |
| Scheduler | `celery beat`, **exactly one copy** | 14 jobs (`config/celery.py`), including "expire unpaid orders" every minute and nightly wallet, points and stock jobs. Two copies would run every job twice. |
| PostgreSQL 16 | Managed (RDS) | Orders, payments, wallet, books: the data that must never be lost. |
| Redis 7 | Container, append-only | Task queue, cache and rate limits. It also holds the duplicate-order guard and the staff login lockout counters, so it must never evict keys on its own (§ 4). |
| Files | S3 | The admin media library (8 MB per image) and the try-on catalogue snapshots. |

**Calls out to:**
- WhatsApp Cloud API (Meta);
- SES (email);
- the payment gateway (still to choose);
- OpenStreetMap (address lookup);
- GitHub (to start a try-on deploy);
- Sentry.

**Calls in from:**
- shoppers' browsers and the app;
- the admin;
- the payment gateway's webhooks, at `https://api.primzee.com/api/v1/webhooks/payments/<provider>`.

There's no inbound WhatsApp webhook.

## 2. Region

| Region | From Qatar | Status (Dec 2026) | Decision |
|---|---|---|---|
| Bahrain `me-south-1` | closest | Unavailable since April 2026. Data held only there declared unrecoverable. | No |
| UAE `me-central-1` | close | Impaired since March 2026 (one zone destroyed). AWS advises moving away. | No |
| **Mumbai `ap-south-1`** | ~37 ms | Normal. Has every service needed. Among the cheapest regions. | **Live** |
| Frankfurt `eu-central-1` | ~100 ms | Normal. Far from both Mumbai and the Gulf. | **Backups** |

37 ms is a small fraction of a page load:
- the website caches catalogue pages;
- images come from CloudFront's nearest edge, which is in the Gulf.

**Owner check (item 23a in `docs/owner-inputs.md`):**
- Customer data would be stored in India, with copies in Germany.
- Qatar's data protection law (PDPPL, Law 13 of 2016) has no general rule that data must stay in Qatar, but recent
  guides still advise confirming cross-border transfers with a lawyer.
- Ask before launch.

## 3. The design

```
 Shoppers (web, app) · staff (admin) · payment gateway webhooks
        │  DNS: Cloudflare, DNS only               tryon.primzee.com ─► Cloudflare Worker (try-on)
        ▼                                          cdn.primzee.com   ─► CloudFront free ─► S3 primzee-media
 primzee.com, api.primzee.com ─► Elastic IP        admin.primzee.com ─► CloudFront free ─► S3 primzee-admin
        │
 ┌─ EC2 t4g.medium · Mumbai · public subnet ──────────────────────────┐
 │  caddy :443 ──► web (Next.js) :3000                                │
 │            └──► api (gunicorn) :8000    worker (Celery)   beat (1) │
 │                 redis: queue, cache, rate limits                   │
 └───────┬───────────────────────────────────────┬────────────────────┘
         │ 5432, private subnets                 │ server role: S3 media, Parameter Store, logs
         ▼                                       ▼
 RDS PostgreSQL 16 db.t4g.micro          S3 primzee-media ── replication ──┐
 14-day point-in-time restore                                              ▼
         └── hourly pg_dump ──────────────────────────► S3 primzee-backup, Frankfurt (Object Lock)

 GitHub Actions ── OIDC ──► ECR (copied to Frankfurt) ──► SSM Run Command on the server
```

**Left out on purpose, with the monthly saving:**

| Not used | Saves | Instead |
|---|---|---|
| Load balancer | ~$25 | Caddy on the server: free certificates, a 10 MB upload limit, and requests held during a restart. |
| NAT gateway | ~$40 | The server sits in a public subnet behind a tight firewall. The database sits in private subnets and needs no internet. |
| Managed Redis | ~$15 | A Redis container; nothing in it is the only copy of anything. |
| Secrets Manager | ~$5 | Parameter Store (SecureString) is free. |
| Fargate | ~$150+ | Later, when the triggers in § 14 are met. |

**Network:**
- **VPC:** one VPC in two zones, with two public and two private subnets. RDS needs subnets in two zones, even when it
  runs in one.
- **Server firewall:** 80 and 443 open (TCP, plus UDP 443 for HTTP/3); no SSH.
- **Database firewall:** 5432, from the server's firewall group only.
- **DNS (Cloudflare, all DNS only, TTL 60 s):**

  | Name | Points to |
  |---|---|
  | `primzee.com`, `www`, `api` | The server's fixed (Elastic) IP |
  | `cdn`, `admin` | Their CloudFront distributions |
  | `tryon` | The try-on Worker |

## 4. The server

- **Machine:** EC2 `t4g.medium` (Graviton, Amazon Linux 2023), with a 30 GB gp3 disk, a 2 GB swap file and CPU credits
  in Unlimited mode.
- **Expected memory use:** about 1.6 GB of 4 GB.
- **Clock:** UTC, synced by Amazon Time Sync, which Amazon Linux turns on by default.
- **Built from code** (`deploy/aws/env/server.tf`):
  - A start-up script installs Docker, Compose, the ECR credential helper and the CloudWatch agent, and turns on
    daily security updates.
  - Every release copies `deploy/server` onto it, rewrites `/etc/primzee/{api,web}.env` (root only) from Parameter
    Store, then restarts what changed.
  - A rebuild takes about 15 minutes, with nothing on the server to restore.
- **Access:** Systems Manager (Session Manager and Run Command). No SSH keys, no port 22. Instance metadata is IMDSv2
  only.
- **Server role (no access keys on the server):**
  - pull from ECR;
  - on the media bucket: `GetObject`, `PutObject`, `DeleteObject` and `ListBucket`;
  - `PutObject` only on the backup bucket;
  - read its own environment's settings (`/primzee/<env>/*`) in Parameter Store;
  - write to CloudWatch Logs and metrics;
  - Systems Manager.

  Uploads need `ListBucket`: without it, checking whether a file exists fails, and every upload and try-on publish
  errors. Publishing also deletes old snapshots, so it needs `DeleteObject`.
- **Who can use the role:** only the API and worker containers. An iptables rule (`DOCKER-USER`) blocks the instance
  metadata address (169.254.169.254) for the web, Caddy and Redis containers.
- **Recovery:** two CloudWatch alarms:
  - a failed system check recovers the server onto new hardware;
  - a failed instance check reboots it.
- **Logs:** Docker's `awslogs` driver, in non-blocking mode with a 4 MB buffer. A slow CloudWatch can then never stall
  the API. Logs are kept 30 days; journald is capped at 500 MB.
- **Disk:**
  - old images are removed after each release (`docker image prune -af --filter until=168h`);
  - the CloudWatch agent reports disk and memory use for the alarms.
- **Updates:**
  - `dnf-automatic` installs security updates;
  - the images are rebuilt at least monthly for base-image fixes;
  - `pip-audit` and `npm audit` already run in CI.

**Containers (`deploy/server/compose.yml`, every service `restart: unless-stopped`):**

| Service | Image and command | Memory cap | Notes |
|---|---|---|---|
| caddy | `caddy:2.10` | 256 MB | TLS for `primzee.com`, `www` and `api`; holds requests up to 30 s while the API restarts. On the internal network it also answers as `api.primzee.com`. |
| web | `primzee-<env>-web:<commit>` | 768 MB | `API_URL=https://api.primzee.com` (through Caddy, inside the server). |
| api | `primzee-<env>-api:<commit>`, `gunicorn config.wsgi -k gthread -w 2 --threads 8 --timeout 30 --graceful-timeout 25 --max-requests 2000 --max-requests-jitter 200` | 1 GB | `stop_grace_period: 30s`. About 16 database connections. |
| worker | same image, `celery -A config worker -c 2` | 768 MB | `stop_grace_period: 120s`, so a task in progress can finish. |
| beat | same image, `celery -A config beat --schedule /home/app/celerybeat-schedule` | 256 MB | Exactly one. Its schedule file sits on a volume, so a restart doesn't skip a nightly job. |
| redis | `redis:7.4 --appendonly yes --maxmemory 512mb --maxmemory-policy noeviction` | 640 MB | On a volume. The server sets `vm.overcommit_memory=1`. |

Caddy, Redis and the backup's `postgres:16` come from AWS's copy of Docker Hub (`public.ecr.aws/docker/library`), so
Docker Hub's pull limits never stop a release or a backup. A seventh service, `migrate`, runs only during a release.

**Caddyfile** (`deploy/server/caddy/Caddyfile`, with the hosts filled in per environment):

```
primzee.com {
    respond /api/revalidate* 404          # the API calls it inside the server, at http://web:3000
    reverse_proxy web:3000
}
www.primzee.com {
    redir https://primzee.com{uri} permanent
}
api.primzee.com {
    request_body { max_size 10MB }        # images are refused above 8 MB by the API
    respond /django-admin* 404            # emergency fixes: manage.py shell over Session Manager
    reverse_proxy api:8000 { lb_try_duration 30s }
}
```

## 5. Website, admin, images, try-on and email

### Shop website: `primzee.com`

- **Where:** a container on the server (`web`, Next.js `server.js` on port 3000), behind Caddy. No separate host, so
  it costs nothing extra.
- **A page request:**
  1. Cloudflare DNS sends the browser to the server's fixed address.
  2. Caddy answers with HTTPS (its own free certificate) and passes the request to the website.
  3. The website serves the page from its cache, or renders it. It asks the API at `https://api.primzee.com`, which
     resolves to Caddy inside the server, so these calls never leave it.
  4. Images on the page load from `cdn.primzee.com`, and the try-on from `tryon.primzee.com`.
- **Fresh content:** catalogue pages are cached. When staff change a product, a banner or a page, the API's worker
  tells the website to refresh (`http://web:3000/api/revalidate`, inside the server). Caddy refuses that address from
  outside.
- **Why one copy is right:** that refresh reaches the one copy's cache. Two copies would each need it, which is why
  the website stays a single container until the larger design (§ 10).
- **Build:**
  - A GitHub release job builds the image on a native arm64 runner. The build reads the catalogue from the live API,
    so the API is released first.
  - It passes these build settings: `API_URL`, `NEXT_PUBLIC_API_URL`, `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_VTO_URL`,
    `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, `NEXT_PUBLIC_APPLE_CLIENT_ID` and `DEPLOYMENT_VERSION`.
  - The image keeps the same `DEPLOYMENT_VERSION` at start, so clicks never turn into full page reloads.
  - Its settings at run time are only `API_URL` and `REVALIDATE_SECRET`.
- **Not chosen:**
  - **Vercel:** its free plan doesn't allow commercial use.
  - **Amplify or a second server:** they add cost and a second cache to refresh.
  - **CloudFront in front of the website:** free, and the step to take when traffic grows (§ 14).

### Admin: `admin.primzee.com`

- **Where:** the built files (`npm run build`) sit in a private S3 bucket, served by CloudFront's free plan through
  Origin Access Control. No server, so it costs nothing.
- **Browser routes:** pages such as `/orders/123` aren't files, so S3 answers 403. CloudFront then returns
  `/index.html` with status 200, and the app shows the page.
- **Release:**
  1. The hashed files go up first, cached for a year.
  2. Then `index.html` goes up, never cached, so staff get the new version on their next page load.
  3. Old hashed files are kept, for tabs still open on the previous version.
- **Security headers:** a CloudFront response headers policy adds them. These are the pre-launch security items: they
  can only be set at hosting.
  - `Strict-Transport-Security`;
  - `X-Content-Type-Options: nosniff`;
  - `X-Frame-Options: DENY`;
  - `Referrer-Policy: strict-origin-when-cross-origin`;
  - a `Content-Security-Policy`:
    - `frame-ancestors 'none'`;
    - `connect-src` the API;
    - `img-src` the site, `cdn` and `tryon`, plus `data:` and `blob:` for upload previews;
    - Google Fonts for styles and fonts;
    - inline styles, which Ant Design writes at run time.
- **API calls:** the admin calls `api.primzee.com`, which allows it by name (`CORS_ALLOWED_ORIGINS`).

### Images: `cdn.primzee.com`

- **Where:** a private S3 bucket behind CloudFront's free plan.
- **Caching:** uploads are saved with `Cache-Control: public, max-age=31536000, immutable`, since their names are
  never reused.
- **CORS:** CloudFront adds `Access-Control-Allow-Origin`, because the try-on (another host) draws lens textures from
  here.
- **Free plan limits:** 1 million requests and 100 GB a month. Going over costs nothing extra, but delivery may be
  slowed. The Pro plan ($15) is the next step (§ 14).

### Try-on: `tryon.primzee.com`

- **Where:** it stays on Cloudflare Workers, moved to `tryon.primzee.com`, never the `workers.dev` address.
- **Publishing:** the API's publish job still updates its catalogue through the try-on repository.
- **Staging:** it uses the live try-on but never publishes to it.

### Shopper app

- **Where:** shoppers' phones, through the App Store and Google Play. Nothing to host.
- **How it connects:** it calls `api.primzee.com`, and opens the try-on and the card payment page in a WebView.

### Email

- **Sending:** SES in Mumbai, by SMTP (`email-smtp.ap-south-1.amazonaws.com:587`). The domain is verified with DKIM
  (three CNAME records in Cloudflare), and production sending is requested, which takes about a day.
- **Credentials:** SMTP needs one IAM user limited to `ses:SendRawEmail`. The SES console creates it with its SMTP
  password, which is set by hand in Parameter Store.
- **Incoming mail** to `care@primzee.com`: Cloudflare Email Routing (free).

## 6. Production settings

All values live in Parameter Store, never in an image or in Git:
- `/primzee/<env>/api/<NAME>` for the API, worker and scheduler;
- `/primzee/<env>/web/<NAME>` for the website.

Every release rewrites the server's settings files from them. Two kinds:
- **Set by Terraform** (`deploy/aws/env/settings.tf`), in the live region. A rebuild in Frankfurt writes its own.
- **Set by hand** with `deploy/put-param.sh`, in Mumbai and Frankfurt at once, so a rebuild keeps them.

| Setting | Live value | Set by |
|---|---|---|
| `DJANGO_DEBUG` | `0` | Terraform |
| `APP_ENV`, `SENTRY_ENVIRONMENT` | `production` (this also switches the test payment gateway off) | Terraform |
| `DJANGO_SECRET_KEY`, `JWT_SIGNING_KEY` | new long random values, set once (secret). The first signs the order (90 days), reorder (60), gift card (30) and top-up (7) links, so it never changes, even in a rebuild. | Hand |
| `DJANGO_ALLOWED_HOSTS` | `api.primzee.com` | Terraform |
| `POSTGRES_HOST`, `POSTGRES_PORT`, `POSTGRES_DB`, `POSTGRES_USER` | the RDS endpoint, and the app's own database user (not the master user) | Terraform |
| `POSTGRES_PASSWORD` | generated, written once, never kept in Terraform's state (secret) | Terraform |
| `REDIS_URL` | `redis://redis:6379/0` | Terraform |
| `CELERY_TASK_ALWAYS_EAGER` | unset (the worker runs the tasks) | — |
| `NUM_PROXIES` | `1` (Caddy) | Terraform |
| `CORS_ALLOWED_ORIGINS` | `https://primzee.com,https://admin.primzee.com` | Terraform |
| `AUTH_COOKIE_DOMAIN` | `.primzee.com` (only the sign-in hint uses it, § 7) | Terraform |
| `SITE_URL`, `ADMIN_URL`, `API_PUBLIC_URL` | `https://primzee.com`, `https://admin.primzee.com`, `https://api.primzee.com` | Terraform |
| `AWS_STORAGE_BUCKET_NAME`, `AWS_S3_REGION_NAME`, `AWS_S3_CUSTOM_DOMAIN` | the media bucket, `ap-south-1`, `cdn.primzee.com` | Terraform |
| `WEB_REVALIDATE_URL`, `REVALIDATE_SECRET` | `http://web:3000/api/revalidate`; one generated secret, written for both the API and the website | Terraform |
| `VTO_BASE_URL` | `https://tryon.primzee.com` | Terraform |
| `VTO_DEPLOY_REPO`, `VTO_DEPLOY_TOKEN` | as today (token secret); live only | Hand |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | from Meta (token secret) | Hand |
| `GOOGLE_CLIENT_IDS`, `APPLE_CLIENT_IDS` | from the owner (owner inputs 4–5) | Hand |
| `EMAIL_BACKEND`, `EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_USE_TLS` | SMTP to SES in the live region, port 587 with TLS | Terraform |
| `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD` | the send-only SMTP credentials from the SES console (secret) | Hand |
| `PAYMENT_PROVIDER` | the real gateway, once chosen (staging: `fake`) | Hand |
| `SENTRY_DSN` | from the Sentry project (free plan) | Hand |
| `DEV_OTP_CODE` | **unset** | — |
| Website: `API_URL`, `REVALIDATE_SECRET` | `https://api.primzee.com`; the same secret as the API | Terraform |

The database's master password is generated the same way. It is read only by the one-time script that creates the
app's user.

## 7. What the pull request built

One pull request, before the first deploy. It fixes three problems found in this review, each with a test, and adds
everything needed to deploy.

1. **Scheduled jobs in UTC.**
   - **Problem:** the job times in `config/celery.py` are written in UTC ("Doha 08:00 = 05:00 UTC"), but Celery took
     Django's `TIME_ZONE = "Asia/Qatar"`, so every job would run 3 hours early. Lens and points reminders would reach
     shoppers at 05:00, and the books check would run at 00:30.
   - **Fix:** `CELERY_TIMEZONE = "UTC"` in `config/settings.py`. Checked by `core/tests/test_deploy_settings.py`.
2. **Uploads to S3.**
   - When `AWS_STORAGE_BUCKET_NAME` is set, uploads go to S3 (`config/settings.py`):
     - addresses on `cdn.primzee.com`;
     - no signed addresses, and names never overwritten;
     - the year-long `Cache-Control`.
   - Locally nothing changes. Checked by the same test file.
3. **Sign-in cookies only for the API.**
   - The access and refresh cookies are set without a domain, so only `api.primzee.com` receives them.
   - Only the `primzee_session` hint, which the website reads, uses `AUTH_COOKIE_DOMAIN`. This stops the cookies being
     sent to `cdn` and `tryon` (`identity/views.py`, with a test in `identity/tests/test_auth.py`).
4. **Website build settings.** `primzee-web/Dockerfile` takes `NEXT_PUBLIC_VTO_URL`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` and
   `NEXT_PUBLIC_APPLE_CLIENT_ID`. Without them, the live website would ship the `workers.dev` try-on address in its
   security policy and hide Google and Apple sign-in.
5. **One try-on name:** `tryon.primzee.com` in the settings comments; the live value comes from `VTO_BASE_URL`.
6. **Server files** in `deploy/server/`:
   - `compose.yml` and `caddy/Caddyfile` (§ 4);
   - `release.sh` and `setup.sh` (§ 8);
   - `refresh-env.sh` (§ 6);
   - `backup.sh` with its hourly timer (§ 9);
   - `imds-block.sh` (§ 4);
   - `create-db-user.sh`;
   - the CloudWatch agent's settings.
7. **Release jobs** in `.github/workflows/{api,web,admin}.yml` (§ 8). They stay off until the repository variable
   `DEPLOY_ENABLED` is `true`.
8. **Terraform** with its state in Frankfurt, so a rebuild elsewhere never depends on Mumbai:
   - `deploy/aws/account/`: once per account. GitHub sign-in, the image registries and their Frankfurt copies, the
     budget, the email domain.
   - `deploy/aws/env/`: once per environment (`prod.tfvars`, `staging.tfvars`). Region and zone are variables.
   - `deploy/README.md` has the steps, from an empty account to the first release, and the recovery commands.

## 8. Releasing a new version

**Checks:** the API workflow already checks format, lint, types, migrations, the schema, tests, `pip-audit`,
`check --deploy` and the image build, and now also the server scripts' syntax. The web and admin workflows run their
own checks.

**On `main`, once green, each workflow's release job runs.** "Run workflow" in GitHub releases any commit, to staging
or production.

1. **Approval and sign-in:**
   - A GitHub `production` environment, so only someone allowed can release.
   - Sign-in to AWS by OIDC, so GitHub holds no AWS keys.
2. **API:**
   - Build the arm64 image on a native arm64 runner and push it to ECR as `primzee-prod-api:<commit>`.
   - Copy `deploy/server` to the deploy bucket. Then, through SSM Run Command on the server:
     ```
     aws s3 sync s3://<deploy bucket>/server/ /opt/primzee/    # this release's server files
     sh setup.sh                    # timers, the metadata block, the disk and memory agent
     ./release.sh api <commit>      # settings from Parameter Store, pull, migrate, restart, reload Caddy
     ```
   - Check `https://api.primzee.com/api/v1/health` over HTTPS. The job fails unless it returns 200 within a minute.
3. **Website:** build `primzee-prod-web:<commit>` against the live API, then the same steps with
   `./release.sh web <commit>`, and check that the home page answers.
4. **Admin:**
   - Run `npm run build` with the live API and shop addresses.
   - Upload the hashed files, then `index.html` (§ 5).
   - Clear `/index.html` from CloudFront.

**Rules:**
- **No releases between 00:00 and 03:30 Doha,** while the nightly jobs run.
- **One release at a time per server:** the API and website jobs queue for each other.
- **A change to both the API and the website:** the API's release usually lands first, because its checks are
  shorter. If the website's build ran before the API was live, re-run it.
- **ECR keeps the last 20 images** of each, and copies the live ones to Frankfurt.
- **Downtime:** a few seconds while gunicorn restarts. Caddy holds requests meanwhile, so shoppers see a slow answer,
  not an error.
- **Rolling back:** release the previous commit with "Run workflow". Migrations only go forward, so a release that
  changes the database must still work with the old code: add first, remove a release later.
- **Changing a secret:** `deploy/put-param.sh` (both regions), then release that part. The settings files are
  rewritten on every release.
- **Staging** uses the same jobs, through "Run workflow" with `staging`.

## 9. Backups and recovery

| What | How | Data loss limit | Kept |
|---|---|---|---|
| Database: everyday mistakes, a zone failure | RDS point-in-time restore | ~5 minutes | 14 days (free, within the database's size) |
| Database: region lost, or backups tampered with | Hourly `pg_dump -Fc` (from the `postgres:16` image) to the Frankfurt bucket, with Object Lock (compliance mode, 14 days) | 1 hour | Hourly copies 14 days, daily copies 90 days |
| Images | S3 replication to Frankfurt | Seconds | As long as the image exists, plus 30 days |
| Settings, images to run, Terraform state | Hand-set settings in both regions (`put-param.sh`), live images copied by ECR, state bucket in Frankfurt | — | — |
| Server | Nothing to back up: rebuilt by Terraform. Caddy re-issues certificates. | — | — |
| Redis | Not backed up | Queued sends since the last restart, at worst. Messages stay in the database (`Notification`) for a resend. | — |

**After any database restore:**
- run `FLUSHALL` on Redis, so old duplicate-order guards and cached monthly totals don't linger;
- a point-in-time restore creates a new endpoint, so update `POSTGRES_HOST` and release.

**If a zone fails** (target: back within 1 hour, about 5 minutes of data lost):
1. Restore the database to the latest minute in another zone.
2. Rebuild the server there (Terraform, the `zone` variable).
3. Move the Elastic IP to the new server.

**If Mumbai is lost** (target: back within 4 hours, up to 1 hour of data lost):
1. **Stop the old server acting:** stop it if it can still be reached. Otherwise rotate the payment gateway keys and the
   WhatsApp token, so a Mumbai server that comes back can't charge or message anyone twice.
2. **Rebuild in Frankfurt:** a new Terraform state with the region set to Frankfurt and backups to Ireland. It
   creates the network, the server, the database and the buckets from the copied settings and images. The commands
   are in `deploy/README.md`.
3. **Images:** the Frankfurt copy becomes the media bucket (`terraform import`), so every image is already there.
   The admin release fills the new admin bucket.
4. **Restore the data:** run `pg_restore` with the latest dump, about 10 minutes at launch size.
5. **Switch DNS:** point `primzee.com` and `api` at the new address (TTL 60 s).
6. **Check:** the health endpoint first, then a test order. Reconcile the last hour of payments from the gateway's
   dashboard.

**Drill:**
- **First, a full rebuild in Frankfurt before launch,** timed against the 4-hour target. Compare:
  - the order count;
  - the last order number;
  - the wallet balances against the books.
- **Then every three months,** restore the latest dump into a scratch database and run the same comparison.

A backup nobody has restored isn't a backup.

## 10. Monthly cost

### Live (recommended)

| Item | $/month |
|---|---|
| EC2 `t4g.medium`, Mumbai ($0.0224/h) | 16.35 |
| Server disk, gp3 30 GB (no snapshots: the server is rebuilt from code) | 2.74 |
| Public IPv4 address ($0.005/h) | 3.65 |
| RDS PostgreSQL `db.t4g.micro`, one zone ($0.021/h) | 15.33 |
| RDS storage, gp3 20 GB | 2.70 |
| RDS backups, 14 days (within the free allowance) | 0 |
| Two CloudFront free plans (images, admin), including their S3 allowance | 0 |
| Frankfurt: dump and image copies (~15 GB/month moved) and storage | 1.50 |
| ECR, and its copy in Frankfurt | 0.20 |
| CloudWatch: logs (~2 GB of the free 5 GB), 10 alarms, 4 custom metrics | 0.50 |
| Route 53 health check, with HTTPS ($0.50 + $1.00) | 1.50 |
| SES, ~5,000 emails | 0.50 |
| DNS and incoming email (Cloudflare) | 0 |
| Data out to the internet (first 100 GB free) | 0 |
| Parameter Store, Systems Manager, IAM, Budgets, Cost Anomaly Detection | 0 |
| **Live total** | **≈ 45** |
| Staging, on demand (about $1 a day while it's up) | 1–3 |
| **Total** | **≈ 46–48 (≈ QAR 170)** |

**Ways to pay less:**
- **Commitments:** after the first month, a one-year Compute Savings Plan and an RDS reserved instance, both with no
  upfront payment. They bring the total to about **$37**.
- **Credits:** a new account on the Paid plan gets $100 in credits, and up to $100 more for trying services.

**Variable costs, not in the total:**
- **CPU above the baseline:**
  - the server's extra CPU, at most $46.70 a month if it ran flat out all month;
  - the database's extra CPU, at most $98.60.

  Both have alarms (§ 12).
- **Data out above 100 GB a month,** at about $0.11 per GB.
- **Copies to Frankfurt grow with the database:** 200 MB dumps every hour would cost about $12 a month. Change the
  schedule before that (§ 14).

**Not AWS:**
- WhatsApp messages (Meta, per message);
- payment gateway fees;
- the domain name.

### Cheaper, but not recommended for live: one Lightsail server, about $27

- **What it is:** a 4 GB Lightsail server ($24, with its address and a data allowance) running everything, the
  database included, plus the Frankfurt dumps and the health check.
- **Why not for live:**
  - no point-in-time restore (up to an hour lost);
  - database updates by hand;
  - the database shares the CPU with the API;
  - Lightsail has no server role, so an access key must sit on the server;
  - Lightsail bills a stopped server too.

### Later: the larger design, about $200–250

- **Setup:**
  - ECS Fargate (2 API copies, a worker and one scheduler, set to `desiredCount 1` and `maxPercent 100`);
  - a load balancer;
  - RDS Multi-AZ `db.t4g.small`;
  - ElastiCache Redis;
  - CloudFront Pro with WAF in front.
- **What stays:** the same images and settings, and the database (with Multi-AZ switched on).
- **What changes:** Redis moves to ElastiCache, and the load balancer replaces Caddy (`NUM_PROXIES` stays 1).
- **When:** see § 14.

## 11. Security checklist

- **Accounts:**
  - The AWS root user has MFA and is never used day to day.
  - People sign in through IAM Identity Center.
  - The account is on the Paid plan.
- **Keys:**
  - No AWS access keys on the server or in GitHub: the server uses its role, and GitHub signs in by OIDC.
  - The one exception is the send-only SES SMTP user.
  - Generated passwords (database, website refresh) are written once to Parameter Store and never kept in
    Terraform's state.
- **Database:**
  - not public, and encrypted at rest;
  - TLS on (enforced by default on RDS PostgreSQL 16);
  - reachable from the server only;
  - the app uses its own user, not the master user.
- **Buckets:**
  - all public access blocked;
  - CloudFront reads through Origin Access Control;
  - backups under Object Lock, and the server may only add to them.
- **Server:**
  - only 80 and 443 open;
  - Session Manager instead of SSH;
  - IMDSv2, and metadata blocked for containers that don't need the role;
  - automatic security updates.
- **Web:**
  - `/django-admin` and outside calls to `/api/revalidate` closed at Caddy;
  - 10 MB upload limit;
  - sign-in cookies only for `api.primzee.com` (§ 7);
  - admin security headers (§ 5).
- **Already in the API:** HSTS, secure cookies, `X-Frame-Options: DENY`, rate limits, staff login lockout, and the
  `check --deploy` gate in CI.
- **Not added at launch: WAF in front of the API.**
  - The API has its own rate limits.
  - **If abuse appears:** put CloudFront (with WAF) in front of `api` and set `NUM_PROXIES=2`. Also set Caddy's
    `trusted_proxies` to CloudFront's ranges, or the API sees only CloudFront's address. Limit 443 to the
    `com.amazonaws.global.cloudfront.origin-facing` prefix list.

## 12. Monitoring and alarms

**Errors:** Sentry, free plan, with no personal data sent (`send_default_pii=False` already).

**Uptime:** a Route 53 HTTPS check on `https://api.primzee.com/api/v1/health` every 30 seconds. HTTPS matters: a plain
HTTP check would pass on Caddy's redirect even with the API down. Its alarm lives in `us-east-1`, so AWS sends two
subscription emails to confirm.

**CloudWatch alarms,** emailed to the owner and the developer:

| Alarm | Fires when | Action |
|---|---|---|
| Server system check | the hardware fails | recovers the server automatically |
| Server instance check | the system is stuck | reboots automatically |
| Server CPU charges | `CPUSurplusCreditsCharged` > 0 | see § 14 |
| Server disk | over 80% used | prune images (§ 13) |
| Server memory | over 90% used | check which container |
| Database CPU charges | `CPUSurplusCreditsCharged` > 0 | see § 14 |
| Database storage | under 2 GB free | grow the disk |
| **Heartbeat** | "expire unpaid orders" hasn't logged success for 10 minutes (missing data counts as failing) | one alarm that covers the worker, scheduler, Redis and database |
| Backup | no backup metric for 2 hours | check the timer and its log |
| Health check | the HTTPS check fails | § 13 |

**Spending:**
- an AWS Budget at $60 on both actual and forecast spend, with credits excluded so they can't hide real spend;
- Cost Anomaly Detection (free).

**Already in the admin:** alerts for WhatsApp codes not being confirmed, closed-books checks, stock, and refunds
waiting.

## 13. Runbook: what to do when

Every first step runs through Session Manager on the server.

| Alarm or symptom | First action |
|---|---|
| Health check failing | `docker compose ps` and `docker compose logs --tail 200 api`, then `docker compose up -d` |
| Disk nearly full | `docker image prune -af`, then check `journalctl --disk-usage` |
| Heartbeat missing | `docker compose restart worker beat`, then check Redis with `docker compose exec redis redis-cli ping` |
| Shoppers get no WhatsApp codes (`otp_send_failed` in the logs) | Check the Meta token and the template's status in Meta's manager |
| Payment webhooks failing | Fix the cause, then resend the events from the gateway's dashboard |
| Certificate errors | `docker compose logs caddy`; check the DNS records still point at the server |
| CPU charges alarm | Find the busy container (`docker stats`); if it's steady traffic, scale (§ 14) |
| Need a database fix | `docker compose exec api python manage.py shell` (never `/django-admin`) |

## 14. Capacity and when to scale

At launch the API serves about 16 requests at once. Each step below is a small change, taken only when its trigger
fires:

| Trigger | Step | New monthly cost |
|---|---|---|
| Server CPU charges over $5 a month, or pages slower than 1 s at busy times (p95) | Server to `t4g.large` (8 GB) | +$16 |
| Database CPU over 60%, or freeable memory under 150 MB | Database to `db.t4g.small` | +$15 |
| Over 100 GB a month out from the server, or the website's image resizing eating CPU | CloudFront (the third free plan) in front of `primzee.com` | $0 |
| CloudFront tells us an allowance is exceeded | That distribution to the Pro plan | +$15 each |
| Database dumps over 100 MB | Dumps every 4 hours, plus RDS's own cross-region backup copies | about the same |
| Releases must have zero downtime, or the database must fail over by itself | The larger design (§ 10) | about $200–250 in total |

## 15. Build order

1. **Owner:**
   - an AWS account on the Paid plan, with MFA;
   - the `primzee.com` DNS moved to Cloudflare;
   - the legal answer on hosting in India (§ 2);
   - the payment gateway;
   - Meta's WhatsApp details.
2. **Code:** the pull request in § 7 (built).
3. **AWS, through Terraform** (state in Frankfurt; the commands are in `deploy/README.md`):
   - **Network:** VPC and firewall groups.
   - **Data:** RDS; the S3 buckets with replication and Object Lock.
   - **Delivery:** CloudFront with its headers policy; ECR with replication.
   - **Access and config:** IAM (the server role, GitHub OIDC, the SES user); Parameter Store with its Frankfurt copy.
   - **Server:** the server and its start-up script; SES.
   - **Watching:** the alarms, the budget and the health check.
4. **Staging:**
   - Run `terraform apply` with `env=staging`, release, then `seed_demo`.
   - Run `docs/qa/staging-checklist.md` with the test gateway.
   - Destroy it.
5. **Live:**
   - Release and migrate.
   - Create the owner's account with `createsuperuser`. Never run `seed_demo` live.
   - Fill in the dashboard's "Ready to open?" list, the catalogue, banners and pages.
   - Publish the try-on.
   - Switch the DNS.
6. **Restore drill** (§ 9), before opening.

## Sources

- **Gulf regions:**
  - [AWS UAE outage after objects struck the data centre (DCD)](https://www.datacenterdynamics.com/en/news/aws-uae-outage-after-objects-struck-the-data-center-cause-fire-amid-iran-attacks/)
  - [AWS can't recover resources in the UAE region (w.media)](https://w.media/aws-cant-recover-resources-and-data-stored-in-uae-region-hit-during-us-iran-conflict/)
  - [Customer data beyond recovery in Bahrain and UAE (Help Net Security)](https://www.helpnetsecurity.com/2026/09/17/aws-middle-east-outage-permanent-data-loss-bahrain-uae/)
  - [AWS says some Middle East resources are gone for good (The Register)](https://www.theregister.com/off-prem/2026/09/16/aws-says-wartime-damage-means-some-middle-east-cloud-resources-are-gone-for-good/5296830)
- **Latency:** [Best cloud regions for Qatar (pingcloud.io)](https://pingcloud.io/best-region-by-country/qatar/)
- **Prices and plans:**
  - [EC2 on-demand pricing, including T4g surplus credits (AWS)](https://aws.amazon.com/ec2/pricing/on-demand/)
  - [EC2 t4g in Mumbai (cloudprice.net)](https://cloudprice.net/aws/ec2/instances/t4g.medium)
  - [RDS for PostgreSQL pricing (AWS)](https://aws.amazon.com/rds/postgresql/pricing/)
  - [RDS db.t4g.micro by region (Spare Cores)](https://sparecores.com/database/aws/db.t4g.micro)
  - [Public IPv4 charge (AWS)](https://aws.amazon.com/blogs/aws/new-aws-public-ipv4-address-charge-public-ip-insights)
  - [CloudFront flat-rate plans (AWS)](https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/flat-rate-pricing-plan.html)
  - [Flat-rate pricing announcement (AWS)](https://aws.amazon.com/blogs/networking-and-content-delivery/introducing-flat-rate-pricing-plans-with-no-overages)
  - [AWS Free and Paid account plans (AWS)](https://docs.aws.amazon.com/awsaccountbilling/latest/aboutv2/free-tier-plans.html)
  - [AWS Free Tier credits (AWS)](https://aws.amazon.com/about-aws/whats-new/2025/07/aws-free-tier-credits-month-free-plan)
  - [Route 53 pricing (AWS)](https://aws.amazon.com/route53/pricing/)
  - [SES pricing (AWS)](https://aws.amazon.com/ses/pricing/)
  - [Lightsail pricing (AWS)](https://aws.amazon.com/lightsail/pricing)
  - [Lightsail billing FAQ: stopped instances are billed (AWS)](https://docs.aws.amazon.com/lightsail/latest/userguide/amazon-lightsail-frequently-asked-questions-faq-billing-and-account-management.html)
- **Build and proxy:**
  - [arm64 runners in private repositories (GitHub)](https://github.blog/changelog/2026-01-29-arm64-standard-runners-are-now-available-in-private-repositories)
  - [Caddy's forwarded headers since v2.5](https://caddy.community/t/caddy-v2-5-0-rc-1-and-x-forwarded-headers/15694)
- **Qatar data law:** [Data Protection & Privacy 2026, Qatar (Chambers)](https://practiceguides.chambers.com/practice-guides/data-protection-privacy-2026/qatar)

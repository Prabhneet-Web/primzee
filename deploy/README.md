# Deploying PRIMZEE to AWS

The design, costs and reasons are in [docs/deploy/aws-deployment.md](../docs/deploy/aws-deployment.md). This file is
the steps.

| Folder or file | What it is |
|---|---|
| `aws/account/` | Terraform, once per AWS account: GitHub sign-in, image registries, the budget, the email domain |
| `aws/env/` | Terraform, once per environment (`prod.tfvars`, `staging.tfvars`): network, server, database, buckets, CloudFront, settings, alarms |
| `server/` | What runs on the server: Docker Compose, Caddy, the release, backup and settings scripts |
| `put-param.sh` | Sets a hand-set setting in both regions |
| `ssm-run.sh` | Runs commands on the server and waits (used by the release jobs) |

## Before you start

- AWS CLI v2, signed in as an administrator of the PRIMZEE account; Terraform 1.11 or newer; `jq`; GitHub's `gh`.
- Who gets alarms and budget alerts, kept out of Git:

  ```sh
  export TF_VAR_alarm_email=...           # never commit it
  ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
  ```

## 1. The state bucket (once, Frankfurt)

```sh
aws s3api create-bucket --bucket primzee-tfstate-$ACCOUNT --region eu-central-1 \
  --create-bucket-configuration LocationConstraint=eu-central-1
aws s3api put-bucket-versioning --bucket primzee-tfstate-$ACCOUNT --versioning-configuration Status=Enabled
aws s3api put-public-access-block --bucket primzee-tfstate-$ACCOUNT --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
```

## 2. The account (once)

```sh
cd deploy/aws/account
terraform init -backend-config=bucket=primzee-tfstate-$ACCOUNT
terraform apply
terraform output dns_records
```

1. Add the printed records in Cloudflare (DNS only): the email signing records and DMARC.
2. Ask SES for production sending. It takes about a day:

   ```sh
   aws sesv2 put-account-details --region ap-south-1 --production-access-enabled --mail-type TRANSACTIONAL \
     --website-url https://primzee.com --use-case-description "Order and account emails to PRIMZEE shoppers and staff"
   ```
3. Cost Anomaly Detection is on by default for new accounts. In the Billing console, add the alarm email to its alert.

## 3. An environment

The same steps for `prod` and `staging`. For staging, use `E=staging`.

```sh
cd deploy/aws/env
E=prod R=ap-south-1
terraform init -reconfigure -backend-config=bucket=primzee-tfstate-$ACCOUNT -backend-config=key=env/$E-$R.tfstate
```

1. **Certificate:**

   ```sh
   terraform apply -var-file=$E.tfvars -target=aws_acm_certificate.edge
   terraform output certificate_records
   ```

   Add the printed records in Cloudflare (DNS only).
2. **Everything else** (about 20 minutes; it waits for the certificate first):

   ```sh
   terraform apply -var-file=$E.tfvars
   terraform output dns_records
   ```

   Add these records in Cloudflare, DNS only, TTL 60 s. Caddy gets the site's and the API's certificates once they
   point at the server.
3. Confirm the two alarm emails AWS sends (Mumbai and us-east-1).
4. In the CloudFront console, choose the **Free** flat-rate plan for both distributions (images and admin).

## 4. Hand-set settings

Terraform writes every setting it knows. These come from outside, and `put-param.sh` sets them in both regions, so a
rebuild in Frankfurt keeps them:

```sh
openssl rand -base64 48 | deploy/put-param.sh prod api DJANGO_SECRET_KEY -
openssl rand -base64 48 | deploy/put-param.sh prod api JWT_SIGNING_KEY -
deploy/put-param.sh prod api WHATSAPP_TOKEN          # asks for the value without showing it
```

| Name | Value |
|---|---|
| `DJANGO_SECRET_KEY`, `JWT_SIGNING_KEY` | A new random value each, set once. Never change the first: it signs the order, reorder, gift card and top-up links already sent. |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | From Meta |
| `GOOGLE_CLIENT_IDS`, `APPLE_CLIENT_IDS` | Owner inputs 4–5 |
| `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD` | SES console (Mumbai) → SMTP settings → Create SMTP credentials |
| `PAYMENT_PROVIDER`, and the gateway's keys | The real gateway. Staging: `fake`. |
| `SENTRY_DSN` | The Sentry project |
| `VTO_DEPLOY_REPO`, `VTO_DEPLOY_TOKEN` | As today, **live only**: staging must never publish the live try-on |

**Rules for the values:**
- Each value is one line, with no single quote.
- Never set `DEV_OTP_CODE` on the live API.

## 5. GitHub

1. In Settings → Environments, create `production` (add yourself as a required reviewer) and `staging`.
2. Set the environment's variables from Terraform, plus the website's sign-in client ids:

   ```sh
   terraform output -json github_variables | jq -r 'to_entries[] | "\(.key) \(.value)"' |
     while read -r k v; do gh variable set "$k" --env production --body "$v"; done
   gh variable set GOOGLE_CLIENT_ID --env production --body ...   # unset hides Google sign-in
   gh variable set APPLE_CLIENT_ID --env production --body ...    # unset hides Apple sign-in
   ```
3. Turn the release jobs on (a repository variable):

   ```sh
   gh variable set DEPLOY_ENABLED --body true
   ```

## 6. First release

1. **The app's database user (once):**

   ```sh
   I=$(terraform output -json github_variables | jq -r .INSTANCE_ID)
   B=$(terraform output -json github_variables | jq -r .DEPLOY_BUCKET)
   aws s3 sync ../../server "s3://$B/server/" --delete
   ../../ssm-run.sh $I 'export HOME=/root' 'cd /opt/primzee' \
     '. ./.env && aws s3 sync "s3://$DEPLOY_BUCKET/server/" .' 'sh setup.sh' 'sh create-db-user.sh'
   ```
2. **Releases, in this order:** GitHub → Actions → **api** → Run workflow (choose the environment), then **web**, then
   **admin**. The website's build reads the catalogue from the live API, so the API goes first.
3. **The owner's account:**

   ```sh
   aws ssm start-session --target $I
   sudo -i
   cd /opt/primzee && docker compose run --rm migrate python manage.py createsuperuser
   ```

   - **Staging only:** load the demo catalogue with `docker compose run --rm migrate python manage.py seed_demo`.
   - **Live:** never run `seed_demo`.

## Everyday

- **Release:** merge to `main`. The API, website and admin each release after their checks pass.
  - A change to both the API and the website: the API's release usually lands first, because its checks are shorter.
    If the website's build fails because the API wasn't live yet, re-run it.
  - Don't release between 00:00 and 03:30 Doha, while the nightly jobs run.
- **Roll back:** Actions → the workflow → Run workflow on the previous commit. Migrations only go forward.
- **Change a secret:** `put-param.sh`, then re-run that part's release: the server reads its settings on every release.
- **A shell on the server:** `aws ssm start-session --target $I`, then `sudo -i; cd /opt/primzee`.
- **Staging test day:** steps 3–6 with `E=staging`, then destroy it and remove its Cloudflare records:

  ```sh
  terraform destroy -var-file=staging.tfvars
  ```

  A test day costs about $1.

## Rebuilds and recovery

The targets and checks are in [docs/deploy/aws-deployment.md § 9](../docs/deploy/aws-deployment.md).

- **Server beyond a reboot.** Rebuild it, then re-run the **api** and **web** releases. The address stays the same
  (Elastic IP); nothing on the server needs restoring.

  ```sh
  terraform apply -var-file=prod.tfvars -replace=aws_instance.server
  ```
- **Zone lost.**
  1. Restore the database to the latest minute in the other zone (RDS console → Restore to point in time).
  2. Set `zone = 1` and bring Terraform in line with `terraform import`. Read `terraform plan` before applying.
  3. Release.
- **Mumbai lost:**
  1. **Stop the old server acting:** stop it if it can be reached. Otherwise rotate the gateway keys and the WhatsApp
     token.
  2. **Free the names:** in the CloudFront console, remove `cdn.` and `admin.` from the old distributions.
  3. **Rebuild in Frankfurt with a new state.** The Frankfurt copy of the images becomes the media bucket, and new
     backups go to Ireland:

     ```sh
     V="-var-file=prod.tfvars -var region=eu-central-1 -var backup_region=eu-west-1"
     terraform init -reconfigure -backend-config=bucket=primzee-tfstate-$ACCOUNT -backend-config=key=env/prod-eu-central-1.tfstate
     terraform import $V aws_s3_bucket.media primzee-prod-media-eu-central-1-$ACCOUNT
     terraform apply $V
     ```

     Never apply the Mumbai state again.
  4. **Email:** verify `primzee.com` in SES Frankfurt and ask for production access. Then put-param the Frankfurt
     SMTP credentials. Emails wait until then; WhatsApp works.
  5. **Database user, then data,** before any release. Sync the server folder as in First release, step 1, then on
     the server restore the latest copy from `s3://primzee-prod-backup-eu-central-1-$ACCOUNT/hourly/`:

     ```sh
     sh create-db-user.sh
     . ./.env; . /etc/primzee/api.env
     aws s3 cp s3://primzee-prod-backup-eu-central-1-$ACCOUNT/hourly/<latest>.dump /var/tmp/latest.dump
     docker run --rm -i -e PGHOST="$POSTGRES_HOST" -e PGUSER="$POSTGRES_USER" -e PGPASSWORD="$POSTGRES_PASSWORD" \
       -e PGSSLMODE=require public.ecr.aws/docker/library/postgres:16 \
       pg_restore --no-owner --no-acl -d "$POSTGRES_DB" </var/tmp/latest.dump
     ```
  6. **GitHub and releases:** set the GitHub variables from the new outputs, then release api, web and admin.
  7. **DNS:** point the records at the new outputs.
  8. **Check:** a test order. Then reconcile the last hour of payments with the gateway.

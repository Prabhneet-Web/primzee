# Created for a test day and destroyed after (docs § 10): copies of the database aren't locked, nothing is kept.
env                = "staging"
site_host          = "staging.primzee.com"
api_host           = "api.staging.primzee.com"
cdn_host           = "cdn.staging.primzee.com"
admin_host         = "admin.staging.primzee.com"
tryon_host         = "tryon.primzee.com" # the live try-on: staging never publishes to it (no VTO_DEPLOY_TOKEN)
github_environment = "staging"
backup_lock_days   = 0

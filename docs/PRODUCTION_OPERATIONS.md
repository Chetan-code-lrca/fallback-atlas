# Production operations

This document describes the release process and the Azure/GitHub settings that must be configured outside the repository.

## CI and CD

- Pull requests targeting `main` run frontend tests, a production build, API/security tests, Static Web Apps configuration checks and dependency audits.
- Only a push to `main` after a successful quality job deploys to the production Azure Static Web App.
- New PRs do not deploy into the production Static Web App. Use a separate staging Static Web App and separate storage account for preview work.
- CodeQL scans JavaScript/TypeScript and Android Java/Kotlin on pushes, PRs and weekly.
- Dependabot checks frontend/API npm dependencies, Android Gradle dependencies and GitHub Actions weekly.

The production deploy uses the existing GitHub secret `AZURE_STATIC_WEB_APPS_API_TOKEN_AMBITIOUS_SMOKE_035C3F900`. Configure a GitHub environment named `production`, restrict deployment branches to `main`, and add required reviewers if available in the repository plan.

## Microsoft sign-in and campus access

The app uses Static Web Apps built-in Microsoft Entra sign-in at `/.auth/login/aad`. The Static Web Apps edge requires the `authenticated` role for `/api/*`; the Functions API independently validates `x-ms-client-principal` and a server-side `CAMPUS_MEMBERSHIP_JSON` allowlist.

Set the following server-side application settings in Azure Static Web Apps:

| Setting | Purpose |
| --- | --- |
| `REPORTS_STORAGE_CONNECTION_STRING` | Azure Table Storage connection string, never exposed to browser code |
| `CAMPUS_MEMBERSHIP_JSON` | JSON array mapping an app-specific Static Web Apps user ID to one campus tenant and roles |
| `CONNECTIVITY_INGEST_ENABLED` | Keep false until a restricted scanner pilot is approved |
| `CONNECTIVITY_ALLOWED_AREAS` | Keep empty unless exact scanner pilot area labels are approved |

Membership format:

```json
[
  {
    "identityProvider": "aad",
    "userId": "STATIC_WEB_APPS_USER_ID",
    "tenantId": "spsu",
    "roles": ["campus-member", "campus-admin"]
  }
]
```

Sign in with the approved Microsoft account and open `https://YOUR-APP/.auth/me`. Copy `clientPrincipal.userId` and `clientPrincipal.identityProvider` into the membership mapping. The identity provider must be `aad`; IDs are specific to this Static Web App and may change if a user is removed and re-added. Roles are `campus-member`, `campus-scanner`, and `campus-admin`. Signing in alone grants no access; the allowlist is the authorization source.

- `campus-member`: create and read reports, read feeds.
- `campus-scanner`: read feeds and submit opt-in Wi-Fi/connectivity observations.
- `campus-admin`: member/scanner capabilities. A moderation/deletion UI is not yet implemented.

The tenant identifier is resolved only from the server-side mapping, never from client input.

## Data isolation and quotas

Reports, Wi-Fi observations and connectivity status use tenant-specific Azure Table partition keys. Legacy global partitions are intentionally not returned by the scoped API; review historic records separately before any migration.

The API quota is 30 reports and 250 Wi-Fi observation rows per tenant per ten-minute window. Changing area labels does not bypass the quota. It remains a query-then-write implementation, so concurrent requests can exceed it; replace it with an atomic distributed rate limiter before broad public traffic.

## Physical retention

The scheduled GitHub workflow runs every 15 minutes and can also be invoked manually. It deletes:
- Reports more than 30 days old.
- Wi-Fi scan observations more than 15 minutes old.
- Connectivity status rows not updated within 15 minutes.

It uses GitHub OIDC and Azure Table Data Plane RBAC, not a storage account key. Configure a GitHub environment named `production-maintenance` with secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` and variable `AZURE_STORAGE_TABLE_ENDPOINT` such as `https://ACCOUNT.table.core.windows.net`.

Create an Entra federated credential scoped to this repository/environment and grant its service principal **Storage Table Data Contributor** only on the storage account. Do not assign subscription-wide Owner/Contributor. Verify a manual run and scheduled run before treating deletion as operational. GitHub schedule latency can delay physical deletion beyond the configured retention threshold; users should not be promised exact deletion at minute 15.

## Monitoring, backup and incident response

The Functions host has Application Insights sampling configuration, but this repository does not provision alert rules, dashboards, backup policies or incident paging. Before a real campus deployment:
- Configure availability checks for the site and `/api/health`.
- Alert on sustained API 5xx responses, storage throttling, failed cleanup runs and unusual storage growth.
- Configure Azure Storage diagnostics and a tested backup/export plus restore process.
- Set Azure Cost Management budgets/alerts. A budget alert does not cap spending.
- Publish a campus escalation contact, moderation process and privacy/removal request path.
- Rotate the storage connection string after suspected exposure.

## Rollback and release gate

Revert a bad application commit on `main` and let CI/CD redeploy. Application rollback does not restore Table Storage records; use the approved backup recovery process.

This branch adds authenticated membership mapping, tenant partitions, tenant-wide quotas, request-body limits, CI-gated production deployment and retention code. It is not ready for unrestricted public submissions until Azure/GitHub settings are configured, moderation/removal is operational, rate limits are concurrency-safe, monitoring and restore are verified, and an authorised campus pilot passes.

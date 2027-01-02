# Production environment (Azure)

Task T3.14 (US-14). This document says how the production environment is set up and released. It contains no secrets: passwords, keys and connection strings live only in Azure App Service settings and in the GitHub `production` environment.

**Status (02/01/2027):** the fourth release (`e8ef72c`, #190) is live. Run [53225854900](https://github.com/ed1thub/the-kk-factor/actions/runs/53225854900) passed all its deployment steps.

| Release | Commit | Checks |
| --- | --- | --- |
| 1, 27/12/2026 | `a79a35f` (#165) | All checks in Section 6 pass. Results: [T3.14 evidence](test-evidence/sprint-3/t3.14-production.md) |
| 2, 28/12/2026 | `ba25a8b` (#177) | Health, HTTP redirect, live updates routes, refused requests without a login, pasting in the article editor (login simulated), and the home, category and article pages at 360, 768 and 1280 px in Chromium, Firefox and WebKit. The other checks in Section 6 were not repeated |
| 3, 28/12/2026 | `f695366` (#181) | Health, HTTP redirect, live updates routes, refused requests without a login, the Appearance menu (login simulated), the featured picture on the six category pages, and the home, Technology, music, radio and login pages in both themes at 360, 768 and 1280 px, with no accessibility violations (axe, embedded frames not scanned), in Chromium, Firefox and WebKit. Music and radio were checked without tracks or featured stations, because production has none yet. The other checks in Section 6 were not repeated |
| 4, 02/01/2027 | `e8ef72c` (#190) | The new CMS (T3.29) and the code audit fixes (T3.24). Health, HTTP redirect, direct API request refused, live updates routes, requests without a login refused. The scripts for the CMS screens (login and API answers simulated) pass in Chromium, Firefox and WebKit, with one limit in WebKit described below. A real radio station, its sound paused from outside the player, shows "Paused" and plays again in the three browsers. Home, Technology, music, radio and login pages in both themes at 360, 768 and 1280 px: no accessibility violations (axe, embedded frames not scanned). The other checks in Section 6, and the CMS with a real login, were not repeated |

**WebKit in release 4.** The live updates script opens 15 pages at once. On production it failed in 2 of 4 such runs in WebKit, because steps, mostly clicks, waited too long. One at a time, all 15 checks passed twice. In Firefox the editor script ran without the paste check, because Firefox gives a simulated paste no data.

| Resource | Name |
| --- | --- |
| Resource group | `rg-kkfactor-production` |
| API app | `kkfactor-api-prd-26457` (on the plan `asp-kkfactor-stg`) |
| Static web app | `swa-kkfactor-prd`, https://gray-field-08d19d800.4.azurestaticapps.net |
| Storage account | `stkkfactorprd26457`, private container `media` |
| Deployment identity | `id-kkfactor-deploy-prd` |
| Database | Atlas project and cluster `kkfactor-production` (free, AWS Sydney), database `kkfactor` |

## 1. Design

Production has the same structure as staging ([staging.md](staging.md), Section 1): Azure Static Web Apps serves the client and forwards `/api` to a linked App Service, with MongoDB Atlas and a private Blob Storage container behind it. The security settings are the same as well ([staging.md](staging.md), Section 3).

| Part | Staging | Production |
| --- | --- | --- |
| App Service plan | `asp-kkfactor-stg` (B1, Linux) | Shared with staging |
| API app, static web app, storage account | Own | Own |
| Database | Atlas project and cluster for staging | Own Atlas project, cluster, user and password |
| Secrets (`MONGODB_URI`, JWT secrets) | Own | Own, never copied from staging |
| Deployment identity | `id-kkfactor-deploy` | Own identity that can deploy only the production API |
| Release | Every merge to `main` | By hand, from `main`, after CI passes |

**Shared plan.** Apps in one App Service plan run on the same virtual machine, and the machine costs the same however many apps it runs [1]. The effects to plan for:

- Heavy load on staging also slows production. Load tests (T3.12) and active security scans (T3.11) are not run during the UAT session or a demonstration.
- Scaling the plan up or out affects both apps.
- Keep the API app stopped while it has no code. An app that cannot start keeps restarting and takes processor time from staging ([evidence](test-evidence/sprint-3/t3.14-production.md), Section 3).
- Do not release to production while a staging deployment is running.
- A release keeps the processor of the plan busy for about 10 minutes, so do not release shortly before or during UAT or a demonstration.
- The plan is in `rg-kkfactor-staging`. Deleting that resource group would take the production API down.

**Address.** Production uses the default HTTPS address of the static web app.

## 2. Create the Azure resources

Run in Azure Cloud Shell (Bash). Names of the API app and the storage account must be unique across Azure, so a number is added.

```bash
RG=rg-kkfactor-production
STG_RG=rg-kkfactor-staging
LOC=australiasoutheast
N=$RANDOM
API=kkfactor-api-prd-$N
SWA=swa-kkfactor-prd
ST=stkkfactorprd$N
SUB=$(az account show --query id -o tsv)

az group create -n $RG -l $LOC

# API on the existing plan
PLAN=$(az appservice plan show -g $STG_RG -n asp-kkfactor-stg --query id -o tsv)
az webapp create -g $RG -n $API --plan "$PLAN" --runtime "NODE:24-lts" --https-only true
az webapp config set -g $RG -n $API --always-on true --http20-enabled true \
  --min-tls-version 1.2 --ftps-state Disabled --startup-file "node src/server.js"
for policy in ftp scm; do
  az resource update -g $RG --name $policy --namespace Microsoft.Web \
    --resource-type basicPublishingCredentialsPolicies --parent sites/$API \
    --set properties.allow=false
done

# Client, linked to the API
az staticwebapp create -g $RG -n $SWA -l eastasia --sku Standard
API_ID=$(az webapp show -g $RG -n $API --query id -o tsv)
az staticwebapp backends link -g $RG -n $SWA --backend-resource-id "$API_ID" --backend-region $LOC
SITE=https://$(az staticwebapp show -g $RG -n $SWA --query defaultHostname -o tsv)

# Private media storage, reached with the API's managed identity
az storage account create -g $RG -n $ST -l $LOC --sku Standard_LRS --kind StorageV2 \
  --https-only true --min-tls-version TLS1_2 --allow-blob-public-access false
az storage container-rm create -g $RG --storage-account $ST -n media --public-access off
ST_ID=$(az storage account show -g $RG -n $ST --query id -o tsv)
MI=$(az webapp identity assign -g $RG -n $API --query principalId -o tsv)
az role assignment create --role "Storage Blob Data Contributor" \
  --assignee-object-id "$MI" --assignee-principal-type ServicePrincipal --scope "$ST_ID"

echo "API=$API"; echo "SITE=$SITE"; echo "ST=$ST"
```

Then stop the API app until the first release (`az webapp stop -g $RG -n $API`), and exclude only `/api/radio/stream/*` from the App Service authentication, as on staging ([staging.md](staging.md), Section 3, radio stream proxy route). Every other direct request must keep returning 401.

```bash
URL="$API_ID/config/authsettingsV2?api-version=2023-12-01"
az rest --method get --url "$URL" \
  | jq '{properties: (.properties | .globalValidation.excludedPaths = ["/api/radio/stream/*"])}' > /tmp/auth.json
az rest --method put --url "$URL" --body @/tmp/auth.json -o none
```

## 3. Database

1. Create a separate Atlas project with a free cluster in AWS Sydney, on the same MongoDB release series as staging (8.0).
2. Create a database user with `readWrite` on the database `kkfactor` only.
3. Add the API's possible outbound addresses to the IP access list, each as a single `/32` address, and never `0.0.0.0/0`:

   ```bash
   az webapp show -g $RG -n $API --query possibleOutboundIpAddresses -o tsv
   ```

## 4. App settings

These settings hold no secret and can be set from Cloud Shell:

```bash
az webapp config appsettings set -g $RG -n $API -o none --settings \
  NODE_ENV=production SCM_DO_BUILD_DURING_DEPLOYMENT=false CLIENT_ORIGIN=$SITE \
  STREAM_PROXY_ORIGIN=https://$API.azurewebsites.net \
  AZURE_STORAGE_MODE=azure AZURE_STORAGE_ACCOUNT_NAME=$ST AZURE_STORAGE_CONTAINER=media \
  EXTERNAL_NEWS_ON_DEMAND_DAILY_LIMIT=100
```

The team lead enters the secrets in the Azure portal (App Service, Environment variables), so that they stay out of the shell history: `MONGODB_URI`, `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (new values, at least 64 characters, different from each other and from staging), and `GUARDIAN_API_KEY`.

**Guardian requests.** The Guardian account shows the daily limit of the key; check it before both environments use the same key. With the default settings, each environment can use 438 requests a day (288 scheduled and 150 on demand), so two would use up to 876. If the key allows 500 a day, set these values on staging when production starts:

| Setting | Staging | Production |
| --- | --- | --- |
| `EXTERNAL_NEWS_REFRESH_MINUTES` | 240 (48 requests a day) | default, 40 (288 requests a day) |
| `EXTERNAL_NEWS_ON_DEMAND_DAILY_LIMIT` | 15 | 100 |
| Most requests a day | 63 | 388 |

Together that is at most 451 requests a day. Restarts add a refresh each.

## 5. Deployment

Workflow: `.github/workflows/deploy-production.yml`. It is started by hand (Actions, Deploy to production, Run workflow, branch `main`). It stops if CI has not passed for the commit, deploys the API, waits until `/api/health` reports that commit with a database connection, checks that a direct request to the API gets 401, and then deploys the client.

The first release is different: Static Web Apps does not forward `/api` to a linked API until something has been deployed to the site [2]. While the site still shows the placeholder page of Azure, the workflow therefore deploys the client before it checks the API.

**Deployment identity** (no password is stored in GitHub):

```bash
ID=id-kkfactor-deploy-prd
az identity create -g $RG -n $ID -l $LOC
az identity federated-credential create -g $RG --identity-name $ID -n github-production \
  --issuer https://token.actions.githubusercontent.com --audiences api://AzureADTokenExchange \
  --subject "repo:ed1thub@152958274/the-kk-factor@1424129467:environment:production"
az role assignment create --role "Website Contributor" \
  --assignee-object-id "$(az identity show -g $RG -n $ID --query principalId -o tsv)" \
  --assignee-principal-type ServicePrincipal --scope "$API_ID"
az identity show -g $RG -n $ID --query "{client:clientId, tenant:tenantId}" -o table
```

**First release.** Start the API app (`az webapp start -g $RG -n $API`) just before the workflow is run.

**GitHub environment** `production` (Settings, Environments): allow deployments from `main` only, then add:

| Name | Kind | Value |
| --- | --- | --- |
| `SITE_URL` | Variable | Address of the static web app, without a slash at the end |
| `API_APP_NAME` | Variable | Name of the API app |
| `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID` | Secret | Identifiers of the production deployment identity |
| `AZURE_STATIC_WEB_APPS_API_TOKEN` | Secret | Portal: Static Web App, Overview, Manage deployment token |

**First data.** After the first deployment, in the API's SSH console, run the seed and then remove the sample articles, which leaves the six categories ([staging.md](staging.md), Section 7). The Admin registers through the public page and is promoted as on staging (Section 8 there). Test accounts are never created in production.

**Going back.** Revert the faulty pull request on `main`, wait for CI, and run the workflow again.

## 6. Checks before release

| Check | Expected | Result |
| --- | --- | --- |
| `/api/health` through the site | Database connected, released commit | Pass |
| Plain HTTP to the site and to the API | 301 to HTTPS | Pass |
| TLS 1.1 to the API | Refused | Pass |
| Direct HTTPS request to the API | 401, except `/api/radio/stream/*` | Pass |
| Anonymous read and list of the media container | Refused | Pass |
| Security headers on the site | Same as staging | Pass |
| Register, log in, log out | Works; cookies are httpOnly and Secure | Pass |
| Six failed logins | 429 on the sixth | Pass |
| Reader on an Admin API | 403 | Pass |
| Article published in the CMS, image upload | Visible on the site | Pass |
| Radio station through the proxy, for more than 45 seconds | Keeps playing | Pass (60 s) |
| Home, radio, music and CMS at 360, 768 and 1280 px | No layout errors | Pass; CMS below desktop width by automated checks (see evidence) |

## 7. Cost

Production adds one Static Web Apps Standard app (AUD 12.79 a month) and a small amount of storage. The shared plan adds nothing. Prices are those recorded in [staging.md](staging.md), Section 5.

## References

[1] Microsoft, "Azure App Service plans," Microsoft Learn. [Online]. Available: https://learn.microsoft.com/azure/app-service/overview-hosting-plans

[2] Microsoft, "Overview of API support in Azure Static Web Apps," Microsoft Learn. [Online]. Available: https://learn.microsoft.com/azure/static-web-apps/apis-overview

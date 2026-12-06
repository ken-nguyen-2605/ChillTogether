# ChillTogether Server Infrastructure (Pulumi + AWS)

Everything the server needs runs on one stack, `prod` (the only environment: this is a class demo).
`pulumi up` creates and deploys it, and `pulumi destroy` removes all of it.

```
Mobile app ──HTTPS / WSS──> CloudFront ──HTTP :4000──> EC2 t3.micro (ECS container instance)
                                                          └─ ECS task: chilltogether-server
                                                                 │
                                                                 └──> DynamoDB (rooms, chat, media cache)
```

| Resource | Details |
|---|---|
| **ECR** `chilltogether-server` | Image built from `server/Dockerfile` on your machine and pushed by `pulumi up`; keeps the last 5 images |
| **DynamoDB** `chilltogether` | Single table (`PK`/`SK` + `GSI1` + TTL). Provisioned 10/10 on table and GSI (inside the always-free 25 RCU/WCU) |
| **ECS cluster** `chilltogether` + service `server` | EC2 launch type, 1 task, container health check, circuit breaker with automatic rollback, ECS Exec enabled |
| **EC2** t3.micro, ECS-optimized Amazon Linux 2023 | Default VPC, `cpuCredits: standard` (never bills CPU surplus), IMDSv2. Not replaced on deploys |
| **Security group** | Port 4000 only from CloudFront (AWS-managed prefix list); SSH only if configured |
| **IAM roles** | Task role: DynamoDB on this table. Execution role: ECR pull, logs, YouTube key. Instance role: ECS agent, Session Manager |
| **SSM parameter** `/chilltogether/youtube-api-key` | SecureString, injected into the container by ECS |
| **CloudWatch Logs** `/ecs/chilltogether/server` | Container logs, kept 7 days |
| **CloudFront** | HTTPS, caching disabled, all viewer headers and query strings forwarded (Socket.IO WebSocket + `X-Guest-Id`) |

There is no Elastic IP: deploys only replace the container, so the instance's public DNS (the
CloudFront origin) stays the same.

## Deploy (GitHub Actions)

Deploys run from **Actions → Deploy Server → Run workflow** on the `main` branch
(`.github/workflows/deploy-server.yml`). Pick a command:

| Command | What it does |
|---|---|
| `preview` | Shows what would change, changes nothing |
| `up` | Builds and pushes the image, creates/updates everything, waits for ECS; prints the API URL in the run summary |
| `destroy` | Deletes the whole stack; also type `destroy` in the confirm box |

`up` waits until the ECS service is running the new task. CloudFront takes a few minutes to deploy
the first time. Put the API URL from the run summary in `mobile/eas.json` as `EXPO_PUBLIC_API_URL`.

### One-time setup (already done unless noted)

| Item | Where |
|---|---|
| GitHub OIDC provider `token.actions.githubusercontent.com` | AWS IAM (shared by the account) |
| IAM role `ChillTogetherPulumiDeploy` | Trust: this repo's `main` branch only. Created from `github-deploy-role/*.json`, see below |
| Repo secret `YOUTUBE_API_KEY` | GitHub → Settings → Secrets and variables → Actions |
| Repo secret `PULUMI_ACCESS_TOKEN` | Create at https://app.pulumi.com/account/tokens, then `gh secret set PULUMI_ACCESS_TOKEN` |
| Repo variable `YOUTUBE_REGION_CODE` (`VN`) | GitHub → Settings → Secrets and variables → Actions → Variables |

The workflow passes `YOUTUBE_API_KEY` to Pulumi as a secret config value; Pulumi stores it in an
SSM SecureString parameter and ECS injects it into the container. `YOUTUBE_REGION_CODE` is passed
as the plain `youtubeRegionCode` config value and becomes the container's `YOUTUBE_REGION_CODE`.
Changing either one takes effect on the next `up` run.

Recreating the deploy role (e.g. in another account; update the account ID in both files first):

```bash
cd server/infra/github-deploy-role
aws iam create-role --role-name ChillTogetherPulumiDeploy --assume-role-policy-document file://trust-policy.json
aws iam put-role-policy --role-name ChillTogetherPulumiDeploy --policy-name pulumi-deploy --policy-document file://permissions-policy.json
```

The role can manage ECR, DynamoDB, ECS, EC2, CloudWatch Logs, and CloudFront, plus IAM roles and
SSM parameters whose names start with `chilltogether`. Because it can create IAM roles, treat it
as highly privileged: only `main` of this private repo can assume it.

The repo uses GitHub's immutable OIDC subject format, so the trust policy matches
`repo:ken-nguyen-2605@168355583/ChillTogether@1460072755:ref:refs/heads/main` (owner and repo IDs
included), not `repo:ken-nguyen-2605/ChillTogether:...`. Check the current format with
`gh api repos/ken-nguyen-2605/ChillTogether/actions/oidc/customization/sub`. A mismatch shows up
in the workflow as "Not authorized to perform sts:AssumeRoleWithWebIdentity".

## Deploy from your machine (optional)

Needs the Pulumi CLI (`pulumi login`), AWS credentials, Docker, and pnpm. The Pulumi AWS provider
does not understand `aws login` sessions directly, so use a `credential_process` profile:

```ini
# ~/.aws/config
[profile pulumi]
region = ap-southeast-1
credential_process = aws configure export-credentials --profile default --format process
```

```bash
cd server/infra
pnpm install
export AWS_PROFILE=pulumi
pulumi config set --secret youtubeApiKey "<your-youtube-api-key>" --stack prod   # local runs only; don't commit it
pulumi preview --stack prod
```

## Redeploy after code changes

Merge to `main`, then run the **Deploy Server** workflow with `up`.

If the server code changed, the image is rebuilt and pushed with a new digest, which creates a new
task definition revision. ECS stops the old container and starts the new one on the same instance
(about 10–30 seconds of downtime, since there is one instance and a fixed host port). If the new
container never passes its health check, ECS rolls back to the previous revision automatically.

Changing `youtubeApiKey`, `musicProvider`, or `youtubeRegionCode` redeploys the same way.

## Logs and shell access (no SSH needed)

```bash
$(pulumi stack output logsCommand)          # aws logs tail ... --follow

# Shell inside the running container (needs the Session Manager plugin):
aws ecs list-tasks --cluster "$(pulumi stack output ecsCluster)" --region ap-southeast-1
# then use the task ID with: pulumi stack output containerShellCommand

# Shell on the EC2 instance itself:
$(pulumi stack output instanceShellCommand)
```

Install the [Session Manager plugin](https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html)
for the two shell commands.

## Optional config

| Key | Default | Purpose |
|---|---|---|
| `instanceType` | `t3.micro` | EC2 size |
| `availabilityZone` | `<region>a` | AZ for the instance (default subnet of the default VPC) |
| `dynamoOnDemand` | `false` | `true` switches the table to PAY_PER_REQUEST (no throttling, billed per request) |
| `musicProvider` | `audius` | `audius` or `none` |
| `youtubeRegionCode` | _(empty)_ | Two-letter region for the trending list, e.g. `VN`. In CI it comes from the `YOUTUBE_REGION_CODE` repo variable |
| `sshKeyName` + `sshAllowedCidr` | _(unset)_ | Existing EC2 key pair name and your IP (e.g. `1.2.3.4/32`) to allow SSH |

## If you stop and start the instance

Stopping and starting the EC2 instance (not rebooting) gives it a new public DNS name, which
breaks the CloudFront origin. Fix it by running the workflow with `up`: it refreshes state from AWS
first, picks up the new DNS name, and points CloudFront at it (takes a few minutes).

## Tear down

Run the workflow with `destroy` and type `destroy` in the confirm box (or `pulumi destroy --stack prod`
locally).

This removes every resource above, including the ECR images, the logs, and the DynamoDB data.
CloudFront takes a few minutes to disable and delete.

## Cost notes

- One t3.micro all month uses the whole 750-hour EC2 free tier (older accounts) or draws from the
  free-plan credits (accounts created after July 2025). Check **Billing → Free Tier** in the console.
- ECS itself is free on the EC2 launch type; you pay only for the instance.
- The instance's public IPv4 address is billed hourly outside the free tier (~$3.6/month).
- DynamoDB in provisioned mode with these capacities is inside the always-free tier.
- CloudWatch Logs and CloudFront usage for this app fit in their always-free tiers.

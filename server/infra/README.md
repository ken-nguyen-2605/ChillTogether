# ChillTogether Serverless Infrastructure (Pulumi + AWS)

Provisions:
- **DynamoDB Single-Table** (`chilltogether-<stage>`): `PK`/`SK` + `GSI1` + TTL (`ttl`)
- **4 Domain-Grouped Lambdas** (`nodejs22.x`, `arm64`): `auth`, `media`, `rooms`, `realtime`
- **API Gateway HTTP API** (`$default` stage with CORS)
- **API Gateway WebSocket API** (`$connect`, `$disconnect`, `$default`)

## Deploy Steps

1. Build the Lambda bundles from the monorepo root:
   ```bash
   pnpm --filter @chilltogether/server run build:lambdas
   ```
2. Install Pulumi dependencies:
   ```bash
   cd server/infra
   pnpm install
   ```
3. Configure secrets & deploy (`ap-southeast-1` by default):
   ```bash
   pulumi stack select dev --create
   pulumi config set --secret jwtSecret "<your-jwt-secret>"
   pulumi config set --secret youtubeApiKey "<your-youtube-api-key>"
   pulumi up
   ```

# ChillTogether Serverless Infrastructure (Pulumi + AWS)

Provisions:
- **DynamoDB Single-Table** (`chilltogether-<stage>`): `PK`/`SK` + `GSI1` + TTL (`ttl`)
- **3 Domain-Grouped Lambdas** (`nodejs22.x`, `arm64`): `media`, `rooms`, `realtime`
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
   pulumi config set --secret youtubeApiKey "<your-youtube-api-key>"
   pulumi up
   ```

Media discovery is public. Room HTTP requests carry an `X-Guest-Id` header; WebSocket connections pass the same ID as `guest_id` in the connection URL. The mobile app creates and keeps a guest ID locally, without account setup. HTTP and WebSocket requests must use the same ID so the room host remains consistent.

# Docker Deployment

The full SafeOS Guardian stack runs from one command. Compose builds the images,
starts Ollama, downloads and caches the vision models, then starts the API and UI
in dependency order.

```bash
cd safeos
cp .env.example .env        # optional: fill in only the keys you want
docker compose up -d --build
```

Then open:

| Service | URL | Notes |
| --- | --- | --- |
| UI (Guardian) | http://localhost:3000 | Next.js static export served by nginx |
| API | http://localhost:3001 | Express + Socket.io + BullMQ |
| API health | http://localhost:3001/health | Used by the container healthcheck |
| Ollama | http://localhost:11434 | Local vision-model inference |

These ports are published on `127.0.0.1`, so they answer on this computer only;
Redis (the `with-redis` profile) is not published at all. To serve other
devices, use the production file below, where only Caddy publishes ports.

## Run from prebuilt images (no build)

To run SafeOS without cloning the repo or building anything, use the published
GHCR images. This pulls `ghcr.io/framerslab/safeos-api` and `…/safeos-ui`:

```bash
curl -O https://raw.githubusercontent.com/framerslab/safeos/master/docker-compose.ghcr.yml
docker compose -f docker-compose.ghcr.yml up -d
```

Pin a version with `SAFEOS_TAG` (default `latest`); add `-f docker-compose.gpu.yml`
on an NVIDIA host. The images are published from `master` by
`.github/workflows/docker-publish.yml` for `linux/amd64` and `linux/arm64`, so a
64-bit Raspberry Pi (or any arm64 host) pulls the same tags as a PC. A pull
request that changes the Dockerfile or anything copied into the images builds
both images for both platforms without pushing. GitHub's free standard Linux
runners build each platform natively, with `ubuntu-24.04` for `linux/amd64` and
`ubuntu-24.04-arm` for `linux/arm64`. This avoids the QEMU illegal instruction
that stalled some arm64 dependency installs.
[GitHub-hosted runner reference](https://docs.github.com/en/actions/reference/runners/github-hosted-runners#standard-github-hosted-runners-for-public-repositories)

On `master`, each build pushes its image by digest. The publish job joins the
two digests under `latest` and the commit tag. The `safeos-ui` image bakes in
`http://localhost:3001` for local use. A production deployment builds the UI
with its own API URL because Next.js inlines `NEXT_PUBLIC_*` at build time.

## What `up` does, in order

Compose gates each service on the previous one so a cold start is deterministic:

```
ollama (healthy)
  -> ollama-pull   downloads the configured models into the cache, then exits 0
       -> api      boots; ensureModels() finds the models already cached, so it
                   does not block, and the healthcheck on /health passes
            -> ui  nginx serves the static export once the API is healthy
```

`ollama-pull` is a one-shot container. On the first run it downloads the models;
on later runs `ollama pull` is a fast no-op because the layers are already in the
`ollama-models` volume.

## Architecture

- **Backend** (`src/`): runs the TypeScript sources directly through `tsx`. The
  package is ESM (`"type": "module"`) with bundler-style extensionless imports
  (`moduleResolution: "bundler"`), so the compiled `dist/` is not runnable by
  `node` on its own. `tsx` is the same runtime `npm run dev` uses. No backend
  compile step is needed for the image.
- **Frontend** (`apps/guardian-ui`): a Next.js static export (`output: 'export'`).
  `next build` emits `out/`, which nginx serves. `next start` does not serve an
  exported app and is not used.
- **Ollama**: serves the local vision models. Models live in the named volume
  `ollama-models` so they survive restarts and rebuilds.

## Models

The server asks two models ([`src/lib/ollama/client.ts`](../src/lib/ollama/client.ts)):
`moondream` takes a first look at each frame, and `llava:7b` a closer one when the
first finds a concern. The downloads are the sizes ollama.com lists for
[`moondream`](https://ollama.com/library/moondream) and [`llava:7b`](https://ollama.com/library/llava).

| Model | Tier | Download | RAM | Pulled by default |
| --- | --- | --- | --- | --- |
| `moondream` | triage | 1.7 GB | ~2 GB | yes |
| `llava:7b` | analysis | 4.7 GB | ~8 GB | yes |

[`src/lib/ollama/models.ts`](../src/lib/ollama/models.ts) also lists
`llama3.2-vision:11b`, but the server never asks it, so pulling it only fills the disk.

### Choosing which models to cache

Set `OLLAMA_MODELS` in `.env` (space or comma separated):

```env
# Minimal: pre-pull the first look only (1.7 GB). The API still pulls llava:7b
# itself when it starts and finds Ollama (src/api/server.ts).
OLLAMA_MODELS=moondream

# Default: the first look and the closer one (6.4 GB)
OLLAMA_MODELS=moondream llava:7b
```

Pull or add models later without restarting the stack:

```bash
# Through the running Ollama container
docker compose exec ollama ollama pull llava:7b

# Or, on a host that has the ollama CLI
OLLAMA_MODELS="moondream llava:7b" ./scripts/pull-ollama-models.sh
```

## GPU

The base stack runs Ollama on CPU, which works everywhere including macOS. On a
Linux host with an NVIDIA GPU and the NVIDIA Container Toolkit, layer the GPU
override on top:

```bash
docker compose -f docker-compose.yml -f docker-compose.gpu.yml up -d --build
```

## Optional services

```bash
# Redis (BullMQ scaling / rate limiting)
docker compose --profile with-redis up -d
```

## Building images individually

Each stage in the [`Dockerfile`](../Dockerfile) is a named target:

```bash
docker build --target backend     -t safeos-api .
docker build --target frontend    -t safeos-ui \
  --build-arg NEXT_PUBLIC_API_URL=https://api.example.com \
  --build-arg NEXT_PUBLIC_WS_URL=wss://api.example.com .
docker build --target development -t safeos-dev .
```

The backend and development targets install the committed root lockfile with
`npm ci --legacy-peer-deps`. The frontend and development targets install the
committed web app lockfile with `npm ci`.

`NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_WS_URL` are inlined into the frontend
bundle at build time, so pass them as build args when the API is not on
`http://localhost:3001`.

## Production

`docker-compose.prod.yml` fronts the API with Caddy (automatic HTTPS) and runs the
same `ollama` + `ollama-pull` model-caching flow. Caddy is the only service with
published ports (80 and 443); the API and Ollama stay on the compose network.
Set `SAFEOS_DOMAIN` and `CORS_ORIGIN` in `.env`, then:

```bash
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml logs -f
```

The production UI is published separately as a static site (GitHub Pages at
safeos.sh). To self-host the UI as well, build the static export with
`NEXT_PUBLIC_API_URL` set to the public API URL and serve it from a static host
(Option A in [DEPLOYMENT.md](./DEPLOYMENT.md)) or from a second site in the
`Caddyfile`. The base `docker-compose.yml` publishes its `ui` service on
`127.0.0.1` only. The full production steps, from installing Docker to checking
the HTTPS endpoint, are in [DEPLOYMENT.md](./DEPLOYMENT.md#production-server-with-docker-compose).

## Browser-side models

The PWA runs person and animal detection through TensorFlow.js COCO-SSD.
After setup, choose **Download detection model** on Security, Wildlife, or
Settings → Models. The browser downloads about 19 MB from Google model storage
and saves the manifest and weights in Cache Storage. Both detection pages share
that model; no separate scene classifier is downloaded. Failed downloads can be
retried. Offline starts need a completed app installation and saved model, and
stop being available if the browser clears or evicts those caches. These weights
are independent of Ollama and need no server-side download.

## Useful commands

```bash
docker compose ps                       # service status
docker compose logs -f api              # follow backend logs
docker compose logs -f ollama-pull      # watch model downloads
docker compose exec ollama ollama list  # what is cached
docker compose down                     # stop (keeps volumes/models)
docker compose down -v                  # stop and delete volumes (re-downloads models)
```

## Troubleshooting

- **UI can't reach the API.** `NEXT_PUBLIC_API_URL` is baked at build time. If you
  changed it, rebuild the UI: `docker compose up -d --build ui`.
- **`api` never becomes healthy.** Check `docker compose logs api`. If it is stuck
  pulling a model, confirm `ollama-pull` finished: `docker compose logs ollama-pull`.
- **Out of memory on `llava:7b`.** Drop back to
  `OLLAMA_MODELS=moondream` or give the host more RAM.
- **Slow inference on CPU.** Expected. Use the GPU override on an NVIDIA host, or
  rely on the cloud fallback by setting `OPENROUTER_API_KEY` / `OPENAI_API_KEY` /
  `ANTHROPIC_API_KEY`.

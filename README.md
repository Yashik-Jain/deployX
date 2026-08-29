# Vercel Prototype Project

This repository is a small prototype of a Vercel-like deployment flow. At the current stage, it contains three separate Node.js services working together to:

- receive a Git repository URL,
- start a build container in AWS ECS,
- build the project inside that container,
- upload the generated static output to S3,
- serve the deployed output through a reverse proxy based on a subdomain.

This is a working prototype and not a full production deployment system.

## Project Structure

- `api-server/` — API layer that accepts project creation requests and triggers the build task.
- `build-server/` — Docker-based build environment used by ECS to clone and build the repository.
- `s3-reverse-proxy/` — Reverse proxy that maps request subdomains to the generated S3 output.

## Current Runtime Components

### 1. API Server
Location: `api-server/index.js`

This service:

- starts an Express app on port `9000`,
- creates a Socket.IO server on port `9001`,
- listens to Redis log messages for a project,
- exposes a `POST /project` endpoint,
- starts an ECS Fargate task for the build job.

It also creates a random slug for every new project and returns a URL like:

- `http://<project-slug>.localhost:8000`

### 2. Build Server
Location: `build-server/`

This is the container used by ECS. It includes:

- `Dockerfile` — creates the Ubuntu-based build image,
- `main.sh` — clones the target Git repository,
- `script.js` — runs `npm install` and `npm run build`, then uploads files to S3.

The build container is expected to clone a project repository into `/home/app/output` and run the build there.

### 3. S3 Reverse Proxy
Location: `s3-reverse-proxy/index.js`

This service:

- runs an Express app on port `8000`,
- reads the request hostname,
- extracts the first hostname segment as the project slug,
- proxies requests to the corresponding S3 output folder.

Example:

- request: `http://abc123.localhost:8000/`
- resolved path: `https://vercel-demo-1.s3.eu-north-1.amazonaws.com/__outputs/abc123/`

If the request path is `/`, it appends `index.html` before proxying the request.

---

## Request and Build Flow

### High-level Flow

```mermaid
flowchart LR
    A[User sends Git URL] --> B[api-server /project]
    B --> C[Generate project slug]
    C --> D[Run ECS Fargate task]
    D --> E[build-server container starts]
    E --> F[Clone Git repository]
    F --> G[npm install && npm run build]
    G --> H[Upload dist files to S3]
    H --> I[Reverse proxy resolves subdomain to S3 output]
    I --> J[Browser loads project at project-slug.localhost]
```

### Detailed Sequence Flow

```mermaid
sequenceDiagram
    participant U as User / Client
    participant A as api-server
    participant E as AWS ECS
    participant B as build-server container
    participant R as Redis
    participant S as S3 Bucket
    participant P as s3-reverse-proxy

    U->>A: POST /project with gitURL
    A->>A: generateSlug()
    A->>E: RunTaskCommand with builder-task
    E->>B: Start container with GIT_REPOSITORY__URL + PROJECT_ID
    B->>B: git clone <repo>
    B->>B: npm install && npm run build
    B->>R: publish logs to logs:<PROJECT_ID>
    B->>S: Upload files from output/dist to __outputs/<PROJECT_ID>/
    A->>U: Return queued response with URL
    U->>P: Request http://<slug>.localhost:8000
    P->>S: Proxy to __outputs/<slug>/
    S-->>U: Serve built files
```

---

## Working Details

### API Server Functionality

The API server uses Express and starts with:

- Express app on port `9000`
- Socket.IO server on port `9001`
- Redis subscriber connection

It creates a basic socket channel subscription flow:

- client emits `subscribe`
- server joins that room
- server sends a message event back to the connected socket when logs are published

`api-server` also subscribes to Redis channels matching:

- `logs:*`

When a log message is received for a project, it broadcasts it to the matching socket room.

### Build Server Functionality

The build server is launched in a Docker container created by AWS ECS.

The execution flow is:

1. `main.sh` receives `GIT_REPOSITORY__URL` from environment.
2. It clones the repository into `/home/app/output`.
3. It executes `node script.js`.
4. `script.js` runs the actual project build:
   - `npm install`
   - `npm run build`
5. It reads files from the generated `dist` directory.
6. It uploads each file to S3 bucket `vercel-demo-1` under the path:
   - `__outputs/<PROJECT_ID>/...`
7. It publishes status logs to Redis channel:
   - `logs:<PROJECT_ID>`

### Reverse Proxy Functionality

The reverse proxy does not do a complex routing table or DNS registry. It simply uses the incoming hostname:

- `hostname = req.hostname`
- `subdomain = hostname.split('.')[0]`

Then it proxies requests to:

- `https://vercel-demo-1.s3.eu-north-1.amazonaws.com/__outputs/<subdomain>`

This means each generated project is effectively served from its own S3 output folder.

---

## Data and Service Interaction

The project currently depends on these external systems:

- AWS ECS for running the build container
- AWS S3 for storing built project files
- Redis / Valkey for build log streaming
- Socket.IO for live project logs to the client

### Redis Log Streaming

The build server publishes log events like:

- `Build Started....`
- `Build Complete`
- `Starting to Upload`
- `Uploaded <file>`
- `Done`

The API server subscribes to the same Redis channel pattern and forwards those messages to the matching socket room for the client.

---

## Startup and Runtime Summary

### API Server

- Start point: `api-server/index.js`
- Port: `9000`
- Socket server: `9001`

### Reverse Proxy

- Start point: `s3-reverse-proxy/index.js`
- Port: `8000`

### Build Server

- Build image is created from `build-server/Dockerfile`
- Entry point is `build-server/main.sh`
- Actual build logic is inside `build-server/script.js`

---

## Current Status

This repository is currently in an early prototype stage. The code demonstrates the core idea of a deployment pipeline, but it is not a complete production platform.

The current implementation includes:

- project creation trigger,
- ECS task launch,
- repository clone,
- build execution,
- S3 artifact upload,
- subdomain-based reverse proxy,
- Redis log streaming via Socket.IO.

The current implementation also includes some direct environment and configuration values embedded in the source, such as:

- AWS credentials in the server and build scripts,
- Redis connection details in the Node services,
- ECS cluster and task configuration values.

This is the state of the project as it exists right now.

---

## Important Note

This README reflects the code that is currently present in the repository and does not speculate on future features or incomplete planned modules.

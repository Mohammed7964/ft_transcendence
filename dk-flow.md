# dk/ explained with flow diagrams

The whole Docker part in 7 pictures. Read them in order: each one answers one question.

1. What happens when I type `make`?
2. What runs, and who can talk to whom?
3. In what order do the containers start?
4. Where does each request go? (page, API, knowledge, WhatsApp)
5. Where do the secrets come from?
6. What data survives `make down` and `make fclean`?
7. How is each image built?

---

## 1. What happens when I type `make`

```mermaid
flowchart TD
    A["You type: make"] --> B["Root Makefile<br/>$(MAKE) -C dk all"]
    B --> C["dk/Makefile: all"]
    C --> D["up needs setup"]
    D --> E["setup"]
    E --> F["python3 scripts/setup_env.py"]
    F --> F1["read .env.example<br/>(every key + defaults)"]
    F1 --> F2["read dk/.env<br/>(your values win)"]
    F2 --> F3["empty secret?<br/>fill with 64 random chars"]
    F3 --> F4["build DATABASE_URL<br/>@postgres:5432"]
    F4 --> F5["write dk/.env (chmod 600)"]
    E --> G["docker volume create ai_service_data"]
    F5 --> H["up: docker compose up --build -d -V"]
    G --> H
    H --> I["Compose reads dk/.env<br/>and fills every ${VAR}"]
    I --> J["build 4 images, pull 3 images"]
    J --> K["start 7 containers<br/>in depends_on order"]
    K --> L["open https://localhost:5173"]
```

| Flag | Meaning |
| --- | --- |
| `--build` | build the 4 images that have a Dockerfile (cache skips unchanged steps) |
| `-d` | run in the background |
| `-V` | new `node_modules` volume, so new packages are seen |

---

## 2. What runs, and who can talk to whom

Only nginx has a port. Containers find each other by **service name** (`backend`, `postgres`...) because Docker gives each network its own DNS.

```mermaid
flowchart TB
    browser["Your browser<br/>https://localhost:5173"]

    subgraph FN["frontend_net"]
        nginx["nginx<br/>port 5173 → 443"]
        frontend["frontend<br/>Vite :5173"]
    end

    subgraph BOTH["on both networks"]
        backend["backend<br/>NestJS :3000"]
        ai["ai-service<br/>FastAPI :8000"]
    end

    subgraph BN["backend_net"]
        postgres[("postgres<br/>main data")]
        rag[("ai-rag-db<br/>knowledge vectors")]
        waha["waha<br/>WhatsApp gateway"]
    end

    browser -->|HTTPS| nginx
    nginx -->|"/"| frontend
    nginx -->|"/api/"| backend
    nginx -->|"/api/knowledge/"| ai
    backend -->|Prisma| postgres
    backend -->|start session, QR| waha
    ai -->|search| rag
    ai -->|bookings, listings| backend
    waha <-->|"webhook + replies"| ai
```

- **frontend_net**: what nginx can reach.
- **backend_net**: the data side. nginx is **not** on it, so nobody from outside can reach the databases or WAHA.
- **backend** and **ai-service** are on both, because they connect the two sides.

---

## 3. In what order the containers start

```mermaid
flowchart LR
    postgres[("postgres")] -->|"healthy<br/>(pg_isready)"| backend
    backend --> ai["ai-service"]
    rag[("ai-rag-db")] --> ai
    ai --> waha
    frontend --> nginx
    backend --> nginx
    ai --> nginx
```

- Arrow = "must start first".
- Only **postgres → backend** waits for **healthy**: the backend starts only when `pg_isready` says the database accepts connections. The other arrows only wait for the container to be **started**.
- `restart: unless-stopped`: if a container crashes, or Docker or the PC restarts, Docker starts it again. Only `make down` keeps it stopped.

---

## 4. Where each request goes

### 4a. Opening the site

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as nginx
    participant F as frontend (Vite)
    B->>N: GET https://localhost:5173/
    N->>F: proxy_pass http://frontend:5173
    F-->>N: React app
    N-->>B: React app
    Note over B,F: Vite hot reload uses a WebSocket<br/>(Upgrade + Connection headers in nginx)
```

### 4b. An API call: the CRM loads the leads

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as nginx
    participant API as backend
    participant DB as postgres
    B->>N: GET /api/leads (Authorization: Bearer token)
    Note over N: cut /api: proxy_pass http://backend:3000/<br/>add X-Forwarded-For + X-Real-IP
    N->>API: GET /leads
    API->>API: AuthenticationGuard checks the token
    API->>DB: SELECT leads of this organization
    DB-->>API: rows
    API-->>N: JSON
    N-->>B: JSON
```

`X-Forwarded-For` carries the **real IP** of the user. Without it, the backend sees nginx's IP for everyone, so the login limits would be shared by all users.

### 4c. The knowledge API: nginx asks the backend first

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as nginx
    participant API as backend
    participant AI as ai-service
    B->>N: POST /api/knowledge/preview
    N->>API: GET /internal/ai/knowledge/access<br/>X-Knowledge-Purpose: preview
    alt user not allowed
        API-->>N: 401 or 403
        N-->>B: 401 or 403 (stops here)
    else user allowed
        API-->>N: 204 + X-Knowledge-Token (valid 5 min)
        Note over N: remove the user's Cookie<br/>Authorization: Bearer knowledge-token<br/>cut /api
        N->>AI: POST /knowledge/preview
        AI-->>N: answer streamed (proxy_buffering off)
        N-->>B: answer, word by word
    end
```

The AI service never sees the user's real login: only a 5-minute token made for this one purpose.

### 4d. A WhatsApp message (no browser, no nginx)

```mermaid
sequenceDiagram
    participant C as Customer phone
    participant W as waha
    participant AI as ai-service
    participant API as backend
    participant DB as postgres
    C->>W: WhatsApp message
    W->>AI: POST /whatsapp/webhook<br/>X-Webhook-Secret
    AI->>AI: check the secret
    AI->>API: contact, lead, listings, free slots (BACKEND_URL)
    API->>DB: read / write
    API-->>AI: data
    AI->>W: send the reply
    W->>C: WhatsApp reply
```

This all happens inside `backend_net`, by service name. The customer never touches nginx.

---

## 5. Where the secrets come from

```mermaid
flowchart TD
    EX[".env.example<br/>(in git, secrets empty)"] --> PY["setup_env.py"]
    OLD["dk/.env already there?<br/>its values win"] --> PY
    PY --> ENV["dk/.env<br/>(NOT in git, chmod 600)"]
    ENV --> CMP["docker compose<br/>replaces ${VAR}"]
    CMP --> BE["backend<br/>16 vars: DB, JWT, email,<br/>Google, WAHA, AI token"]
    CMP --> PG["postgres<br/>user, password, db"]
    CMP --> AIS["ai-service<br/>Gemini, WAHA, RAG, AI token"]
    CMP --> RG["ai-rag-db<br/>AI_RAG_PASSWORD"]
    CMP --> WH["waha<br/>WAHA keys + webhook secret"]
    CMP --> FE["frontend<br/>VITE_API_URL only<br/>(no secret: it goes to the browser)"]
```

| How it is written | If the value is empty |
| --- | --- |
| `${X}` | becomes empty |
| `${X:-default}` | uses `default` |
| `${X:?Run make setup}` | Compose refuses to start |

---

## 6. What data survives

```mermaid
flowchart LR
    subgraph V["Named volumes"]
        db[("db_data<br/>users, leads,<br/>properties, visits")]
        rag[("ai_rag_data<br/>knowledge")]
        ws[("waha_sessions<br/>linked phone")]
        ai[("ai_service_data<br/>chat history<br/>external")]
    end
    down["make down"] -.->|keeps| V
    fclean["make fclean<br/>down -v --rmi local"] -->|deletes| db
    fclean -->|deletes| rag
    fclean -->|deletes| ws
    fclean -.->|keeps, external| ai
```

Other volumes in the compose file:

| Written | Kind | Why |
| --- | --- | --- |
| `../apps/backend:/app` | bind mount | your code inside the container: save a file, the server reloads |
| `/app/node_modules` | anonymous volume | keeps the container's packages, not your PC's |
| `../database/schema.sql:/docker-entrypoint-initdb.d/...` | file | Postgres runs it **only the first time**, when `db_data` is empty |

---

## 7. How each image is built

```mermaid
flowchart TD
    subgraph BEI["backend.Dockerfile (context apps/backend)"]
        b1["FROM oven/bun:1"] --> b2["apt-get install openssl<br/>(Prisma needs it)"]
        b2 --> b3["COPY package.json bun.lock"]
        b3 --> b4["bun install --frozen-lockfile"]
        b4 --> b5["COPY . ."]
        b5 --> b6["CMD prisma generate<br/>&& bun run start:dev"]
    end
    subgraph FEI["frontend.Dockerfile (context apps/frontend)"]
        f1["FROM oven/bun:1"] --> f2["COPY package.json bun.lock"]
        f2 --> f3["bun install"]
        f3 --> f4["COPY . ."]
        f4 --> f5["CMD bun run dev --host 0.0.0.0"]
    end
    subgraph NGI["nginx.Dockerfile (context dk/nginx)"]
        n1["FROM nginx:1.27-alpine"] --> n2["openssl req -x509<br/>self-signed certificate"]
        n2 --> n3["COPY nginx.conf"]
    end
```

- **Packages are installed before `COPY . .`**: Docker caches each step, so changing your code does not reinstall the packages.
- **`--host 0.0.0.0`**: Vite listens on every network card, so nginx (another container) can reach it.
- **Self-signed certificate**: made when the image is built. That is why the browser warns once.
- **`.dockerignore`**: `node_modules`, `dist`, `.env`, logs (and `uploads/` for the backend) are never sent to Docker, so builds are fast and no secret goes into an image.

---

## nginx in one table

| URL starts with | Goes to | Special |
| --- | --- | --- |
| `/api/knowledge/` | `ai-service:8000` | backend check first (`auth_request`), `/api` cut |
| `/api/` | `backend:3000` | `/api` cut by the `/` at the end of `proxy_pass` |
| `/` | `frontend:5173` | WebSocket allowed for hot reload |
| plain `http://` | redirect to `https://` | `error_page 497` |
| body over 6 MB | refused (413) | `client_max_body_size 6m` |

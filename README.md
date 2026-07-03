# Chronos: Distributed Job Scheduler

Chronos is a production-inspired, highly reliable distributed job scheduling and background execution platform. It is engineered with a modular clean architecture featuring a **FastAPI** backend API, a concurrent **Python daemon worker process**, and an interactive real-time **React** frontend dashboard. It utilizes **PostgreSQL** for database persistence and atomic locking concurrency management.

---

## Architecture Diagram

```mermaid
graph TD
    User([User Browser]) <-->|React Dashboard SPA| Frontend[Vite + React SPA]
    Frontend <-->|REST APIs & JWT Auth| Backend[FastAPI Server]
    
    subgraph FastAPI API Layer
        Backend -->|SQLAlchemy ORM| Postgres[(PostgreSQL DB)]
    end

    subgraph Distributed Worker Pools
        Worker1[Python Daemon Worker 1] <-->|Atomic Claim SKIP LOCKED| Postgres
        Worker2[Python Daemon Worker 2] <-->|Atomic Claim SKIP LOCKED| Postgres
        
        Worker1 -->|Heartbeat Log| Postgres
        Worker2 -->|Heartbeat Log| Postgres
        
        Worker1 -.->|Task Running| Exec1[Thread 1: sleep/http/calc]
        Worker1 -.->|Task Running| Exec2[Thread 2: sleep/http/calc]
    end
```

---

## Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    users {
        uuid id PK
        string email UK
        string hashed_password
        string full_name
        timestamp created_at
        timestamp updated_at
    }
    organizations {
        uuid id PK
        string name
        uuid owner_id FK
        timestamp created_at
    }
    projects {
        uuid id PK
        string name
        text description
        uuid organization_id FK
        uuid created_by FK
        timestamp created_at
        timestamp updated_at
    }
    queues {
        uuid id PK
        string name UK
        text description
        integer priority
        integer max_concurrency
        boolean is_paused
        uuid project_id FK
        uuid retry_policy_id FK
        timestamp created_at
        timestamp updated_at
    }
    retry_policies {
        uuid id PK
        string name
        string type
        integer base_delay_seconds
        integer max_retries
        float backoff_factor
        timestamp created_at
    }
    jobs {
        uuid id PK
        json payload
        string status
        integer priority
        integer retry_count
        timestamp run_at
        string cron_expression
        uuid parent_job_id FK
        uuid project_id FK
        uuid queue_id FK
        uuid retry_policy_id FK
        timestamp created_at
        timestamp updated_at
    }
    job_executions {
        uuid id PK
        uuid job_id FK
        uuid worker_id FK
        string status
        timestamp started_at
        timestamp finished_at
        integer duration_ms
        text error_message
        integer attempt
    }
    workers {
        uuid id PK
        string hostname
        string ip_address
        string status
        integer current_concurrency
        integer max_concurrency
        timestamp last_heartbeat
        timestamp created_at
    }
    worker_heartbeats {
        uuid id PK
        uuid worker_id FK
        float cpu_usage
        float memory_usage
        integer active_jobs_count
        timestamp timestamp
    }
    job_logs {
        uuid id PK
        uuid job_id FK
        uuid execution_id FK
        string level
        text message
        timestamp timestamp
    }
    dead_letter_queue {
        uuid id PK
        uuid job_id FK UK
        timestamp failed_at
        text failure_reason
    }

    users ||--o{ organizations : owns
    organizations ||--o{ projects : contains
    users ||--o{ projects : creates
    projects ||--o{ queues : contains
    projects ||--o{ jobs : contains
    queues ||--o{ jobs : handles
    queues }o--o| retry_policies : default
    jobs }o--o| retry_policies : override
    jobs ||--o{ job_executions : runs
    workers ||--o{ job_executions : executes
    workers ||--o{ worker_heartbeats : logs
    jobs ||--o{ job_logs : records
    job_executions ||--o{ job_logs : tracks
    jobs ||--o| dead_letter_queue : triggers
```

---

## Design Decisions & Trade-Offs

### 1. Relational-Database-Backed Queuing (PostgreSQL `SKIP LOCKED`)
*   **Trade-Off**: Traditional queue brokers like Redis (BullMQ) or RabbitMQ are built for high throughput. However, backing our queue with **PostgreSQL** allows us to maintain **ACID consistency** across jobs, projects, organizations, worker state logs, and retry attempts in a single transactional unit.
*   **Implementation**: We avoid polling race conditions and duplicate executions using the `SELECT FOR UPDATE SKIP LOCKED` locking protocol. This allows multiple concurrent workers to lock separate pending records immediately without blocking each other.

### 2. Queue Concurrency Management via CTEs
*   **Trade-Off**: Ensuring that queues do not exceed their configured concurrency limits can introduce heavy synchronization requirements. 
*   **Implementation**: We solve this cleanly inside the PostgreSQL claim transaction using a single CTE query that evaluates active job counts per queue, filters out queues that are paused or at full capacity, and atomically claims the next job. This removes the need for distributed locks.

### 3. Graceful Shutdown & Failure Recovery
*   **Trade-Off**: Abruptly terminating worker instances leaves running jobs in an orphaned, locked status (`RUNNING` or `CLAIMED`).
*   **Implementation**: Workers intercept `SIGINT`/`SIGTERM` signals, immediately halt polling, wait up to 10 seconds for active threads to complete execution, and automatically re-queue (`QUEUED`) any unfinished jobs in a final cleanup transaction.

---

## API Documentation

### 1. Authentication
*   `POST /api/v1/auth/signup`: Create a user account (automatically generates a default organization, default project, and default queue).
*   `POST /api/v1/auth/login`: Authenticate username/password (OAuth2 Form).
*   `POST /api/v1/auth/login-json`: Authenticate via JSON payload.
*   `GET /api/v1/auth/me`: Fetch authenticated user profile details.

### 2. Projects
*   `GET /api/v1/projects/`: List user projects.
*   `POST /api/v1/projects/`: Create a new project.
*   `PUT /api/v1/projects/{project_id}`: Edit project details.
*   `DELETE /api/v1/projects/{project_id}`: Remove a project.

### 3. Queues & Retry Policies
*   `GET /api/v1/queues/?project_id={id}`: List project queues.
*   `POST /api/v1/queues/`: Create a queue.
*   `PUT /api/v1/queues/{queue_id}`: Edit queue parameters (pause, resume, concurrency, default retry policy).
*   `GET /api/v1/queues/{queue_id}/stats`: Fetch queue processing statistics.
*   `POST /api/v1/queues/retry-policies`: Declare a new retry policy (Fixed, Linear, Exponential).
*   `GET /api/v1/queues/retry-policies`: List available retry backoff rules.

### 4. Jobs
*   `POST /api/v1/jobs/`: Schedule a job (supports immediate, delayed, and recurring cron configurations).
*   `POST /api/v1/jobs/batch`: Bulk schedule multiple jobs.
*   `GET /api/v1/jobs/?project_id={id}`: Retrieve project jobs with status filters.
*   `GET /api/v1/jobs/{job_id}`: Retrieve comprehensive job details, logs, and execution attempts.
*   `POST /api/v1/jobs/{job_id}/cancel`: Cancel a scheduled or queued job.

### 5. Dead Letter Queue (DLQ)
*   `GET /api/v1/dlq/?project_id={id}`: List all failed jobs and reasons.
*   `POST /api/v1/dlq/{dlq_id}/retry`: Manually push a failed job back into its execution queue.
*   `DELETE /api/v1/dlq/{dlq_id}`: Permanently delete a failed job record.

### 6. Workers & Metrics
*   `GET /api/v1/workers/`: List all registered worker daemons.
*   `GET /api/v1/metrics/overview?project_id={id}`: Fetch high-level statistics for dashboard counters.
*   `GET /api/v1/metrics/dashboard?project_id={id}`: Fetch throughput history and worker utilization indices.

---

## Setup & Running Instructions

### Prerequisites
1. **Node.js** (v18+) and **npm** (v9+)
2. **Python** (3.10+) with `venv`
3. **WSL (Ubuntu)** with PostgreSQL installed.

---

### Step 1: Start PostgreSQL inside WSL
Boot up PostgreSQL inside your WSL distribution:
```bash
wsl -d Ubuntu-22.04 -u root service postgresql start
```
Verify PostgreSQL is ready to accept connections:
```bash
wsl -d Ubuntu-22.04 -u postgres pg_isready
```

If you haven't created the database yet, run these commands inside WSL postgres to configure the user and schema:
```bash
wsl -d Ubuntu-22.04 -u postgres psql -c "CREATE DATABASE scheduler;"
wsl -d Ubuntu-22.04 -u postgres psql -c "CREATE USER scheduler_user WITH ENCRYPTED PASSWORD 'scheduler_pass';"
wsl -d Ubuntu-22.04 -u postgres psql -c "GRANT ALL PRIVILEGES ON DATABASE scheduler TO scheduler_user;"
```

---

### Step 2: Setup & Run FastAPI Backend
1. Open a terminal, navigate to `backend/`:
   ```bash
   cd backend
   ```
2. Activate the python virtual environment:
   * **Windows Powershell**:
     ```powershell
     .\venv\Scripts\Activate.ps1
     ```
   * **Linux/WSL/macOS**:
     ```bash
     source venv/bin/activate
     ```
3. Run the FastAPI development server:
   ```bash
   uvicorn app.main:app --reload --port 8000
   ```
   *The server automatically connects to PostgreSQL and instantiates all database tables.*
   *The Swagger API documentation will be available at [http://localhost:8000/docs](http://localhost:8000/docs).*

---

### Step 3: Run Python Background Worker(s)
Open a new terminal, navigate to `backend/`, activate the virtual environment, and execute the worker manager process:
```bash
$env:PYTHONPATH="."  # Windows PowerShell
python app/worker/manager.py 5
```
*(The integer argument `5` sets the worker thread concurrency limit).*

---

### Step 4: Setup & Run React Frontend
1. Open a new terminal, navigate to `frontend/`:
   ```bash
   cd frontend
   ```
2. Install npm dependencies (if not already done):
   ```bash
   npm install
   ```
3. Run the Vite development server:
   ```bash
   npm run dev
   ```
4. Access the dashboard in your web browser at [http://localhost:5173](http://localhost:5173).

---

### Step 5: Running Tests
To verify job claiming, backoff timers, and cron parsing algorithms:
```bash
cd backend
$env:PYTHONPATH="."  # Windows PowerShell
.\venv\Scripts\pytest tests/
```

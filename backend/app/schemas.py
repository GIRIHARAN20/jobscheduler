from datetime import datetime
from typing import Any, Dict, List, Optional
from uuid import UUID
from pydantic import BaseModel, EmailStr, Field, ConfigDict

# --- Auth & User ---
class UserBase(BaseModel):
    email: EmailStr
    full_name: Optional[str] = None

class UserCreate(UserBase):
    password: str

class UserLogin(BaseModel):
    email: EmailStr
    password: str

class UserOut(UserBase):
    id: UUID
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

class Token(BaseModel):
    access_token: str
    token_type: str

class TokenData(BaseModel):
    user_id: Optional[str] = None

# --- Organization ---
class OrganizationCreate(BaseModel):
    name: str

class OrganizationOut(BaseModel):
    id: UUID
    name: str
    owner_id: UUID
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

# --- Project ---
class ProjectCreate(BaseModel):
    name: str
    description: Optional[str] = None
    organization_id: UUID

class ProjectUpdate(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None

class ProjectOut(BaseModel):
    id: UUID
    name: str
    description: Optional[str] = None
    organization_id: UUID
    created_by: Optional[UUID] = None
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

# --- Retry Policy ---
class RetryPolicyCreate(BaseModel):
    name: str
    type: str = Field(..., description="FIXED, LINEAR, or EXPONENTIAL")
    base_delay_seconds: int = Field(5, ge=1)
    max_retries: int = Field(3, ge=0)
    backoff_factor: float = Field(2.0, ge=1.0)

class RetryPolicyOut(RetryPolicyCreate):
    id: UUID
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

# --- Queue ---
class QueueCreate(BaseModel):
    name: str = Field(..., pattern="^[a-zA-Z0-9-_]+$")
    description: Optional[str] = None
    priority: int = Field(1, ge=1, le=10)
    max_concurrency: int = Field(5, ge=1)
    project_id: UUID
    retry_policy_id: Optional[UUID] = None

class QueueUpdate(BaseModel):
    description: Optional[str] = None
    priority: Optional[int] = Field(None, ge=1, le=10)
    max_concurrency: Optional[int] = Field(None, ge=1)
    is_paused: Optional[bool] = None
    retry_policy_id: Optional[UUID] = None

class QueueOut(BaseModel):
    id: UUID
    name: str
    description: Optional[str] = None
    priority: int
    max_concurrency: int
    is_paused: bool
    project_id: UUID
    retry_policy_id: Optional[UUID] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

class QueueStats(BaseModel):
    total_jobs: int
    queued_jobs: int
    running_jobs: int
    completed_jobs: int
    failed_jobs: int
    active_workers_count: int
    throughput_per_minute: float

# --- Job ---
class JobCreate(BaseModel):
    payload: Dict[str, Any]
    priority: int = 0
    queue_id: UUID
    run_after_seconds: Optional[int] = Field(None, description="Delay in seconds")
    cron_expression: Optional[str] = Field(None, description="Optional cron schedule")
    retry_policy_id: Optional[UUID] = Field(None, description="Override queue policy")

class JobUpdate(BaseModel):
    status: Optional[str] = None
    priority: Optional[int] = None
    run_at: Optional[datetime] = None

class JobOut(BaseModel):
    id: UUID
    payload: Dict[str, Any]
    status: str
    priority: int
    retry_count: int
    run_at: datetime
    cron_expression: Optional[str] = None
    parent_job_id: Optional[UUID] = None
    project_id: UUID
    queue_id: UUID
    retry_policy_id: Optional[UUID] = None
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)

# --- Job Execution ---
class JobExecutionOut(BaseModel):
    id: UUID
    job_id: UUID
    worker_id: Optional[UUID] = None
    status: str
    started_at: datetime
    finished_at: Optional[datetime] = None
    duration_ms: Optional[int] = None
    error_message: Optional[str] = None
    attempt: int

    model_config = ConfigDict(from_attributes=True)

# --- Worker ---
class WorkerOut(BaseModel):
    id: UUID
    hostname: str
    ip_address: str
    status: str
    current_concurrency: int
    max_concurrency: int
    last_heartbeat: datetime
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)

class WorkerHeartbeatCreate(BaseModel):
    cpu_usage: float
    memory_usage: float
    active_jobs_count: int

# --- Job Log ---
class JobLogOut(BaseModel):
    id: UUID
    job_id: UUID
    execution_id: Optional[UUID] = None
    level: str
    message: str
    timestamp: datetime

    model_config = ConfigDict(from_attributes=True)

# --- Dead Letter Queue ---
class DeadLetterQueueOut(BaseModel):
    id: UUID
    job_id: UUID
    failed_at: datetime
    failure_reason: Optional[str] = None
    job: JobOut

    model_config = ConfigDict(from_attributes=True)

# --- Complete Job Details (includes history and logs) ---
class JobDetailsOut(JobOut):
    executions: List[JobExecutionOut] = []
    logs: List[JobLogOut] = []
    queue_name: str

    model_config = ConfigDict(from_attributes=True)

# --- Dashboard & Metrics ---
class SystemOverviewMetrics(BaseModel):
    total_jobs: int
    running_jobs: int
    failed_jobs: int
    completed_jobs: int
    active_workers: int
    queue_health: Dict[str, str] # queue_name -> "HEALTHY" / "DEGRADED"

class ThroughputMetric(BaseModel):
    timestamp: datetime
    processed_count: int
    failed_count: int

class MetricsOut(BaseModel):
    throughput: List[ThroughputMetric]
    worker_utilization: float
    average_duration_ms: float
    failure_rate: float
    retry_rate: float

from datetime import datetime, timezone, timedelta
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func
from app.core.database import get_db
from app.models import Queue, Project, User, Job, Worker, JobExecution, RetryPolicy
from app.schemas import QueueCreate, QueueOut, QueueUpdate, QueueStats, RetryPolicyCreate, RetryPolicyOut
from app.api.deps import get_current_user

router = APIRouter()

# --- Retry Policy endpoints ---
@router.post("/retry-policies", response_model=RetryPolicyOut)
def create_retry_policy(
    policy_in: RetryPolicyCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    policy = RetryPolicy(
        name=policy_in.name,
        type=policy_in.type,
        base_delay_seconds=policy_in.base_delay_seconds,
        max_retries=policy_in.max_retries,
        backoff_factor=policy_in.backoff_factor
    )
    db.add(policy)
    db.commit()
    db.refresh(policy)
    return policy

@router.get("/retry-policies", response_model=List[RetryPolicyOut])
def read_retry_policies(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    return db.query(RetryPolicy).all()

# --- Queue endpoints ---
@router.get("/", response_model=List[QueueOut])
def read_queues(
    project_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Verify project belongs to user
    project = db.query(Project).filter(Project.id == project_id, Project.created_by == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
        
    return db.query(Queue).filter(Queue.project_id == project_id).all()

@router.post("/", response_model=QueueOut)
def create_queue(
    queue_in: QueueCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Verify project
    project = db.query(Project).filter(Project.id == queue_in.project_id, Project.created_by == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
        
    # Check if duplicate name in project
    existing = db.query(Queue).filter(Queue.project_id == queue_in.project_id, Queue.name == queue_in.name).first()
    if existing:
        raise HTTPException(status_code=400, detail="Queue with this name already exists in this project")

    queue = Queue(
        name=queue_in.name,
        description=queue_in.description,
        priority=queue_in.priority,
        max_concurrency=queue_in.max_concurrency,
        project_id=queue_in.project_id,
        retry_policy_id=queue_in.retry_policy_id
    )
    db.add(queue)
    db.commit()
    db.refresh(queue)
    return queue

@router.get("/{queue_id}", response_model=QueueOut)
def read_queue(
    queue_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    queue = db.query(Queue).join(Project).filter(Queue.id == queue_id, Project.created_by == current_user.id).first()
    if not queue:
        raise HTTPException(status_code=404, detail="Queue not found")
    return queue

@router.put("/{queue_id}", response_model=QueueOut)
def update_queue(
    queue_id: str,
    queue_in: QueueUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    queue = db.query(Queue).join(Project).filter(Queue.id == queue_id, Project.created_by == current_user.id).first()
    if not queue:
        raise HTTPException(status_code=404, detail="Queue not found")
        
    if queue_in.description is not None:
        queue.description = queue_in.description
    if queue_in.priority is not None:
        queue.priority = queue_in.priority
    if queue_in.max_concurrency is not None:
        queue.max_concurrency = queue_in.max_concurrency
    if queue_in.is_paused is not None:
        queue.is_paused = queue_in.is_paused
    if queue_in.retry_policy_id is not None:
        queue.retry_policy_id = queue_in.retry_policy_id
        
    db.commit()
    db.refresh(queue)
    return queue

@router.get("/{queue_id}/stats", response_model=QueueStats)
def read_queue_stats(
    queue_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Verify access
    queue = db.query(Queue).join(Project).filter(Queue.id == queue_id, Project.created_by == current_user.id).first()
    if not queue:
        raise HTTPException(status_code=404, detail="Queue not found")
        
    # Count stats
    total = db.query(func.count(Job.id)).filter(Job.queue_id == queue_id).scalar()
    queued = db.query(func.count(Job.id)).filter(Job.queue_id == queue_id, Job.status.in_(["QUEUED", "SCHEDULED"])).scalar()
    running = db.query(func.count(Job.id)).filter(Job.queue_id == queue_id, Job.status.in_(["CLAIMED", "RUNNING"])).scalar()
    completed = db.query(func.count(Job.id)).filter(Job.queue_id == queue_id, Job.status == "COMPLETED").scalar()
    failed = db.query(func.count(Job.id)).filter(Job.queue_id == queue_id, Job.status == "FAILED").scalar()
    
    # Active workers
    time_limit = datetime.now(timezone.utc) - timedelta(seconds=30)
    active_workers = db.query(func.count(Worker.id)).filter(
        Worker.status == "ACTIVE",
        Worker.last_heartbeat >= time_limit
    ).scalar()
    
    # Calculate throughput: completed jobs in the last 5 minutes
    five_min_ago = datetime.now(timezone.utc) - timedelta(minutes=5)
    recent_completed = db.query(func.count(JobExecution.id)).join(Job).filter(
        Job.queue_id == queue_id,
        JobExecution.status == "COMPLETED",
        JobExecution.finished_at >= five_min_ago
    ).scalar()
    
    throughput = recent_completed / 5.0  # completed per minute
    
    return {
        "total_jobs": total,
        "queued_jobs": queued,
        "running_jobs": running,
        "completed_jobs": completed,
        "failed_jobs": failed,
        "active_workers_count": active_workers,
        "throughput_per_minute": throughput
    }

@router.delete("/{queue_id}", status_code=204)
def delete_queue(
    queue_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    queue = db.query(Queue).join(Project).filter(Queue.id == queue_id, Project.created_by == current_user.id).first()
    if not queue:
        raise HTTPException(status_code=404, detail="Queue not found")
        
    db.delete(queue)
    db.commit()
    return

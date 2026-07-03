from datetime import datetime, timezone, timedelta
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import desc
from croniter import croniter
from app.core.database import get_db
from app.models import Job, Queue, Project, User, JobLog, JobExecution
from app.schemas import JobCreate, JobOut, JobDetailsOut
from app.api.deps import get_current_user

router = APIRouter()

def get_next_cron_run(cron_expr: str) -> datetime:
    try:
        now = datetime.now(timezone.utc)
        iter = croniter(cron_expr, now)
        return iter.get_next(datetime)
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Invalid cron expression: {str(e)}")

@router.post("/", response_model=JobOut)
def create_job(
    job_in: JobCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Verify queue access
    queue = db.query(Queue).join(Project).filter(Queue.id == job_in.queue_id, Project.created_by == current_user.id).first()
    if not queue:
        raise HTTPException(status_code=404, detail="Queue not found")
        
    # Calculate run_at
    run_at = datetime.now(timezone.utc)
    status_str = "QUEUED"

    if job_in.run_after_seconds is not None:
        run_at = run_at + timedelta(seconds=job_in.run_after_seconds)
        status_str = "SCHEDULED"
        
    if job_in.cron_expression:
        run_at = get_next_cron_run(job_in.cron_expression)
        status_str = "SCHEDULED"
        
    job = Job(
        payload=job_in.payload,
        status=status_str,
        priority=job_in.priority,
        run_at=run_at,
        cron_expression=job_in.cron_expression,
        project_id=queue.project_id,
        queue_id=job_in.queue_id,
        retry_policy_id=job_in.retry_policy_id
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    
    # Write initial log
    log = JobLog(
        job_id=job.id,
        level="INFO",
        message=f"Job created successfully with status {status_str} and priority {job.priority}."
    )
    db.add(log)
    db.commit()
    
    return job

@router.post("/batch", response_model=List[JobOut])
def create_batch_jobs(
    jobs_in: List[JobCreate],
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    created_jobs = []
    
    for job_in in jobs_in:
        # Verify queue
        queue = db.query(Queue).join(Project).filter(Queue.id == job_in.queue_id, Project.created_by == current_user.id).first()
        if not queue:
            raise HTTPException(status_code=404, detail=f"Queue not found: {job_in.queue_id}")
            
        run_at = datetime.now(timezone.utc)
        status_str = "QUEUED"

        if job_in.run_after_seconds is not None:
            run_at = run_at + timedelta(seconds=job_in.run_after_seconds)
            status_str = "SCHEDULED"
            
        if job_in.cron_expression:
            run_at = get_next_cron_run(job_in.cron_expression)
            status_str = "SCHEDULED"
            
        job = Job(
            payload=job_in.payload,
            status=status_str,
            priority=job_in.priority,
            run_at=run_at,
            cron_expression=job_in.cron_expression,
            project_id=queue.project_id,
            queue_id=job_in.queue_id,
            retry_policy_id=job_in.retry_policy_id
        )
        db.add(job)
        created_jobs.append(job)
        
    db.commit()
    
    for job in created_jobs:
        db.refresh(job)
        log = JobLog(
            job_id=job.id,
            level="INFO",
            message=f"Batch job created with status {job.status}."
        )
        db.add(log)
    db.commit()
    
    return created_jobs

@router.get("/", response_model=List[JobOut])
def read_jobs(
    project_id: str,
    queue_id: Optional[str] = None,
    status: Optional[str] = None,
    skip: int = 0,
    limit: int = 100,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Verify project
    project = db.query(Project).filter(Project.id == project_id, Project.created_by == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
        
    query = db.query(Job).filter(Job.project_id == project_id)
    
    if queue_id:
        query = query.filter(Job.queue_id == queue_id)
    if status:
        query = query.filter(Job.status == status)
    if search:
        # Simple JSON check
        query = query.filter(Job.payload.cast(String).contains(search))
        
    jobs = query.order_by(desc(Job.created_at)).offset(skip).limit(limit).all()
    return jobs

@router.get("/{job_id}", response_model=JobDetailsOut)
def read_job_details(
    job_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Retrieve job and verify project ownership
    job = db.query(Job).join(Project).filter(Job.id == job_id, Project.created_by == current_user.id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
        
    # Get associated executions and logs
    executions = db.query(JobExecution).filter(JobExecution.job_id == job_id).order_by(desc(JobExecution.started_at)).all()
    logs = db.query(JobLog).filter(JobLog.job_id == job_id).order_by(desc(JobLog.timestamp)).all()
    
    # Get queue name
    queue_name = job.queue.name
    
    return {
        "id": job.id,
        "payload": job.payload,
        "status": job.status,
        "priority": job.priority,
        "retry_count": job.retry_count,
        "run_at": job.run_at,
        "cron_expression": job.cron_expression,
        "parent_job_id": job.parent_job_id,
        "project_id": job.project_id,
        "queue_id": job.queue_id,
        "retry_policy_id": job.retry_policy_id,
        "created_at": job.created_at,
        "updated_at": job.updated_at,
        "executions": executions,
        "logs": logs,
        "queue_name": queue_name
    }

@router.post("/{job_id}/cancel", response_model=JobOut)
def cancel_job(
    job_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    job = db.query(Job).join(Project).filter(Job.id == job_id, Project.created_by == current_user.id).first()
    if not job:
        raise HTTPException(status_code=404, detail="Job not found")
        
    if job.status not in ["QUEUED", "SCHEDULED"]:
        raise HTTPException(status_code=400, detail=f"Cannot cancel a job in {job.status} state.")
        
    job.status = "FAILED"
    db.commit()
    db.refresh(job)
    
    log = JobLog(
        job_id=job.id,
        level="WARNING",
        message="Job cancelled by user request."
    )
    db.add(log)
    db.commit()
    
    return job

from datetime import datetime, timezone, timedelta
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import func, desc
from app.core.database import get_db
from app.models import Job, Project, User, Worker, JobExecution, Queue
from app.schemas import SystemOverviewMetrics, MetricsOut, ThroughputMetric
from app.api.deps import get_current_user

router = APIRouter()

@router.get("/overview", response_model=SystemOverviewMetrics)
def read_system_overview(
    project_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Verify project
    project = db.query(Project).filter(Project.id == project_id, Project.created_by == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
        
    total = db.query(func.count(Job.id)).filter(Job.project_id == project_id).scalar()
    # In running we include CLAIMED as well
    running = db.query(func.count(Job.id)).filter(
        Job.project_id == project_id,
        Job.status.in_(["CLAIMED", "RUNNING"])
    ).scalar()
    failed = db.query(func.count(Job.id)).filter(Job.project_id == project_id, Job.status == "FAILED").scalar()
    completed = db.query(func.count(Job.id)).filter(Job.project_id == project_id, Job.status == "COMPLETED").scalar()
    
    # Active workers
    time_limit = datetime.now(timezone.utc) - timedelta(seconds=30)
    active_workers = db.query(func.count(Worker.id)).filter(
        Worker.status == "ACTIVE",
        Worker.last_heartbeat >= time_limit
    ).scalar()
    
    # Queue Health Status
    queues = db.query(Queue).filter(Queue.project_id == project_id).all()
    queue_health = {}
    
    for q in queues:
        # Check failed rate in last 1 hour
        one_hour_ago = datetime.now(timezone.utc) - timedelta(hours=1)
        total_recent = db.query(func.count(JobExecution.id)).join(Job).filter(
            Job.queue_id == q.id,
            JobExecution.started_at >= one_hour_ago
        ).scalar()
        
        if total_recent == 0:
            queue_health[q.name] = "HEALTHY"
            continue
            
        failed_recent = db.query(func.count(JobExecution.id)).join(Job).filter(
            Job.queue_id == q.id,
            JobExecution.started_at >= one_hour_ago,
            JobExecution.status == "FAILED"
        ).scalar()
        
        failure_rate = (failed_recent / total_recent) * 100
        if failure_rate > 20:
            queue_health[q.name] = "DEGRADED"
        else:
            queue_health[q.name] = "HEALTHY"
            
    return {
        "total_jobs": total,
        "running_jobs": running,
        "failed_jobs": failed,
        "completed_jobs": completed,
        "active_workers": active_workers,
        "queue_health": queue_health
    }

@router.get("/dashboard", response_model=MetricsOut)
def read_dashboard_metrics(
    project_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Verify project
    project = db.query(Project).filter(Project.id == project_id, Project.created_by == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
        
    # Throughput of the last 15 minutes grouped by minute
    now = datetime.now(timezone.utc)
    throughput_list = []
    
    # Query database for recent job executions
    ten_min_ago = now - timedelta(minutes=10)
    
    results = db.query(
        func.date_trunc('minute', JobExecution.finished_at).label('minute'),
        func.count(func.distinct(JobExecution.id)).label('count'),
        func.count(func.distinct(JobExecution.id)).filter(JobExecution.status == "FAILED").label('failed')
    ).join(Job).filter(
        Job.project_id == project_id,
        JobExecution.finished_at >= ten_min_ago
    ).group_by('minute').order_by('minute').all()
    
    # Build dictionary of results
    db_metrics = {r.minute.replace(tzinfo=timezone.utc): (r.count, r.failed) for r in results if r.minute}
    
    # Pre-populate list of 10 minutes to guarantee smooth graph
    for i in range(10):
        minute_time = (now - timedelta(minutes=9 - i)).replace(second=0, microsecond=0)
        matching_key = None
        for key in db_metrics:
            if abs((key - minute_time).total_seconds()) < 60:
                matching_key = key
                break
                
        if matching_key:
            count, failed = db_metrics[matching_key]
            throughput_list.append({
                "timestamp": minute_time,
                "processed_count": count,
                "failed_count": failed
            })
        else:
            throughput_list.append({
                "timestamp": minute_time,
                "processed_count": 0,
                "failed_count": 0
            })
            
    # Calculate global metrics
    # Avg duration
    avg_duration = db.query(func.avg(JobExecution.duration_ms)).join(Job).filter(
        Job.project_id == project_id,
        JobExecution.status == "COMPLETED"
    ).scalar() or 0.0
    
    # Failures vs successes
    total_execs = db.query(func.count(JobExecution.id)).join(Job).filter(Job.project_id == project_id).scalar() or 1
    failed_execs = db.query(func.count(JobExecution.id)).join(Job).filter(
        Job.project_id == project_id,
        JobExecution.status == "FAILED"
    ).scalar()
    failure_rate = (failed_execs / total_execs) * 100
    
    # Retries rate (jobs that have retry_count > 0 / total jobs)
    total_jobs = db.query(func.count(Job.id)).filter(Job.project_id == project_id).scalar() or 1
    retried_jobs = db.query(func.count(Job.id)).filter(Job.project_id == project_id, Job.retry_count > 0).scalar()
    retry_rate = (retried_jobs / total_jobs) * 100
    
    # Worker utilization
    # active workers / total workers max concurrency
    active_workers = db.query(Worker).filter(Worker.status == "ACTIVE").all()
    total_capacity = sum([w.max_concurrency for w in active_workers]) or 1
    current_load = sum([w.current_concurrency for w in active_workers])
    worker_utilization = (current_load / total_capacity) * 100
    
    return {
        "throughput": throughput_list,
        "worker_utilization": worker_utilization,
        "average_duration_ms": float(avg_duration),
        "failure_rate": failure_rate,
        "retry_rate": retry_rate
    }

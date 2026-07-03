from datetime import datetime, timezone, timedelta
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.models import Worker, WorkerHeartbeat, User
from app.schemas import WorkerOut, WorkerHeartbeatCreate
from app.api.deps import get_current_user
import uuid

router = APIRouter()

@router.get("/", response_model=List[WorkerOut])
def read_workers(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Set worker status to DEAD if heartbeat is older than 60 seconds
    dead_threshold = datetime.now(timezone.utc) - timedelta(seconds=60)
    db.query(Worker).filter(
        Worker.status == "ACTIVE",
        Worker.last_heartbeat < dead_threshold
    ).update({"status": "DEAD"})
    db.commit()
    
    return db.query(Worker).order_by(Worker.last_heartbeat.desc()).all()

@router.post("/register", response_model=WorkerOut)
def register_worker(
    hostname: str,
    ip_address: str,
    max_concurrency: int = 5,
    db: Session = Depends(get_db)
):
    # Look for existing worker by hostname + IP
    worker = db.query(Worker).filter(
        Worker.hostname == hostname,
        Worker.ip_address == ip_address
    ).first()
    
    if worker:
        worker.status = "ACTIVE"
        worker.last_heartbeat = datetime.now(timezone.utc)
        worker.max_concurrency = max_concurrency
    else:
        worker = Worker(
            hostname=hostname,
            ip_address=ip_address,
            status="ACTIVE",
            max_concurrency=max_concurrency
        )
        db.add(worker)
        
    db.commit()
    db.refresh(worker)
    return worker

@router.post("/{worker_id}/heartbeat")
def record_heartbeat(
    worker_id: str,
    heartbeat_in: WorkerHeartbeatCreate,
    db: Session = Depends(get_db)
):
    worker = db.query(Worker).filter(Worker.id == worker_id).first()
    if not worker:
        raise HTTPException(status_code=404, detail="Worker not found")
        
    worker.status = "ACTIVE"
    worker.last_heartbeat = datetime.now(timezone.utc)
    worker.current_concurrency = heartbeat_in.active_jobs_count
    
    heartbeat = WorkerHeartbeat(
        worker_id=worker.id,
        cpu_usage=heartbeat_in.cpu_usage,
        memory_usage=heartbeat_in.memory_usage,
        active_jobs_count=heartbeat_in.active_jobs_count
    )
    db.add(heartbeat)
    db.commit()
    return {"status": "success"}

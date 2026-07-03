from datetime import datetime, timezone
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from sqlalchemy import desc
from app.core.database import get_db
from app.models import DeadLetterQueue, Job, Project, User, JobLog
from app.schemas import DeadLetterQueueOut
from app.api.deps import get_current_user

router = APIRouter()

@router.get("/", response_model=List[DeadLetterQueueOut])
def read_dlq(
    project_id: str,
    skip: int = 0,
    limit: int = 100,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    # Verify project
    project = db.query(Project).filter(Project.id == project_id, Project.created_by == current_user.id).first()
    if not project:
        raise HTTPException(status_code=404, detail="Project not found")
        
    entries = db.query(DeadLetterQueue).join(Job).filter(
        Job.project_id == project_id
    ).order_by(desc(DeadLetterQueue.failed_at)).offset(skip).limit(limit).all()
    return entries

@router.post("/{dlq_id}/retry", response_model=DeadLetterQueueOut)
def retry_dlq_job(
    dlq_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    entry = db.query(DeadLetterQueue).join(Job).join(Project).filter(
        DeadLetterQueue.id == dlq_id,
        Project.created_by == current_user.id
    ).first()
    
    if not entry:
        raise HTTPException(status_code=404, detail="Dead Letter Queue entry not found")
        
    job = entry.job
    # Reset job for execution
    job.status = "QUEUED"
    job.retry_count = 0
    job.run_at = datetime.now(timezone.utc)
    
    log = JobLog(
        job_id=job.id,
        level="INFO",
        message="Manual retry triggered from Dead Letter Queue."
    )
    db.add(log)
    
    # Delete from DLQ
    db.delete(entry)
    db.commit()
    
    return entry

@router.delete("/{dlq_id}", status_code=204)
def delete_dlq_job(
    dlq_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user)
):
    entry = db.query(DeadLetterQueue).join(Job).join(Project).filter(
        DeadLetterQueue.id == dlq_id,
        Project.created_by == current_user.id
    ).first()
    
    if not entry:
        raise HTTPException(status_code=404, detail="Dead Letter Queue entry not found")
        
    # Delete the job (and by cascade the DLQ entry and executions)
    db.delete(entry.job)
    db.commit()
    return

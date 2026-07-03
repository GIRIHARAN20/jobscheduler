import time
import httpx
from datetime import datetime, timezone, timedelta
from sqlalchemy.orm import Session
from sqlalchemy import text
from croniter import croniter
from app.models import Job, JobExecution, JobLog, DeadLetterQueue, Queue, RetryPolicy

def get_next_cron_run(cron_expr: str) -> datetime:
    iter = croniter(cron_expr, datetime.now(timezone.utc))
    return iter.get_next(datetime)

def calculate_backoff(policy: RetryPolicy, attempt: int) -> int:
    if not policy:
        return 5 # Default 5 seconds
        
    if policy.type == "FIXED":
        return policy.base_delay_seconds
    elif policy.type == "LINEAR":
        return policy.base_delay_seconds * attempt
    elif policy.type == "EXPONENTIAL":
        return int(policy.base_delay_seconds * (policy.backoff_factor ** (attempt - 1)))
        
    return policy.base_delay_seconds

def execute_job(db: Session, job_id: str, worker_id: str):
    db.begin_nested() # Create a nested savepoint for this job transaction
    
    # 1. Fetch job and update to RUNNING
    job = db.query(Job).filter(Job.id == job_id).first()
    if not job:
        db.rollback()
        return
        
    attempt = job.retry_count + 1
    
    # Create execution record
    execution = JobExecution(
        job_id=job.id,
        worker_id=worker_id,
        status="RUNNING",
        started_at=datetime.now(timezone.utc),
        attempt=attempt
    )
    db.add(execution)
    db.commit() # Commit execution record creation
    db.refresh(execution)
    
    # Update job status to RUNNING
    job.status = "RUNNING"
    job.updated_at = datetime.now(timezone.utc)
    
    log = JobLog(
        job_id=job.id,
        execution_id=execution.id,
        level="INFO",
        message=f"Job picked up by worker. Status set to RUNNING. Attempt {attempt}."
    )
    db.add(log)
    db.commit()
    
    start_time = time.perf_counter()
    error_msg = None
    success = False
    
    # 2. Execute target action
    try:
        payload = job.payload or {}
        job_type = payload.get("type", "sleep")
        
        if job_type == "sleep":
            duration = float(payload.get("duration", 2.0))
            time.sleep(duration)
            success = True
            
        elif job_type == "http":
            url = payload.get("url")
            method = payload.get("method", "GET").upper()
            headers = payload.get("headers", {})
            data = payload.get("data", None)
            
            with httpx.Client(timeout=10.0) as client:
                if method == "GET":
                    r = client.get(url, headers=headers)
                elif method == "POST":
                    r = client.post(url, headers=headers, json=data)
                else:
                    raise ValueError(f"Unsupported HTTP method: {method}")
                
                r.raise_for_status()
            success = True
            
        elif job_type == "calculate":
            # Simulate CPU intensive task
            limit = int(payload.get("limit", 1000000))
            total = 0
            for i in range(limit):
                total += i
            success = True
            
        elif job_type == "error":
            # Explicit failure testing
            raise RuntimeError(payload.get("message", "Simulated job failure for testing."))
            
        else:
            raise ValueError(f"Unknown job type: {job_type}")
            
    except Exception as e:
        error_msg = str(e)
        success = False
        
    duration_ms = int((time.perf_counter() - start_time) * 1000)
    
    # 3. Handle Completion or Failure
    execution.finished_at = datetime.now(timezone.utc)
    execution.duration_ms = duration_ms
    
    if success:
        execution.status = "COMPLETED"
        job.updated_at = datetime.now(timezone.utc)
        
        # Write success log
        log_msg = f"Job executed successfully in {duration_ms} ms."
        db.add(JobLog(job_id=job.id, execution_id=execution.id, level="INFO", message=log_msg))
        
        # If recurring (cron), schedule next run
        if job.cron_expression:
            try:
                next_run = get_next_cron_run(job.cron_expression)
                job.status = "SCHEDULED"
                job.run_at = next_run
                job.retry_count = 0  # Reset retry count for next cycle
                db.add(JobLog(job_id=job.id, level="INFO", message=f"Rescheduled recurring job for next cron run at {next_run}."))
            except Exception as cron_err:
                job.status = "FAILED"
                db.add(JobLog(job_id=job.id, level="ERROR", message=f"Failed to parse cron expression: {str(cron_err)}. Job marked FAILED."))
        else:
            job.status = "COMPLETED"
            
    else:
        # Failure logic
        execution.status = "FAILED"
        execution.error_message = error_msg
        
        # Resolve retry policy
        policy = job.retry_policy
        if not policy:
            policy = job.queue.retry_policy
            
        max_retries = policy.max_retries if policy else 3
        
        if job.retry_count < max_retries:
            # Schedule retry
            delay = calculate_backoff(policy, attempt)
            next_run = datetime.now(timezone.utc) + timedelta(seconds=delay)
            
            job.status = "SCHEDULED"
            job.retry_count += 1
            job.run_at = next_run
            job.updated_at = datetime.now(timezone.utc)
            
            log_msg = f"Job execution failed: {error_msg}. Retrying in {delay} seconds (Attempt {job.retry_count} of {max_retries})."
            db.add(JobLog(job_id=job.id, execution_id=execution.id, level="WARNING", message=log_msg))
        else:
            # Permanent failure
            job.status = "FAILED"
            job.updated_at = datetime.now(timezone.utc)
            
            log_msg = f"Job execution failed permanently: {error_msg}. Retries exhausted ({max_retries}). Moving to Dead Letter Queue."
            db.add(JobLog(job_id=job.id, execution_id=execution.id, level="ERROR", message=log_msg))
            
            # Add to DLQ
            dlq_entry = DeadLetterQueue(
                job_id=job.id,
                failure_reason=error_msg
            )
            db.add(dlq_entry)
            
    db.commit()

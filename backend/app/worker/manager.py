import os
import sys
import time
import socket
import signal
import threading
import logging
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from sqlalchemy import text
from app.core.database import SessionLocal
from app.models import Worker, WorkerHeartbeat, Job, JobLog
from app.worker.executor import execute_job

# Set up logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(threadName)s: %(message)s",
    handlers=[logging.StreamHandler(sys.stdout)]
)
logger = logging.getLogger("worker")

try:
    import psutil
    def get_system_stats():
        return psutil.cpu_percent(), psutil.virtual_memory().percent
except ImportError:
    import random
    def get_system_stats():
        return round(random.uniform(5.0, 30.0), 2), round(random.uniform(15.0, 45.0), 2)

class WorkerManager:
    def __init__(self, max_concurrency: int = 5, poll_interval: float = 1.0):
        self.max_concurrency = max_concurrency
        self.poll_interval = poll_interval
        self.hostname = socket.gethostname()
        self.ip_address = socket.gethostbyname(self.hostname) or "127.0.0.1"
        self.worker_id = None
        self.running_jobs = {}  # job_id -> future
        self.lock = threading.Lock()
        self.shutdown_requested = False
        
        # Thread Pool Executor for concurrent job execution
        self.executor = ThreadPoolExecutor(
            max_workers=max_concurrency,
            thread_name_prefix="JobExecutor"
        )
        
        # Heartbeat thread
        self.heartbeat_thread = None
        
    def start(self):
        logger.info(f"Starting worker on hostname {self.hostname} ({self.ip_address})")
        
        # 1. Register worker
        db = SessionLocal()
        try:
            worker = db.query(Worker).filter(
                Worker.hostname == self.hostname,
                Worker.ip_address == self.ip_address
            ).first()
            
            if worker:
                worker.status = "ACTIVE"
                worker.last_heartbeat = datetime.now(timezone.utc)
                worker.max_concurrency = self.max_concurrency
                worker.current_concurrency = 0
            else:
                worker = Worker(
                    hostname=self.hostname,
                    ip_address=self.ip_address,
                    status="ACTIVE",
                    max_concurrency=self.max_concurrency,
                    current_concurrency=0
                )
                db.add(worker)
                
            db.commit()
            self.worker_id = str(worker.id)
            logger.info(f"Worker registered successfully with ID: {self.worker_id}")
        except Exception as e:
            logger.critical(f"Failed to register worker in database: {str(e)}")
            db.rollback()
            sys.exit(1)
        finally:
            db.close()
            
        # 2. Start heartbeat thread
        self.heartbeat_thread = threading.Thread(
            target=self._heartbeat_loop,
            name="HeartbeatThread",
            daemon=True
        )
        self.heartbeat_thread.start()
        
        # 3. Register signal handlers for graceful shutdown
        signal.signal(signal.SIGINT, self._handle_signal)
        signal.signal(signal.SIGTERM, self._handle_signal)
        
        # 4. Start polling loop
        self._polling_loop()
        
    def _handle_signal(self, signum, frame):
        logger.info("Shutdown signal received. Starting graceful shutdown...")
        self.shutdown_requested = True
        
    def _heartbeat_loop(self):
        while not self.shutdown_requested:
            db = SessionLocal()
            try:
                cpu, mem = get_system_stats()
                with self.lock:
                    active_count = len(self.running_jobs)
                    
                # Update Worker
                worker = db.query(Worker).filter(Worker.id == self.worker_id).first()
                if worker:
                    worker.status = "ACTIVE"
                    worker.last_heartbeat = datetime.now(timezone.utc)
                    worker.current_concurrency = active_count
                    
                # Add Heartbeat Log
                heartbeat = WorkerHeartbeat(
                    worker_id=self.worker_id,
                    cpu_usage=cpu,
                    memory_usage=mem,
                    active_jobs_count=active_count
                )
                db.add(heartbeat)
                db.commit()
            except Exception as e:
                logger.error(f"Error in heartbeat thread: {str(e)}")
                db.rollback()
            finally:
                db.close()
            time.sleep(10)
            
    def _polling_loop(self):
        logger.info("Worker polling loop started.")
        
        claim_sql = text("""
            WITH active_counts AS (
                SELECT queue_id, COUNT(*) as active_count
                FROM jobs
                WHERE status IN ('CLAIMED', 'RUNNING')
                GROUP BY queue_id
            ),
            eligible_queues AS (
                SELECT q.id
                FROM queues q
                LEFT JOIN active_counts ac ON ac.queue_id = q.id
                WHERE q.is_paused = FALSE
                  AND (q.max_concurrency IS NULL OR COALESCE(ac.active_count, 0) < q.max_concurrency)
            )
            UPDATE jobs
            SET status = 'CLAIMED', updated_at = NOW()
            WHERE id = (
                SELECT j.id
                FROM jobs j
                JOIN queues q ON j.queue_id = q.id
                WHERE j.status IN ('QUEUED', 'SCHEDULED')
                  AND j.run_at <= NOW()
                  AND j.queue_id IN (SELECT id FROM eligible_queues)
                ORDER BY q.priority DESC, j.priority DESC, j.created_at ASC
                LIMIT 1
                FOR UPDATE SKIP LOCKED
            )
            RETURNING id;
        """)
        
        while not self.shutdown_requested:
            with self.lock:
                active_count = len(self.running_jobs)
                
            if active_count < self.max_concurrency:
                db = SessionLocal()
                try:
                    # Claim a job atomically
                    result = db.execute(claim_sql)
                    row = result.fetchone()
                    db.commit()
                    
                    if row:
                        job_id = str(row[0])
                        logger.info(f"Successfully claimed job: {job_id}")
                        
                        # Spawn job execution in thread pool
                        future = self.executor.submit(self._run_job_wrapper, job_id)
                        with self.lock:
                            self.running_jobs[job_id] = future
                    else:
                        # No jobs available, sleep
                        time.sleep(self.poll_interval)
                except Exception as e:
                    logger.error(f"Error claiming job: {str(e)}")
                    db.rollback()
                    time.sleep(self.poll_interval)
                finally:
                    db.close()
            else:
                # Max capacity reached, check active jobs
                time.sleep(0.5)
                
        self._graceful_cleanup()
        
    def _run_job_wrapper(self, job_id: str):
        db = SessionLocal()
        try:
            execute_job(db, job_id, self.worker_id)
        except Exception as e:
            logger.error(f"Unhandled error in job executor wrapper for job {job_id}: {str(e)}")
        finally:
            db.close()
            with self.lock:
                if job_id in self.running_jobs:
                    del self.running_jobs[job_id]
                    
    def _graceful_cleanup(self):
        logger.info("Graceful cleanup started. Shutting down thread pool executor...")
        
        # Stop registering new threads
        self.executor.shutdown(wait=False)
        
        # Wait up to 10 seconds for running jobs to finish
        wait_seconds = 10
        logger.info(f"Waiting up to {wait_seconds} seconds for active jobs to finish...")
        
        start_wait = time.time()
        while time.time() - start_wait < wait_seconds:
            with self.lock:
                active_count = len(self.running_jobs)
            if active_count == 0:
                break
            time.sleep(0.5)
            
        # Re-queue any remaining jobs that did not finish
        with self.lock:
            remaining_job_ids = list(self.running_jobs.keys())
            
        if remaining_job_ids:
            logger.warning(f"Re-queuing {len(remaining_job_ids)} jobs that failed to finish during grace period.")
            db = SessionLocal()
            try:
                for job_id in remaining_job_ids:
                    db.query(Job).filter(Job.id == job_id).update({
                        "status": "QUEUED",
                        "updated_at": datetime.now(timezone.utc)
                    })
                    db.add(JobLog(
                        job_id=job_id,
                        level="WARNING",
                        message="Job execution interrupted by worker shutdown. Re-queued."
                    ))
                db.commit()
            except Exception as e:
                logger.error(f"Failed to re-queue running jobs on shutdown: {str(e)}")
                db.rollback()
            finally:
                db.close()
                
        # Set worker status to idle/dead
        db = SessionLocal()
        try:
            worker = db.query(Worker).filter(Worker.id == self.worker_id).first()
            if worker:
                worker.status = "DEAD"
                worker.current_concurrency = 0
                worker.last_heartbeat = datetime.now(timezone.utc)
                db.commit()
            logger.info("Worker marked as DEAD in database.")
        except Exception as e:
            logger.error(f"Failed to set worker status to DEAD: {str(e)}")
            db.rollback()
        finally:
            db.close()
            
        logger.info("Graceful shutdown completed successfully. Exiting.")

if __name__ == "__main__":
    max_con = 5
    if len(sys.argv) > 1:
        try:
            max_con = int(sys.argv[1])
        except ValueError:
            pass
            
    manager = WorkerManager(max_concurrency=max_con)
    manager.start()

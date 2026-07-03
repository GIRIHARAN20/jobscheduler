from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.core.database import engine
from app.models import Base
from app.api import auth, projects, queues, jobs, dlq, workers, metrics

# Create database tables automatically
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Distributed Job Scheduler API",
    openapi_url=f"{settings.API_V1_STR}/openapi.json"
)

# CORS configurations
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify frontend origin
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API Routers
app.include_router(auth.router, prefix=f"{settings.API_V1_STR}/auth", tags=["Authentication"])
app.include_router(projects.router, prefix=f"{settings.API_V1_STR}/projects", tags=["Projects"])
app.include_router(queues.router, prefix=f"{settings.API_V1_STR}/queues", tags=["Queues"])
app.include_router(jobs.router, prefix=f"{settings.API_V1_STR}/jobs", tags=["Jobs"])
app.include_router(dlq.router, prefix=f"{settings.API_V1_STR}/dlq", tags=["Dead Letter Queue"])
app.include_router(workers.router, prefix=f"{settings.API_V1_STR}/workers", tags=["Workers"])
app.include_router(metrics.router, prefix=f"{settings.API_V1_STR}/metrics", tags=["Metrics"])

@app.get("/")
def root():
    return {
        "status": "healthy",
        "service": "Distributed Job Scheduler API",
        "documentation": "/docs"
    }

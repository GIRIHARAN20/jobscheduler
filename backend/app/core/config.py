import os
from pydantic_settings import BaseSettings

class Settings(BaseSettings):
    API_V1_STR: str = "/api/v1"
    SECRET_KEY: str = os.getenv("SECRET_KEY", "super-secret-key-for-jwt-token-signing-1234567890")
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 8  # 8 days
    
    # We default to local WSL connection
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL",
        "postgresql://scheduler_user:scheduler_pass@127.0.0.1:5432/scheduler"
    )
    
    class Config:
        case_sensitive = True

settings = Settings()

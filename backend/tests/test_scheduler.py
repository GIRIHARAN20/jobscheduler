import pytest
from datetime import datetime, timezone
from app.worker.executor import calculate_backoff, get_next_cron_run
from app.models import RetryPolicy

def test_calculate_backoff():
    # Test Fixed backoff
    fixed_policy = RetryPolicy(type="FIXED", base_delay_seconds=5, max_retries=3)
    assert calculate_backoff(fixed_policy, attempt=1) == 5
    assert calculate_backoff(fixed_policy, attempt=2) == 5
    
    # Test Linear backoff
    linear_policy = RetryPolicy(type="LINEAR", base_delay_seconds=5, max_retries=3)
    assert calculate_backoff(linear_policy, attempt=1) == 5
    assert calculate_backoff(linear_policy, attempt=2) == 10
    assert calculate_backoff(linear_policy, attempt=3) == 15
    
    # Test Exponential backoff
    expo_policy = RetryPolicy(type="EXPONENTIAL", base_delay_seconds=5, max_retries=3, backoff_factor=2.0)
    assert calculate_backoff(expo_policy, attempt=1) == 5
    assert calculate_backoff(expo_policy, attempt=2) == 10
    assert calculate_backoff(expo_policy, attempt=3) == 20

def test_cron_parsing():
    cron_expr = "*/5 * * * *"  # Every 5 minutes
    next_run = get_next_cron_run(cron_expr)
    assert isinstance(next_run, datetime)
    assert next_run > datetime.now(timezone.utc)

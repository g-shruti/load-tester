CREATE TABLE IF NOT EXISTS load_tests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  url TEXT NOT NULL,
  method TEXT NOT NULL,
  request_count INTEGER NOT NULL,
  concurrency INTEGER NOT NULL,
  headers JSONB DEFAULT '{}',
  payload JSONB DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'PENDING', -- PENDING, RUNNING, COMPLETED, FAILED
  created_at TIMESTAMP DEFAULT NOW(),
  started_at TIMESTAMP,
  completed_at TIMESTAMP
);

CREATE TABLE IF NOT EXISTS test_results (
  test_id UUID PRIMARY KEY REFERENCES load_tests(id) ON DELETE CASCADE,
  total_requests INTEGER NOT NULL,
  success_count INTEGER NOT NULL,
  error_count INTEGER NOT NULL,
  total_duration_ms BIGINT,
  avg_latency_ms DOUBLE PRECISION,
  p50_latency_ms DOUBLE PRECISION,
  p90_latency_ms DOUBLE PRECISION,
  min_latency_ms INTEGER,
  max_latency_ms INTEGER,
  throughput_rps DOUBLE PRECISION,
  error_rate DOUBLE PRECISION
);

-- Index for filtering
CREATE INDEX IF NOT EXISTS idx_load_tests_created_at ON load_tests(created_at);
CREATE INDEX IF NOT EXISTS idx_load_tests_status ON load_tests(status);

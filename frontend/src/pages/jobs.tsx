import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import {
  Search,
  Plus,
  XCircle,
  Clock,
  X,
  FileJson,
  Activity,
} from "lucide-react";

interface Queue {
  id: string;
  name: string;
}

interface Job {
  id: string;
  payload: any;
  status: string;
  priority: number;
  retry_count: number;
  run_at: string;
  cron_expression?: string;
  created_at: string;
  updated_at: string;
  queue_id: string;
}

interface JobExecution {
  id: string;
  status: string;
  started_at: string;
  finished_at?: string;
  duration_ms?: number;
  error_message?: string;
  attempt: number;
  worker_id?: string;
}

interface JobLog {
  id: string;
  level: string;
  message: string;
  timestamp: string;
}

interface JobDetails {
  id: string;
  payload: any;
  status: string;
  priority: number;
  retry_count: number;
  run_at: string;
  cron_expression?: string;
  created_at: string;
  updated_at: string;
  queue_name: string;
  executions: JobExecution[];
  logs: JobLog[];
}

export const JobExplorer: React.FC = () => {
  const { activeProject } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]);
  const [queues, setQueues] = useState<Queue[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Filter states
  const [selectedQueue, setSelectedQueue] = useState("");
  const [selectedStatus, setSelectedStatus] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  
  // Inspector states
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [jobDetails, setJobDetails] = useState<JobDetails | null>(null);
  const [detailsLoading, setDetailsLoading] = useState(false);
  
  // Create Job Form Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [formQueue, setFormQueue] = useState("");
  const [formPriority, setFormPriority] = useState(0);
  const [formType, setFormType] = useState("sleep"); // sleep, calculate, error, http
  const [payloadText, setPayloadText] = useState("");
  const [schedType, setSchedType] = useState("immediate"); // immediate, delayed, cron
  const [delaySeconds, setDelaySeconds] = useState(5);
  const [cronExpression, setCronExpression] = useState("*/5 * * * *");
  const [formLoading, setFormLoading] = useState(false);

  // Template generators
  const loadTemplate = (type: string) => {
    let payload = {};
    if (type === "sleep") {
      payload = { type: "sleep", duration: 3.5 };
    } else if (type === "calculate") {
      payload = { type: "calculate", limit: 500000 };
    } else if (type === "error") {
      payload = { type: "error", message: "Network connection timeout failed." };
    } else if (type === "http") {
      payload = { type: "http", url: "https://httpbin.org/delay/1", method: "GET" };
    }
    setPayloadText(JSON.stringify(payload, null, 2));
  };

  useEffect(() => {
    if (formType) {
      loadTemplate(formType);
    }
  }, [formType]);

  const fetchJobs = async () => {
    if (!activeProject) return;
    try {
      let path = `/jobs/?project_id=${activeProject.id}`;
      if (selectedQueue) path += `&queue_id=${selectedQueue}`;
      if (selectedStatus) path += `&status=${selectedStatus}`;
      if (searchQuery) path += `&search=${encodeURIComponent(searchQuery)}`;
      
      const data = await api.get(path);
      setJobs(data);
    } catch (err) {
      console.error("Failed to fetch jobs", err);
    } finally {
      setLoading(false);
    }
  };

  const fetchQueues = async () => {
    if (!activeProject) return;
    try {
      const data = await api.get(`/queues/?project_id=${activeProject.id}`);
      setQueues(data);
      if (data.length > 0 && !formQueue) {
        setFormQueue(data[0].id);
      }
    } catch (err) {
      console.error("Failed to fetch queues", err);
    }
  };

  useEffect(() => {
    fetchJobs();
    fetchQueues();
    
    // Poll jobs list less frequently (every 5 seconds) to track status changes
    const listInterval = setInterval(fetchJobs, 5000);
    return () => clearInterval(listInterval);
  }, [activeProject, selectedQueue, selectedStatus, searchQuery]);

  const fetchJobDetails = async (jobId: string) => {
    setDetailsLoading(true);
    try {
      const data = await api.get(`/jobs/${jobId}`);
      setJobDetails(data);
    } catch (err) {
      console.error("Failed to fetch job details", err);
    } finally {
      setDetailsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedJobId) {
      fetchJobDetails(selectedJobId);
      // Poll job details every 3 seconds if active to watch runs & logs
      const detailInterval = setInterval(() => fetchJobDetails(selectedJobId), 3000);
      return () => clearInterval(detailInterval);
    } else {
      setJobDetails(null);
    }
  }, [selectedJobId]);

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formQueue) return;
    
    let parsedPayload = {};
    try {
      parsedPayload = JSON.parse(payloadText);
    } catch (err) {
      alert("Invalid JSON payload.");
      return;
    }
    
    setFormLoading(true);
    try {
      await api.post("/jobs/", {
        payload: parsedPayload,
        priority: formPriority,
        queue_id: formQueue,
        run_after_seconds: schedType === "delayed" ? delaySeconds : null,
        cron_expression: schedType === "cron" ? cronExpression : null
      });
      await fetchJobs();
      setShowCreateModal(false);
      setFormPriority(0);
      setSchedType("immediate");
    } catch (err: any) {
      alert(err.message || "Failed to create job");
    } finally {
      setFormLoading(false);
    }
  };

  const cancelJob = async (id: string) => {
    try {
      const updated = await api.post(`/jobs/${id}/cancel`);
      if (selectedJobId === id) {
        setJobDetails((prev) => prev ? { ...prev, status: updated.status } : null);
      }
      setJobs(jobs.map((j) => (j.id === id ? { ...j, status: updated.status } : j)));
    } catch (err) {
      alert("Failed to cancel job");
    }
  };

  const getStatusBadge = (status: string) => {
    const styles: Record<string, string> = {
      QUEUED: "bg-slate-900 text-slate-400 border-slate-800",
      SCHEDULED: "bg-blue-500/10 text-blue-400 border-blue-500/20",
      CLAIMED: "bg-purple-500/10 text-purple-400 border-purple-500/20",
      RUNNING: "bg-purple-500/20 text-purple-300 border-purple-500/30 animate-pulse",
      COMPLETED: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
      FAILED: "bg-rose-500/10 text-rose-400 border-rose-500/20",
    };
    return (
      <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-bold border ${styles[status] || ""}`}>
        {status}
      </span>
    );
  };

  return (
    <div className="space-y-8 animate-fadeIn h-full flex flex-col">
      {/* Title Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight text-white mb-1.5">
            Job Explorer
          </h2>
          <p className="text-slate-400 text-sm">
            Monitor and inspect distributed job executions, timelines, and raw payloads.
          </p>
        </div>
        <button
          onClick={() => {
            if (queues.length === 0) {
              alert("Please create a queue first before scheduling a job.");
              return;
            }
            setShowCreateModal(true);
          }}
          className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 rounded-xl text-white text-sm font-semibold flex items-center gap-2 transition-all hover:shadow-lg hover:shadow-blue-500/20"
        >
          <Plus className="w-4 h-4" />
          Schedule Job
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="flex flex-col lg:flex-row gap-4">
        {/* Search */}
        <div className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search payload JSON..."
            className="w-full pl-10 pr-4 py-2.5 bg-slate-950/40 border border-slate-800 rounded-xl text-white text-sm focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all placeholder-slate-600"
          />
        </div>
        {/* Queue Filter */}
        <div className="flex gap-4">
          <select
            value={selectedQueue}
            onChange={(e) => setSelectedQueue(e.target.value)}
            className="bg-slate-950/40 text-slate-300 border border-slate-800 text-sm rounded-xl p-2.5 focus:outline-none focus:border-blue-500"
          >
            <option value="">All Queues</option>
            {queues.map((q) => (
              <option key={q.id} value={q.id}>
                {q.name}
              </option>
            ))}
          </select>
          {/* Status Filter */}
          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="bg-slate-950/40 text-slate-300 border border-slate-800 text-sm rounded-xl p-2.5 focus:outline-none focus:border-blue-500"
          >
            <option value="">All Statuses</option>
            <option value="QUEUED">QUEUED</option>
            <option value="SCHEDULED">SCHEDULED</option>
            <option value="RUNNING">RUNNING</option>
            <option value="COMPLETED">COMPLETED</option>
            <option value="FAILED">FAILED</option>
          </select>
        </div>
      </div>

      {/* Main Split Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 flex-1 min-h-0">
        {/* Job List Table */}
        <div className="lg:col-span-2 glass rounded-2xl overflow-hidden flex flex-col h-[600px] border border-slate-900 shadow-sm">
          <div className="flex-1 overflow-y-auto">
            {loading ? (
              <div className="p-8 space-y-4">
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="h-12 bg-slate-900/60 rounded animate-pulse" />
                ))}
              </div>
            ) : jobs.length > 0 ? (
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-900 text-xs font-semibold text-slate-500 uppercase bg-slate-950/20">
                    <th className="py-4 px-6">Job ID</th>
                    <th className="py-4 px-6">Queue</th>
                    <th className="py-4 px-6">Status</th>
                    <th className="py-4 px-6">Priority</th>
                    <th className="py-4 px-6">Run At</th>
                  </tr>
                </thead>
                <tbody>
                  {jobs.map((job) => {
                    const qName = queues.find((q) => q.id === job.queue_id)?.name || "default";
                    const isSelected = selectedJobId === job.id;
                    return (
                      <tr
                        key={job.id}
                        onClick={() => setSelectedJobId(job.id)}
                        className={`border-b border-slate-900/40 text-sm text-slate-300 hover:bg-slate-950/40 cursor-pointer transition-colors ${
                          isSelected ? "bg-blue-500/5 hover:bg-blue-500/5 border-l-2 border-l-blue-500" : ""
                        }`}
                      >
                        <td className="py-4 px-6 font-mono text-xs text-slate-500">
                          {job.id.substring(0, 8)}...
                        </td>
                        <td className="py-4 px-6 font-medium text-slate-200">
                          {qName}
                        </td>
                        <td className="py-4 px-6">{getStatusBadge(job.status)}</td>
                        <td className="py-4 px-6 font-semibold">{job.priority}</td>
                        <td className="py-4 px-6 text-xs text-slate-500">
                          {new Date(job.run_at).toLocaleString()}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="flex h-full items-center justify-center text-slate-500 text-sm p-8">
                No jobs match the current filters.
              </div>
            )}
          </div>
        </div>

        {/* Job Inspector Panel */}
        <div className="glass rounded-2xl p-6 flex flex-col h-[600px] border border-slate-900 shadow-sm relative">
          {selectedJobId ? (
            detailsLoading && !jobDetails ? (
              <div className="space-y-4 animate-pulse">
                <div className="h-6 bg-slate-900 rounded w-1/2" />
                <div className="h-28 bg-slate-900 rounded" />
                <div className="h-44 bg-slate-900 rounded" />
              </div>
            ) : jobDetails ? (
              <div className="flex flex-col h-full overflow-hidden">
                {/* Header */}
                <div className="flex items-center justify-between border-b border-slate-900 pb-4 mb-4">
                  <div>
                    <h3 className="text-lg font-bold text-white tracking-tight">
                      Job Details
                    </h3>
                    <p className="text-xs font-mono text-slate-500">
                      ID: {jobDetails.id}
                    </p>
                  </div>
                  <button
                    onClick={() => setSelectedJobId(null)}
                    className="p-1 hover:bg-slate-900 rounded-lg text-slate-500 hover:text-white"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto space-y-6 pr-1">
                  {/* Status & Actions */}
                  <div className="flex items-center justify-between p-3.5 bg-slate-950/40 border border-slate-900 rounded-xl">
                    <div className="flex flex-col gap-1">
                      <span className="text-xs text-slate-500 font-semibold uppercase">Status</span>
                      {getStatusBadge(jobDetails.status)}
                    </div>
                    {["QUEUED", "SCHEDULED"].includes(jobDetails.status) && (
                      <button
                        onClick={() => cancelJob(jobDetails.id)}
                        className="px-3 py-1.5 bg-red-950/40 hover:bg-red-950/60 border border-red-500/20 text-red-400 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                    )}
                  </div>

                  {/* Payload */}
                  <div className="space-y-2">
                    <span className="text-xs text-slate-500 font-semibold uppercase flex items-center gap-1">
                      <FileJson className="w-3.5 h-3.5 text-blue-400" />
                      Payload (JSON)
                    </span>
                    <pre className="p-4 bg-slate-950 border border-slate-900 rounded-xl overflow-x-auto text-xs font-mono text-slate-300">
                      {JSON.stringify(jobDetails.payload, null, 2)}
                    </pre>
                  </div>

                  {/* Timeline & Execution History */}
                  <div className="space-y-3">
                    <span className="text-xs text-slate-500 font-semibold uppercase flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-indigo-400" />
                      Runs / Executions
                    </span>
                    {jobDetails.executions.length > 0 ? (
                      <div className="space-y-2">
                        {jobDetails.executions.map((exec) => (
                          <div
                            key={exec.id}
                            className="p-3 bg-slate-950/20 border border-slate-900 rounded-xl text-xs space-y-1.5"
                          >
                            <div className="flex items-center justify-between font-semibold">
                              <span className="text-slate-300">Attempt #{exec.attempt}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  exec.status === "COMPLETED"
                                    ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                                    : "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                                }`}
                              >
                                {exec.status}
                              </span>
                            </div>
                            <div className="flex justify-between text-slate-500">
                              <span>Duration: {exec.duration_ms ? `${exec.duration_ms} ms` : "running..."}</span>
                              <span>{new Date(exec.started_at).toLocaleTimeString()}</span>
                            </div>
                            {exec.error_message && (
                              <p className="p-2 bg-red-950/20 border border-red-500/10 rounded text-red-300 mt-1 font-mono text-[10px]">
                                {exec.error_message}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-slate-500 text-xs italic">No execution attempts recorded.</div>
                    )}
                  </div>

                  {/* Logs */}
                  <div className="space-y-3">
                    <span className="text-xs text-slate-500 font-semibold uppercase flex items-center gap-1">
                      <Activity className="w-3.5 h-3.5 text-teal-400" />
                      Job Audit Logs
                    </span>
                    {jobDetails.logs.length > 0 ? (
                      <div className="space-y-2">
                        {jobDetails.logs.map((log) => (
                          <div key={log.id} className="text-xs border-l border-slate-900 pl-3 py-1 relative">
                            <div className="absolute left-[-4.5px] top-2.5 w-2 h-2 rounded-full bg-slate-800" />
                            <div className="flex items-center justify-between text-slate-500 text-[10px] mb-0.5">
                              <span className={`font-semibold ${
                                log.level === "ERROR" ? "text-rose-400" : log.level === "WARNING" ? "text-amber-400" : "text-slate-400"
                              }`}>{log.level}</span>
                              <span>{new Date(log.timestamp).toLocaleTimeString()}</span>
                            </div>
                            <p className="text-slate-300">{log.message}</p>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-slate-500 text-xs italic">No log entries found.</div>
                    )}
                  </div>
                </div>
              </div>
            ) : null
          ) : (
            <div className="flex h-full items-center justify-center text-slate-500 text-sm italic">
              Select a job from the left pane to view detailed execution traces and debug logs.
            </div>
          )}
        </div>
      </div>

      {/* Schedule Job Form Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm" onClick={() => setShowCreateModal(false)} />
          <div className="relative w-full max-w-lg glass rounded-2xl p-6 glow z-50 overflow-y-auto max-h-[90vh]">
            <h3 className="text-lg font-bold text-white mb-4">Schedule Background Job</h3>
            <form onSubmit={handleCreateJob} className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                    Target Queue
                  </label>
                  <select
                    value={formQueue}
                    onChange={(e) => setFormQueue(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-300 text-sm focus:outline-none"
                  >
                    {queues.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                    Priority
                  </label>
                  <input
                    type="number"
                    value={formPriority}
                    onChange={(e) => setFormPriority(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                  Template Presets
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {["sleep", "calculate", "error", "http"].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setFormType(preset)}
                      className={`py-1.5 rounded-lg border text-xs font-semibold uppercase ${
                        formType === preset
                          ? "bg-blue-500/10 text-blue-400 border-blue-500/30"
                          : "bg-slate-950 border-slate-900 text-slate-500 hover:text-slate-300"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                  Payload JSON
                </label>
                <textarea
                  required
                  rows={5}
                  value={payloadText}
                  onChange={(e) => setPayloadText(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-white text-sm font-mono focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                  Schedule Type
                </label>
                <select
                  value={schedType}
                  onChange={(e) => setSchedType(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-300 text-sm focus:outline-none"
                >
                  <option value="immediate">Immediate (Queue for next poll)</option>
                  <option value="delayed">Delayed (Run after X seconds)</option>
                  <option value="cron">Recurring (Cron Schedule)</option>
                </select>
              </div>

              {schedType === "delayed" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                    Delay (seconds)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={delaySeconds}
                    onChange={(e) => setDelaySeconds(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none"
                  />
                </div>
              )}

              {schedType === "cron" && (
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                    Cron Expression
                  </label>
                  <input
                    type="text"
                    required
                    value={cronExpression}
                    onChange={(e) => setCronExpression(e.target.value)}
                    placeholder="*/1 * * * * (for every minute)"
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-white text-sm font-mono focus:outline-none"
                  />
                  <span className="text-[10px] text-slate-500 mt-1 block">
                    Format: min hour day_of_month month day_of_week. e.g. "*/1 * * * *" runs every minute.
                  </span>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-4 py-2 text-sm text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formLoading}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold rounded-xl"
                >
                  Schedule
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

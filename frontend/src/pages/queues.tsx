import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import {
  Pause,
  Play,
  Trash2,
  Plus,
  Sliders,
  Info
} from "lucide-react";

interface RetryPolicy {
  id: string;
  name: string;
  type: string;
  base_delay_seconds: number;
  max_retries: number;
  backoff_factor: number;
}

interface Queue {
  id: string;
  name: string;
  description?: string;
  priority: number;
  max_concurrency: number;
  is_paused: boolean;
  project_id: string;
  retry_policy_id?: string;
  created_at: string;
}

export const QueueExplorer: React.FC = () => {
  const { activeProject } = useAuth();
  const [queues, setQueues] = useState<Queue[]>([]);
  const [retryPolicies, setRetryPolicies] = useState<RetryPolicy[]>([]);
  const [loading, setLoading] = useState(true);
  
  // Modals
  const [showQueueModal, setShowQueueModal] = useState(false);
  const [showPolicyModal, setShowPolicyModal] = useState(false);
  
  // Forms - Queue
  const [qName, setQName] = useState("");
  const [qDesc, setQDesc] = useState("");
  const [qPriority, setQPriority] = useState(5);
  const [qConcurrency, setQConcurrency] = useState(5);
  const [qPolicyId, setQPolicyId] = useState<string>("");
  const [formLoading, setFormLoading] = useState(false);
  
  // Forms - Retry Policy
  const [pName, setPName] = useState("");
  const [pType, setPType] = useState("EXPONENTIAL");
  const [pDelay, setPDelay] = useState(5);
  const [pMaxRetries, setPMaxRetries] = useState(3);
  const [pFactor, setPFactor] = useState(2.0);

  const fetchQueues = async () => {
    if (!activeProject) return;
    try {
      const data = await api.get(`/queues/?project_id=${activeProject.id}`);
      setQueues(data);
      
      const policies = await api.get("/queues/retry-policies");
      setRetryPolicies(policies);
    } catch (err) {
      console.error("Failed to fetch queues/policies", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchQueues();
  }, [activeProject]);

  const handleCreateQueue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject) return;
    
    setFormLoading(true);
    try {
      await api.post("/queues/", {
        name: qName,
        description: qDesc,
        priority: qPriority,
        max_concurrency: qConcurrency,
        project_id: activeProject.id,
        retry_policy_id: qPolicyId ? qPolicyId : null
      });
      await fetchQueues();
      setShowQueueModal(false);
      setQName("");
      setQDesc("");
      setQPriority(5);
      setQConcurrency(5);
      setQPolicyId("");
    } catch (err: any) {
      alert(err.message || "Failed to create queue");
    } finally {
      setFormLoading(false);
    }
  };

  const handleCreatePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const newPolicy = await api.post("/queues/retry-policies", {
        name: pName,
        type: pType,
        base_delay_seconds: pDelay,
        max_retries: pMaxRetries,
        backoff_factor: pFactor
      });
      setRetryPolicies([...retryPolicies, newPolicy]);
      setQPolicyId(newPolicy.id); // auto-select newly created policy
      setShowPolicyModal(false);
      setPName("");
      setPType("EXPONENTIAL");
      setPDelay(5);
      setPMaxRetries(3);
      setPFactor(2.0);
    } catch (err) {
      alert("Failed to create retry policy");
    }
  };

  const togglePauseQueue = async (q: Queue) => {
    try {
      const updated = await api.put(`/queues/${q.id}`, {
        is_paused: !q.is_paused
      });
      setQueues(queues.map((item) => (item.id === q.id ? updated : item)));
    } catch (err) {
      alert("Failed to update queue status");
    }
  };

  const deleteQueue = async (id: string) => {
    if (!confirm("Are you sure you want to delete this queue and all its jobs?")) return;
    try {
      await api.delete(`/queues/${id}`);
      setQueues(queues.filter((q) => q.id !== id));
    } catch (err) {
      alert("Failed to delete queue");
    }
  };

  if (!activeProject) {
    return (
      <div className="flex h-64 items-center justify-center text-slate-500">
        No active project. Select one first.
      </div>
    );
  }

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-3xl font-extrabold tracking-tight text-white mb-1.5">
            Queue Explorer
          </h2>
          <p className="text-slate-400 text-sm">
            Configure partitions, concurrency boundaries, and backoff handlers.
          </p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => setShowPolicyModal(true)}
            className="px-4 py-2.5 bg-slate-950 hover:bg-slate-900 border border-slate-800 rounded-xl text-slate-200 text-sm font-semibold flex items-center gap-2 hover:border-slate-700 transition-colors"
          >
            <Sliders className="w-4 h-4 text-indigo-400" />
            Retry Policies
          </button>
          <button
            onClick={() => setShowQueueModal(true)}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 rounded-xl text-white text-sm font-semibold flex items-center gap-2 transition-all hover:shadow-lg hover:shadow-blue-500/20"
          >
            <Plus className="w-4 h-4" />
            Create Queue
          </button>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-44 bg-slate-900 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : queues.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {queues.map((q) => {
            const policy = retryPolicies.find((p) => p.id === q.retry_policy_id);
            return (
              <div
                key={q.id}
                className={`glass rounded-2xl p-6 flex flex-col justify-between hover:border-slate-800 shadow-sm transition-all duration-300 ${
                  q.is_paused ? "opacity-75 border-amber-500/10 bg-amber-950/5" : ""
                }`}
              >
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-lg font-bold text-white tracking-tight truncate max-w-[150px]">
                      {q.name}
                    </h3>
                    <div className="flex gap-2">
                      <span className="px-2 py-0.5 bg-slate-950 border border-slate-900 rounded text-xs font-semibold text-slate-400">
                        Pri: {q.priority}
                      </span>
                      <span className="px-2 py-0.5 bg-slate-950 border border-slate-900 rounded text-xs font-semibold text-slate-400">
                        Limit: {q.max_concurrency}
                      </span>
                    </div>
                  </div>
                  
                  <p className="text-slate-400 text-sm line-clamp-2 h-10 mb-4">
                    {q.description || "No description provided."}
                  </p>
                  
                  {policy && (
                    <div className="p-3 bg-slate-950/60 border border-slate-900/60 rounded-xl text-xs text-slate-500 mb-6 flex items-center justify-between">
                      <span>Backoff Policy</span>
                      <span className="font-semibold text-slate-300">
                        {policy.name} ({policy.type})
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-between border-t border-slate-900/60 pt-4 mt-2">
                  <button
                    onClick={() => togglePauseQueue(q)}
                    className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                      q.is_paused
                        ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20"
                        : "bg-amber-500/10 text-amber-400 border-amber-500/20 hover:bg-amber-500/20"
                    }`}
                  >
                    {q.is_paused ? (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        Resume
                      </>
                    ) : (
                      <>
                        <Pause className="w-3.5 h-3.5" />
                        Pause
                      </>
                    )}
                  </button>

                  <button
                    onClick={() => deleteQueue(q.id)}
                    className="p-1.5 text-slate-500 hover:text-red-400 rounded-lg hover:bg-red-950/20 border border-transparent hover:border-red-500/10 transition-all"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center h-48 text-slate-500">
          <Info className="w-8 h-8 mb-2" />
          <p className="text-sm">No queues configured yet.</p>
        </div>
      )}

      {/* Create Queue Modal */}
      {showQueueModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm" onClick={() => setShowQueueModal(false)} />
          <div className="relative w-full max-w-md glass rounded-2xl p-6 glow z-50">
            <h3 className="text-lg font-bold text-white mb-4">Create Queue</h3>
            <form onSubmit={handleCreateQueue} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                  Queue Name (alphanumeric, dashes)
                </label>
                <input
                  type="text"
                  required
                  pattern="^[a-zA-Z0-9-_]+$"
                  value={qName}
                  onChange={(e) => setQName(e.target.value)}
                  placeholder="e.g. email-sender"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                  Description
                </label>
                <textarea
                  value={qDesc}
                  onChange={(e) => setQDesc(e.target.value)}
                  placeholder="Sends account transactional emails"
                  rows={2}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                    Priority (1-10)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={qPriority}
                    onChange={(e) => setQPriority(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                    Max Concurrency
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={qConcurrency}
                    onChange={(e) => setQConcurrency(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                  Retry Policy
                </label>
                <select
                  value={qPolicyId}
                  onChange={(e) => setQPolicyId(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-300 text-sm focus:outline-none"
                >
                  <option value="">No retry policy (Defaults to system fixed 5s)</option>
                  {retryPolicies.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.type})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowQueueModal(false)}
                  className="px-4 py-2 text-sm text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formLoading}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold rounded-xl"
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Retry Policy Modal */}
      {showPolicyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm" onClick={() => setShowPolicyModal(false)} />
          <div className="relative w-full max-w-md glass rounded-2xl p-6 glow z-50">
            <h3 className="text-lg font-bold text-white mb-4">Create Retry Policy</h3>
            <form onSubmit={handleCreatePolicy} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                  Policy Name
                </label>
                <input
                  type="text"
                  required
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="e.g. Exp Backoff Short"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                  Backoff Type
                </label>
                <select
                  value={pType}
                  onChange={(e) => setPType(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-slate-300 text-sm focus:outline-none"
                >
                  <option value="FIXED">FIXED (Always sleep base_delay)</option>
                  <option value="LINEAR">LINEAR (sleep = base_delay * attempt)</option>
                  <option value="EXPONENTIAL">EXPONENTIAL (sleep = base_delay * factor ^ attempt-1)</option>
                </select>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                    Base Delay (s)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={pDelay}
                    onChange={(e) => setPDelay(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                    Max Retries
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={pMaxRetries}
                    onChange={(e) => setPMaxRetries(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase">
                    Factor
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.1"
                    value={pFactor}
                    onChange={(e) => setPFactor(Number(e.target.value))}
                    className="w-full bg-slate-950 border border-slate-800 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPolicyModal(false)}
                  className="px-4 py-2 text-sm text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold rounded-xl"
                >
                  Create Policy
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

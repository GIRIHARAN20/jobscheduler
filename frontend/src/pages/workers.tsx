import React, { useState, useEffect } from "react";
import api from "../services/api";
import {
  Layers,
  Wifi,
  WifiOff,
  Server,
  Zap,
} from "lucide-react";

interface Worker {
  id: string;
  hostname: string;
  ip_address: string;
  status: string;
  current_concurrency: number;
  max_concurrency: number;
  last_heartbeat: string;
  created_at: string;
}

export const WorkerMonitor: React.FC = () => {
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchWorkers = async () => {
    try {
      const data = await api.get("/workers/");
      setWorkers(data);
    } catch (err) {
      console.error("Failed to fetch workers info:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkers();
    // Poll workers status every 3 seconds for live monitor feel
    const interval = setInterval(fetchWorkers, 3000);
    return () => clearInterval(interval);
  }, []);

  const getHeartbeatAge = (timestamp: string) => {
    const seconds = Math.floor((new Date().getTime() - new Date(timestamp).getTime()) / 1000);
    if (seconds < 0) return "0s ago";
    if (seconds < 60) return `${seconds}s ago`;
    return `${Math.floor(seconds / 60)}m ago`;
  };

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Header */}
      <div>
        <h2 className="text-3xl font-extrabold tracking-tight text-white mb-1.5">
          Worker Monitor
        </h2>
        <p className="text-slate-400 text-sm">
          Track background daemon statuses, resource usages, and task execution throughputs.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-56 bg-slate-900 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : workers.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {workers.map((w) => {
            const isAlive = w.status === "ACTIVE";
            const heartbeatAge = getHeartbeatAge(w.last_heartbeat);
            
            return (
              <div
                key={w.id}
                className={`glass rounded-2xl p-6 flex flex-col justify-between hover:border-slate-800 transition-all duration-300 relative overflow-hidden shadow-sm ${
                  !isAlive ? "border-red-500/10 opacity-70 bg-red-950/5" : ""
                }`}
              >
                {/* Visual Accent */}
                <div
                  className={`absolute top-0 left-0 right-0 h-1.5 ${
                    isAlive ? "bg-gradient-to-r from-blue-500 to-indigo-500" : "bg-red-950"
                  }`}
                />

                <div className="space-y-4">
                  {/* Status Indicator */}
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <Server className="w-5 h-5 text-slate-400" />
                      <span className="font-bold text-white tracking-tight">{w.hostname}</span>
                    </div>
                    <span
                      className={`inline-flex px-2.5 py-1 rounded-full text-xs font-bold items-center gap-1 border ${
                        isAlive
                          ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                          : "bg-rose-500/10 text-rose-400 border-rose-500/20"
                      }`}
                    >
                      {isAlive ? (
                        <>
                          <Wifi className="w-3.5 h-3.5 animate-pulse" />
                          ACTIVE
                        </>
                      ) : (
                        <>
                          <WifiOff className="w-3.5 h-3.5" />
                          DEAD
                        </>
                      )}
                    </span>
                  </div>

                  {/* Resource Metas */}
                  <div className="grid grid-cols-2 gap-4 py-2 border-y border-slate-900/60 text-xs">
                    <div>
                      <span className="text-slate-500 block mb-0.5">IP Address</span>
                      <span className="font-mono text-slate-300">{w.ip_address}</span>
                    </div>
                    <div>
                      <span className="text-slate-500 block mb-0.5">Last Heartbeat</span>
                      <span className="text-slate-300 font-semibold">{heartbeatAge}</span>
                    </div>
                  </div>

                  {/* Execution capacity bar */}
                  <div className="space-y-2 pt-2">
                    <div className="flex justify-between text-xs text-slate-400 font-medium">
                      <span className="flex items-center gap-1">
                        <Layers className="w-3.5 h-3.5 text-blue-400" />
                        Active Threads
                      </span>
                      <span>
                        {w.current_concurrency} / {w.max_concurrency}
                      </span>
                    </div>
                    <div className="w-full bg-slate-950 rounded-full h-1.5 border border-slate-900">
                      <div
                        className="bg-blue-500 h-1.5 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min(
                            (w.current_concurrency / (w.max_concurrency || 1)) * 100,
                            100
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="text-slate-500 text-[10px] pt-4 text-right flex items-center justify-end gap-1.5">
                  <Zap className="w-3 h-3 text-indigo-400" />
                  Worker ID: {w.id.substring(0, 8)}...
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center h-48 text-slate-500">
          <WifiOff className="w-8 h-8 mb-2 animate-bounce" />
          <p className="text-sm">No active workers currently reporting heartbeats.</p>
        </div>
      )}
    </div>
  );
};

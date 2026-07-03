import React, { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import {
  Play,
  AlertCircle,
  CheckCircle2,
  Cpu,
  Clock,
  Shuffle,
  Activity,
  Heart,
  BarChart3,
} from "lucide-react";

interface OverviewStats {
  total_jobs: number;
  running_jobs: number;
  failed_jobs: number;
  completed_jobs: number;
  active_workers: number;
  queue_health: Record<string, string>;
}

interface ThroughputItem {
  timestamp: string;
  processed_count: number;
  failed_count: number;
}

interface PerformanceMetrics {
  throughput: ThroughputItem[];
  worker_utilization: number;
  average_duration_ms: number;
  failure_rate: number;
  retry_rate: number;
}

export const Dashboard: React.FC = () => {
  const { activeProject } = useAuth();
  const [overview, setOverview] = useState<OverviewStats | null>(null);
  const [metrics, setMetrics] = useState<PerformanceMetrics | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchDashboardData = async () => {
    if (!activeProject) return;
    try {
      const overviewData = await api.get(`/metrics/overview?project_id=${activeProject.id}`);
      setOverview(overviewData);

      const metricsData = await api.get(`/metrics/dashboard?project_id=${activeProject.id}`);
      setMetrics(metricsData);
    } catch (err) {
      console.error("Error fetching dashboard metrics:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchDashboardData();
    // Poll metrics every 3 seconds for live updates
    const interval = setInterval(fetchDashboardData, 3000);
    return () => clearInterval(interval);
  }, [activeProject]);

  if (!activeProject) {
    return (
      <div className="flex flex-col items-center justify-center h-64 text-slate-400">
        <Activity className="w-8 h-8 mb-2 animate-bounce" />
        <p>No project selected or found. Create a project to get started.</p>
      </div>
    );
  }

  if (loading && !overview) {
    return (
      <div className="space-y-6">
        <div className="h-8 bg-slate-900 rounded w-1/4 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-28 bg-slate-900 rounded-xl animate-pulse" />
          ))}
        </div>
        <div className="h-80 bg-slate-900 rounded-xl animate-pulse" />
      </div>
    );
  }

  // Format charts timestamps
  const chartData = metrics?.throughput.map((item) => {
    const date = new Date(item.timestamp);
    return {
      time: date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      Success: item.processed_count,
      Failed: item.failed_count,
    };
  }) || [];

  const cards = [
    {
      title: "Running Jobs",
      value: overview?.running_jobs || 0,
      icon: Play,
      color: "text-blue-400 bg-blue-500/10 border-blue-500/20",
    },
    {
      title: "Completed Jobs",
      value: overview?.completed_jobs || 0,
      icon: CheckCircle2,
      color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20",
    },
    {
      title: "Failed Jobs",
      value: overview?.failed_jobs || 0,
      icon: AlertCircle,
      color: "text-rose-400 bg-rose-500/10 border-rose-500/20",
    },
    {
      title: "Active Workers",
      value: overview?.active_workers || 0,
      icon: Cpu,
      color: "text-indigo-400 bg-indigo-500/10 border-indigo-500/20",
    },
  ];

  return (
    <div className="space-y-8 animate-fadeIn">
      {/* Title */}
      <div>
        <h2 className="text-3xl font-extrabold tracking-tight text-white mb-1.5">
          System Overview
        </h2>
        <p className="text-slate-400 text-sm">
          Real-time metrics for <span className="text-white font-medium">{activeProject.name}</span>. Auto-refreshes every 3 seconds.
        </p>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {cards.map((card, i) => {
          const Icon = card.icon;
          return (
            <div
              key={i}
              className="glass rounded-2xl p-6 flex items-center justify-between shadow-sm hover:border-slate-800 transition-all duration-300"
            >
              <div>
                <p className="text-slate-400 text-sm font-medium mb-1">
                  {card.title}
                </p>
                <p className="text-3xl font-bold text-white tracking-tight">
                  {card.value}
                </p>
              </div>
              <div className={`p-3.5 rounded-xl border ${card.color}`}>
                <Icon className="w-6 h-6" />
              </div>
            </div>
          );
        })}
      </div>

      {/* Charts & Queue Health */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Throughput Graph */}
        <div className="glass rounded-2xl p-6 lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <BarChart3 className="w-5 h-5 text-blue-400" />
              Queue Throughput
            </h3>
            <span className="text-xs text-slate-500 uppercase tracking-wider font-semibold">
              Last 10 minutes (per min)
            </span>
          </div>

          <div className="h-72 w-full">
            {chartData.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorSuccess" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="colorFailed" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#f43f5e" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" opacity={0.5} />
                  <XAxis dataKey="time" stroke="#64748b" fontSize={11} />
                  <YAxis stroke="#64748b" fontSize={11} />
                  <Tooltip
                    contentStyle={{
                      background: "#090d16",
                      borderColor: "#1e293b",
                      borderRadius: "8px",
                      color: "#fff",
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="Success"
                    stroke="#10b981"
                    fillOpacity={1}
                    fill="url(#colorSuccess)"
                    strokeWidth={2}
                  />
                  <Area
                    type="monotone"
                    dataKey="Failed"
                    stroke="#f43f5e"
                    fillOpacity={1}
                    fill="url(#colorFailed)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full items-center justify-center text-slate-500">
                No throughput data recorded.
              </div>
            )}
          </div>
        </div>

        {/* Queue Health Panel */}
        <div className="glass rounded-2xl p-6 flex flex-col space-y-4">
          <h3 className="text-lg font-bold text-white flex items-center gap-2">
            <Heart className="w-5 h-5 text-teal-400" />
            Queue Health
          </h3>
          <div className="flex-1 overflow-y-auto space-y-3">
            {overview && Object.keys(overview.queue_health).length > 0 ? (
              Object.entries(overview.queue_health).map(([qName, health]) => (
                <div
                  key={qName}
                  className="flex items-center justify-between p-3.5 bg-slate-950/40 border border-slate-900 rounded-xl hover:border-slate-800 transition-colors"
                >
                  <span className="font-semibold text-slate-200 text-sm">
                    {qName}
                  </span>
                  <span
                    className={`inline-flex px-2.5 py-1 rounded-full text-xs font-bold ${
                      health === "HEALTHY"
                        ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                        : "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                    }`}
                  >
                    {health}
                  </span>
                </div>
              ))
            ) : (
              <div className="flex h-48 items-center justify-center text-slate-500 text-sm">
                No queues created.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Advanced Performance Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="glass rounded-xl p-5 flex flex-col justify-between">
          <span className="text-slate-500 text-xs font-semibold uppercase tracking-wider">
            Worker Utilization
          </span>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">
              {metrics?.worker_utilization.toFixed(1) || 0}%
            </span>
          </div>
          <div className="w-full bg-slate-950 rounded-full h-1.5 mt-3 border border-slate-900">
            <div
              className="bg-indigo-500 h-1.5 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(metrics?.worker_utilization || 0, 100)}%` }}
            />
          </div>
        </div>

        <div className="glass rounded-xl p-5 flex flex-col justify-between">
          <span className="text-slate-500 text-xs font-semibold uppercase tracking-wider">
            Avg Duration
          </span>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">
              {metrics?.average_duration_ms ? (metrics.average_duration_ms / 1000).toFixed(2) : "0.00"}s
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-3 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            Time to complete single execution
          </p>
        </div>

        <div className="glass rounded-xl p-5 flex flex-col justify-between">
          <span className="text-slate-500 text-xs font-semibold uppercase tracking-wider">
            Failure Rate
          </span>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">
              {metrics?.failure_rate.toFixed(1) || 0}%
            </span>
          </div>
          <div className="w-full bg-slate-950 rounded-full h-1.5 mt-3 border border-slate-900">
            <div
              className="bg-rose-500 h-1.5 rounded-full transition-all duration-500"
              style={{ width: `${Math.min(metrics?.failure_rate || 0, 100)}%` }}
            />
          </div>
        </div>

        <div className="glass rounded-xl p-5 flex flex-col justify-between">
          <span className="text-slate-500 text-xs font-semibold uppercase tracking-wider">
            Retry Rate
          </span>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-white">
              {metrics?.retry_rate.toFixed(1) || 0}%
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-3 flex items-center gap-1">
            <Shuffle className="w-3.5 h-3.5" />
            Jobs experiencing retries
          </p>
        </div>
      </div>
    </div>
  );
};

import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import api from "../services/api";
import {
  LayoutDashboard,
  Boxes,
  FileCode,
  Activity,
  LogOut,
  Plus,
  X,
  Menu,
} from "lucide-react";

interface LayoutProps {
  children: React.ReactNode;
}

export const Layout: React.FC<LayoutProps> = ({ children }) => {
  const { user, projects, activeProject, selectProject, refreshProjects, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [showProjModal, setShowProjModal] = useState(false);
  const [newProjName, setNewProjName] = useState("");
  const [newProjDesc, setNewProjDesc] = useState("");
  const [projLoading, setProjLoading] = useState(false);

  const menuItems = [
    { name: "Dashboard", path: "/", icon: LayoutDashboard },
    { name: "Queue Explorer", path: "/queues", icon: Boxes },
    { name: "Job Explorer", path: "/jobs", icon: FileCode },
    { name: "Worker Monitor", path: "/workers", icon: Activity },
  ];

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName || !user || projects.length === 0) return;
    
    setProjLoading(true);
    try {
      // Find org
      const defaultOrgId = projects[0]?.organization_id;
      if (defaultOrgId) {
        const newProj = await api.post("/projects/", {
          name: newProjName,
          description: newProjDesc,
          organization_id: defaultOrgId
        });
        await refreshProjects();
        selectProject(newProj);
        setNewProjName("");
        setNewProjDesc("");
        setShowProjModal(false);
      }
    } catch (err) {
      alert("Failed to create project");
    } finally {
      setProjLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-background">
      {/* Sidebar - Desktop */}
      <aside className="hidden md:flex flex-col w-64 glass border-r border-slate-900 z-20">
        <div className="p-6 flex items-center gap-3 border-b border-slate-900">
          <Activity className="w-6 h-6 text-blue-400" />
          <span className="font-extrabold text-xl tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-blue-400 to-indigo-400">
            Chronos
          </span>
        </div>

        {/* Project Switcher */}
        <div className="p-4 border-b border-slate-900">
          <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
            Active Project
          </label>
          <div className="flex gap-2">
            <select
              value={activeProject?.id || ""}
              onChange={(e) => {
                const proj = projects.find((p) => p.id === e.target.value);
                if (proj) selectProject(proj);
              }}
              className="flex-1 bg-slate-950 text-slate-200 border border-slate-800 text-sm rounded-lg p-2 focus:ring-1 focus:ring-blue-500 focus:outline-none"
            >
              {projects.map((proj) => (
                <option key={proj.id} value={proj.id}>
                  {proj.name}
                </option>
              ))}
            </select>
            <button
              onClick={() => setShowProjModal(true)}
              className="p-2 bg-slate-950 border border-slate-800 hover:border-slate-700 text-slate-400 hover:text-white rounded-lg transition-colors"
              title="New Project"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all ${
                  isActive
                    ? "bg-blue-500/10 text-blue-400 border border-blue-500/20 glow"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-950/40"
                }`}
              >
                <Icon className="w-4 h-4" />
                {item.name}
              </Link>
            );
          })}
        </nav>

        {/* User Info & Logout */}
        <div className="p-4 border-t border-slate-900 bg-slate-950/40">
          <div className="mb-3">
            <p className="text-sm font-semibold text-white truncate">
              {user?.full_name || "User"}
            </p>
            <p className="text-xs text-slate-500 truncate">{user?.email}</p>
          </div>
          <button
            onClick={() => {
              logout();
              navigate("/login");
            }}
            className="flex items-center gap-2 w-full text-left px-3 py-2 text-xs font-semibold text-red-400 hover:bg-red-950/20 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Log Out
          </button>
        </div>
      </aside>

      {/* Main Panel Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Header - Mobile */}
        <header className="flex md:hidden items-center justify-between p-4 border-b border-slate-900 glass z-30">
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-blue-400" />
            <span className="font-bold text-lg text-white">Chronos</span>
          </div>
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-2 text-slate-400 hover:text-white"
          >
            <Menu className="w-6 h-6" />
          </button>
        </header>

        {/* Mobile Navigation Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-40 md:hidden flex">
            <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm" onClick={() => setMobileOpen(false)} />
            <aside className="relative flex flex-col w-64 bg-slate-950 border-r border-slate-900 p-6 h-full z-50">
              <div className="flex items-center justify-between mb-8">
                <span className="font-extrabold text-xl text-white">Chronos</span>
                <button onClick={() => setMobileOpen(false)} className="text-slate-400 hover:text-white">
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Project switcher */}
              <div className="mb-6">
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">
                  Project
                </label>
                <select
                  value={activeProject?.id || ""}
                  onChange={(e) => {
                    const proj = projects.find((p) => p.id === e.target.value);
                    if (proj) selectProject(proj);
                  }}
                  className="w-full bg-slate-900 text-slate-200 border border-slate-800 text-sm rounded-lg p-2 focus:outline-none"
                >
                  {projects.map((proj) => (
                    <option key={proj.id} value={proj.id}>
                      {proj.name}
                    </option>
                  ))}
                </select>
              </div>

              {/* Nav links */}
              <nav className="flex-1 space-y-1">
                {menuItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = location.pathname === item.path;
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium ${
                        isActive ? "bg-blue-500/10 text-blue-400" : "text-slate-400 hover:text-white"
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      {item.name}
                    </Link>
                  );
                })}
              </nav>

              {/* Mobile logout */}
              <div className="pt-6 border-t border-slate-900">
                <button
                  onClick={() => {
                    logout();
                    navigate("/login");
                  }}
                  className="flex items-center gap-2 text-red-400 hover:text-red-300 font-semibold text-sm"
                >
                  <LogOut className="w-4 h-4" />
                  Log Out
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 p-6 md:p-8 overflow-y-auto relative z-10">
          {children}
        </main>
      </div>

      {/* Create Project Modal */}
      {showProjModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm" onClick={() => setShowProjModal(false)} />
          <div className="relative w-full max-w-md glass rounded-2xl p-6 glow z-50">
            <h3 className="text-lg font-bold text-white mb-4">Create New Project</h3>
            <form onSubmit={handleCreateProject} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
                  Project Name
                </label>
                <input
                  type="text"
                  required
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  placeholder="e.g. Production API Tasks"
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5 uppercase tracking-wider">
                  Description
                </label>
                <textarea
                  value={newProjDesc}
                  onChange={(e) => setNewProjDesc(e.target.value)}
                  placeholder="e.g. Schedule background emails and analytical jobs"
                  rows={3}
                  className="w-full bg-slate-950 border border-slate-800 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500"
                />
              </div>
              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowProjModal(false)}
                  className="px-4 py-2 text-sm text-slate-400 hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={projLoading}
                  className="px-4 py-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white text-sm font-semibold rounded-xl"
                >
                  {projLoading ? "Creating..." : "Create"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

import React, { createContext, useState, useEffect, useContext } from "react";
import api from "../services/api";

interface User {
  id: string;
  email: string;
  full_name?: string;
}

interface Project {
  id: string;
  name: string;
  description?: string;
  organization_id: string;
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  projects: Project[];
  activeProject: Project | null;
  login: (email: string, password: string) => Promise<void>;
  signup: (email: string, password: string, fullName: string) => Promise<void>;
  logout: () => void;
  selectProject: (project: Project) => void;
  refreshProjects: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProject, setActiveProject] = useState<Project | null>(null);

  const fetchUserAndProjects = async () => {
    try {
      const userDetails = await api.get("/auth/me");
      setUser(userDetails);
      
      const projectList = await api.get("/projects/");
      setProjects(projectList);
      
      // Restore active project selection or pick the first one
      const storedProjectId = localStorage.getItem("scheduler_project_id");
      const matchedProject = projectList.find((p: Project) => p.id === storedProjectId);
      
      if (matchedProject) {
        setActiveProject(matchedProject);
      } else if (projectList.length > 0) {
        setActiveProject(projectList[0]);
        localStorage.setItem("scheduler_project_id", projectList[0].id);
      } else {
        setActiveProject(null);
      }
    } catch (err) {
      // User is not logged in or session expired
      api.clearToken();
      setUser(null);
      setProjects([]);
      setActiveProject(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const token = localStorage.getItem("scheduler_token");
    if (token) {
      fetchUserAndProjects();
    } else {
      setLoading(false);
    }
  }, []);

  const login = async (email: string, password: string) => {
    setLoading(true);
    try {
      const data = await api.post("/auth/login-json", { email, password });
      api.setToken(data.access_token);
      await fetchUserAndProjects();
    } catch (err) {
      setLoading(false);
      throw err;
    }
  };

  const signup = async (email: string, password: string, fullName: string) => {
    setLoading(true);
    try {
      await api.post("/auth/signup", { email, password, full_name: fullName });
      // Login automatically
      const data = await api.post("/auth/login-json", { email, password });
      api.setToken(data.access_token);
      await fetchUserAndProjects();
    } catch (err) {
      setLoading(false);
      throw err;
    }
  };

  const logout = () => {
    api.clearToken();
    setUser(null);
    setProjects([]);
    setActiveProject(null);
  };

  const selectProject = (project: Project) => {
    setActiveProject(project);
    localStorage.setItem("scheduler_project_id", project.id);
  };

  const refreshProjects = async () => {
    try {
      const projectList = await api.get("/projects/");
      setProjects(projectList);
      if (projectList.length > 0 && (!activeProject || !projectList.find((p: Project) => p.id === activeProject.id))) {
        setActiveProject(projectList[0]);
        localStorage.setItem("scheduler_project_id", projectList[0].id);
      }
    } catch (err) {
      console.error("Failed to refresh projects", err);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        projects,
        activeProject,
        login,
        signup,
        logout,
        selectProject,
        refreshProjects,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

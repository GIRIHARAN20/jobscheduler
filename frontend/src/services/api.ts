const API_BASE = "http://localhost:8000/api/v1";

class ApiClient {
  private getToken(): string | null {
    return localStorage.getItem("scheduler_token");
  }

  setToken(token: string) {
    localStorage.setItem("scheduler_token", token);
  }

  clearToken() {
    localStorage.removeItem("scheduler_token");
    localStorage.removeItem("scheduler_project_id");
  }

  async request(path: string, options: RequestInit = {}): Promise<any> {
    const url = `${API_BASE}${path}`;
    const token = self.window ? this.getToken() : null;
    
    const headers = new Headers(options.headers || {});
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }
    
    // Default to JSON content type if payload exists and not form-data
    if (options.body && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const response = await fetch(url, {
      ...options,
      headers,
    });

    if (response.status === 204) {
      return null;
    }

    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.detail || "Something went wrong");
    }

    return data;
  }

  get(path: string, options: RequestInit = {}) {
    return this.request(path, { ...options, method: "GET" });
  }

  post(path: string, body?: any, options: RequestInit = {}) {
    return this.request(path, {
      ...options,
      method: "POST",
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  put(path: string, body?: any, options: RequestInit = {}) {
    return this.request(path, {
      ...options,
      method: "PUT",
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  delete(path: string, options: RequestInit = {}) {
    return this.request(path, { ...options, method: "DELETE" });
  }
}

export const api = new ApiClient();
export default api;

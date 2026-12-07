import { useEffect, useState } from "react";
import { AuthContext } from "./AuthContext";
import {
  getCurrentUser,
  refreshSession,
  loginUser,
  logoutUser,
} from "../lib/auth";

let restoreRequest;

async function restoreSession() {
  try {
    const result = await getCurrentUser();
    return result.user;
  } catch (error) {
    if (error.status !== 401) throw error;

    try {
      await refreshSession();
      const result = await getCurrentUser();
      return result.user;
    } catch (refreshError) {
      if (refreshError.status === 401) return null;
      throw refreshError;
    }
  }
}

export default function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState("");

  useEffect(() => {
    let active = true;

    restoreRequest ??= restoreSession().finally(() => {
      restoreRequest = undefined;
    });

    restoreRequest
      .then((currentUser) => {
        if (active) setUser(currentUser);
      })
      .catch(() => {
        if (active) {
          setSessionError("Unable to verify your session.");
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function login(data) {
    const result = await loginUser(data);
    setUser(result.user);
    setSessionError("");
    return result.user;
  }

  async function logout() {
    await logoutUser();
    setUser(null);
    setSessionError("");
  }

  return (
    <AuthContext.Provider
      value={{ user, loading, sessionError, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}
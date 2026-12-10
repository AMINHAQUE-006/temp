"use client";
import { createContext, useContext, useEffect, useState } from "react";
import {
  onIdTokenChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { useQueryClient } from "@tanstack/react-query";
import { auth, configurationError } from "@/firebase/client";
import { api } from "@/lib/api/client";
const AuthContext = createContext(null);
export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(auth));
  const [error, setError] = useState(configurationError);
  const cache = useQueryClient();
  useEffect(() => {
    if (!auth) return;
    let generation = 0;
    const unsubscribe = onIdTokenChanged(auth, async (user) => {
      const run = ++generation;
      setLoading(true);
      cache.clear();
      if (!user) {
        setCurrentUser(null);
        setLoading(false);
        return;
      }
      try {
        const me = await api("me");
        if (run === generation) {
          setCurrentUser(me);
          setError(null);
        }
      } catch (err) {
        if (run === generation) {
          setCurrentUser(null);
          setError(err.message);
        }
      } finally {
        if (run === generation) setLoading(false);
      }
    });
    return () => {
      generation++;
      unsubscribe();
    };
  }, [cache]);
  const login = async (email, password) => {
    if (!auth) throw new Error(configurationError);
    setError(null);
    return signInWithEmailAndPassword(auth, email, password);
  };
  const logout = async () => {
    if (auth) await signOut(auth);
    cache.clear();
    setCurrentUser(null);
  };
  const getPasswordResetEmail = async (email) => {
    if (!auth) throw new Error(configurationError);
    await sendPasswordResetEmail(auth, email, {
      url: `${window.location.origin}/auth/login`,
    });
  };
  return (
    <AuthContext.Provider
      value={{
        currentUser,
        loading,
        error,
        login,
        logout,
        getPasswordResetEmail,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);

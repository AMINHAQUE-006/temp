"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "@/lib/api/client";
export function useLeaveBalance(year, employeeId) {
  return useQuery({
    queryKey: ["leave-balances", year, employeeId],
    queryFn: ({ signal }) =>
      api("leave/balances", { query: { year, employeeId }, signal }),
  });
}
export function useAllEmployeesLeaveBalance(year) {
  return useLeaveBalance(year);
}
export function useLeaveRequests(filters = {}) {
  return useQuery({
    queryKey: ["leave-requests", filters],
    queryFn: ({ signal }) =>
      api("leave/requests", { query: { ...filters, limit: 20 }, signal }),
    refetchInterval: 30000,
  });
}
export function useMyLeaveRequests(filters = {}) {
  return useLeaveRequests({ ...filters, mine: true });
}
export function useLeaveStatsQuery() {
  return useQuery({
    queryKey: ["dashboard"],
    queryFn: ({ signal }) => api("dashboard", { signal }),
    refetchInterval: 30000,
  });
}
export function useUpdateLeaveBalance() {
  const cache = useQueryClient();
  return useMutation({
    mutationFn: ({ id, leaves }) =>
      api(`leave/balances/${id}`, { method: "PATCH", body: { leaves } }),
    onSuccess: () => cache.invalidateQueries(),
  });
}

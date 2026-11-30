import { api } from "../api.ts";
import { parseWorkOrder, parseWorkOrders } from "./work-order-contract.ts";
import type { WorkOrder, WorkOrderWrite } from "./work-order-contract.ts";

export async function listWorkOrders(
  view: "mine" | "admin",
  skip: number,
  take: number,
  signal?: AbortSignal,
): Promise<WorkOrder[]> {
  const path = view === "mine" ? "/work-orders" : "/work-orders/admin/all";
  const { data } = await api.get<unknown>(path, {
    params: { skip, take },
    signal,
  });
  return parseWorkOrders(data);
}

function writtenWorkOrder(data: unknown): WorkOrder {
  try {
    return parseWorkOrder(data);
  } catch {
    throw new Error(
      "La API respondió con un formato inesperado. Consulta el listado antes de repetir la escritura.",
    );
  }
}

export async function createWorkOrder(
  input: WorkOrderWrite,
): Promise<WorkOrder> {
  const { data } = await api.post<unknown>("/work-orders", input);
  return writtenWorkOrder(data);
}

export async function updateWorkOrder(
  id: string,
  input: Partial<WorkOrderWrite>,
): Promise<WorkOrder> {
  const { data } = await api.patch<unknown>(
    `/work-orders/${encodeURIComponent(id)}`,
    input,
  );
  return writtenWorkOrder(data);
}

export async function deleteWorkOrder(id: string): Promise<void> {
  const { data } = await api.delete<unknown>(
    `/work-orders/${encodeURIComponent(id)}`,
  );
  if (
    typeof data !== "object" ||
    data === null ||
    !("ok" in data) ||
    data.ok !== true
  ) {
    throw new Error(
      "La API no confirmó la eliminación. Consulta el listado antes de repetir.",
    );
  }
}

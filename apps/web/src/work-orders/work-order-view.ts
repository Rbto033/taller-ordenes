import type {
  Priority,
  WorkOrder,
  WorkOrderStatus,
} from "./work-order-contract.ts";

export interface OrderFilters {
  status: WorkOrderStatus | "ALL";
  priority: Priority | "ALL";
  search: string;
  onlyOverdue: boolean;
  hideDelivered: boolean;
}

export const NO_FILTERS: OrderFilters = {
  status: "ALL",
  priority: "ALL",
  search: "",
  onlyOverdue: false,
  hideDelivered: false,
};

const FLOW: WorkOrderStatus[] = ["RECEIVED", "IN_REPAIR", "READY", "DELIVERED"];

const PRIORITY_RANK: Record<Priority, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };

/** Siguiente estado del flujo, o null si la orden ya fue entregada. */
export function nextStatus(status: WorkOrderStatus): WorkOrderStatus | null {
  return FLOW[FLOW.indexOf(status) + 1] ?? null;
}

function dayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** Vencida: tiene fecha límite anterior a hoy y aún no fue entregada. */
export function isOverdue(order: WorkOrder, now = new Date()): boolean {
  if (order.dueDate === null || order.status === "DELIVERED") return false;
  return new Date(order.dueDate).toISOString().slice(0, 10) < dayKey(now);
}

/** Vence pronto: la fecha límite es hoy o cae en los próximos `days` días. */
export function isDueSoon(
  order: WorkOrder,
  now = new Date(),
  days = 2,
): boolean {
  if (order.dueDate === null || order.status === "DELIVERED") return false;
  const due = new Date(order.dueDate).toISOString().slice(0, 10);
  const limit = new Date(now);
  limit.setDate(limit.getDate() + days);
  return due >= dayKey(now) && due <= dayKey(limit);
}

export function filterOrders(
  orders: WorkOrder[],
  filters: OrderFilters,
  now = new Date(),
): WorkOrder[] {
  const text = filters.search.trim().toLowerCase();
  return orders.filter(
    (order) =>
      (filters.status === "ALL" || order.status === filters.status) &&
      (filters.priority === "ALL" || order.priority === filters.priority) &&
      (!filters.hideDelivered || order.status !== "DELIVERED") &&
      (!filters.onlyOverdue || isOverdue(order, now)) &&
      (text === "" ||
        order.vehiclePlate.toLowerCase().includes(text) ||
        order.title.toLowerCase().includes(text)),
  );
}

/** Prioridad alta primero; a igual prioridad, la fecha límite más próxima. */
export function sortOrders(orders: WorkOrder[]): WorkOrder[] {
  return [...orders].sort((a, b) => {
    const byPriority = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
    if (byPriority !== 0) return byPriority;
    if (a.dueDate === b.dueDate) return 0;
    if (a.dueDate === null) return 1;
    if (b.dueDate === null) return -1;
    return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
  });
}

export function summarize(orders: WorkOrder[], now = new Date()) {
  const byStatus: Record<WorkOrderStatus, number> = {
    RECEIVED: 0,
    IN_REPAIR: 0,
    READY: 0,
    DELIVERED: 0,
  };
  let overdue = 0;
  let totalCost = 0;
  for (const order of orders) {
    byStatus[order.status] += 1;
    if (isOverdue(order, now)) overdue += 1;
    totalCost += order.estimatedCost;
  }
  return { byStatus, overdue, totalCost };
}

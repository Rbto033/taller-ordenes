export type Priority = "LOW" | "MEDIUM" | "HIGH";
export type WorkOrderStatus = "RECEIVED" | "IN_REPAIR" | "READY" | "DELIVERED";

export interface WorkOrder {
  id: string;
  title: string;
  description: string | null;
  priority: Priority;
  status: WorkOrderStatus;
  dueDate: string | null;
  vehiclePlate: string;
  estimatedCost: number;
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateWorkOrderInput {
  title: string;
  description?: string;
  vehiclePlate: string;
  estimatedCost: number;
}

export const PAGE_SIZE = 20;
export const MAX_DESCRIPTION = 500;
const MAX_COST = 2_147_483_647;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PLATE_PATTERN = /^([A-Z]{4}\d{2}|[A-Z]{2}\d{4})$/;

export const PRIORITY_LABEL: Record<Priority, string> = {
  LOW: "Baja",
  MEDIUM: "Media",
  HIGH: "Alta",
};

export const STATUS_LABEL: Record<WorkOrderStatus, string> = {
  RECEIVED: "Recibida",
  IN_REPAIR: "En reparación",
  READY: "Lista",
  DELIVERED: "Entregada",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isDateString(value: unknown): value is string {
  return typeof value === "string" && !Number.isNaN(Date.parse(value));
}

function isWorkOrder(value: unknown): value is WorkOrder {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "string" &&
    UUID_PATTERN.test(value.id) &&
    typeof value.title === "string" &&
    (value.description === null || typeof value.description === "string") &&
    typeof value.priority === "string" &&
    ["LOW", "MEDIUM", "HIGH"].includes(value.priority) &&
    typeof value.status === "string" &&
    ["RECEIVED", "IN_REPAIR", "READY", "DELIVERED"].includes(value.status) &&
    (value.dueDate === null || isDateString(value.dueDate)) &&
    typeof value.vehiclePlate === "string" &&
    value.vehiclePlate.length > 0 &&
    typeof value.estimatedCost === "number" &&
    Number.isInteger(value.estimatedCost) &&
    value.estimatedCost >= 0 &&
    typeof value.ownerId === "string" &&
    UUID_PATTERN.test(value.ownerId) &&
    isDateString(value.createdAt) &&
    isDateString(value.updatedAt)
  );
}

export function parseWorkOrder(value: unknown): WorkOrder {
  if (!isWorkOrder(value)) {
    throw new Error(
      "Respuesta incompatible: se esperaba una orden de trabajo con el contrato de la API.",
    );
  }
  return value;
}

export function parseWorkOrders(value: unknown): WorkOrder[] {
  if (!Array.isArray(value)) {
    throw new Error(
      "Respuesta incompatible: GET /work-orders debe devolver un arreglo JSON.",
    );
  }
  return value.map((item: unknown) => parseWorkOrder(item));
}

export function createWorkOrderInput(
  title: string,
  vehiclePlate: string,
  estimatedCost: string,
  description = "",
): CreateWorkOrderInput {
  const normalizedTitle = title.trim();
  if (normalizedTitle.length === 0 || normalizedTitle.length > 200) {
    throw new Error(
      "El título debe tener entre 1 y 200 caracteres, sin espacios exteriores.",
    );
  }

  const plate = vehiclePlate.trim().toUpperCase();
  if (!PLATE_PATTERN.test(plate)) {
    throw new Error("Patente inválida (ej: ABCD12 o AB1234).");
  }

  const rawCost = estimatedCost.trim();
  let cost = 0;
  if (rawCost !== "") {
    if (!/^\d+$/.test(rawCost) || Number(rawCost) > MAX_COST) {
      throw new Error(
        "El costo estimado debe ser un entero entre 0 y 2147483647.",
      );
    }
    cost = Number(rawCost);
  }

  const normalizedDescription = description.trim();
  if (normalizedDescription.length > MAX_DESCRIPTION) {
    throw new Error(
      `La descripción no puede superar los ${MAX_DESCRIPTION} caracteres.`,
    );
  }

  return {
    title: normalizedTitle,
    ...(normalizedDescription ? { description: normalizedDescription } : {}),
    vehiclePlate: plate,
    estimatedCost: cost,
  };
}

export interface WorkOrderFormFields {
  title: string;
  description: string;
  vehiclePlate: string;
  estimatedCost: string;
  priority: Priority;
  status: WorkOrderStatus;
  dueDate: string;
}

export interface WorkOrderWrite {
  title: string;
  description: string | null;
  vehiclePlate: string;
  estimatedCost: number;
  priority: Priority;
  status: WorkOrderStatus;
  dueDate: string | null;
}

const dateLabel = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "medium",
  timeZone: "UTC",
});

export function formatDueDate(value: string | null): string {
  return value === null ? "Sin fecha" : dateLabel.format(new Date(value));
}

function calendarDay(value: string | null): string {
  return value === null ? "" : new Date(value).toISOString().slice(0, 10);
}

export function workOrderFormFields(order?: WorkOrder): WorkOrderFormFields {
  if (order) {
    return {
      title: order.title,
      description: order.description ?? "",
      vehiclePlate: order.vehiclePlate,
      estimatedCost: String(order.estimatedCost),
      priority: order.priority,
      status: order.status,
      dueDate: calendarDay(order.dueDate),
    };
  }
  return {
    title: "",
    description: "",
    vehiclePlate: "",
    estimatedCost: "",
    priority: "MEDIUM",
    status: "RECEIVED",
    dueDate: "",
  };
}

function toDueDate(value: string): string | null {
  if (value === "") return null;
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("Selecciona una fecha válida.");
  }
  const instant = `${value}T00:00:00.000Z`;
  const date = new Date(instant);
  if (Number.isNaN(date.getTime()) || date.toISOString() !== instant) {
    throw new Error("Selecciona una fecha válida.");
  }
  return instant;
}

function normalizeDescription(value: string): string | null {
  const description = value.trim();
  if (description.length > MAX_DESCRIPTION) {
    throw new Error(
      `La descripción admite hasta ${MAX_DESCRIPTION} caracteres.`,
    );
  }
  return description || null;
}

export function buildWorkOrderWrite(
  fields: WorkOrderFormFields,
): WorkOrderWrite {
  const base = createWorkOrderInput(
    fields.title,
    fields.vehiclePlate,
    fields.estimatedCost,
    fields.description,
  );
  return {
    title: base.title,
    description: normalizeDescription(fields.description),
    vehiclePlate: base.vehiclePlate,
    estimatedCost: base.estimatedCost,
    priority: fields.priority,
    status: fields.status,
    dueDate: toDueDate(fields.dueDate),
  };
}

export function buildWorkOrderPatch(
  fields: WorkOrderFormFields,
  order: WorkOrder,
): Partial<WorkOrderWrite> {
  const patch: Partial<WorkOrderWrite> = {};

  if (fields.title !== order.title) {
    const { title } = createWorkOrderInput(
      fields.title,
      order.vehiclePlate,
      String(order.estimatedCost),
    );
    if (title !== order.title) patch.title = title;
  }

  if (fields.description !== (order.description ?? "")) {
    const description = normalizeDescription(fields.description);
    if (description !== order.description) patch.description = description;
  }

  if (fields.vehiclePlate.trim().toUpperCase() !== order.vehiclePlate) {
    const { vehiclePlate } = createWorkOrderInput(
      order.title,
      fields.vehiclePlate,
      String(order.estimatedCost),
    );
    if (vehiclePlate !== order.vehiclePlate) patch.vehiclePlate = vehiclePlate;
  }

  if (fields.estimatedCost.trim() !== String(order.estimatedCost)) {
    const { estimatedCost } = createWorkOrderInput(
      order.title,
      order.vehiclePlate,
      fields.estimatedCost,
    );
    if (estimatedCost !== order.estimatedCost) {
      patch.estimatedCost = estimatedCost;
    }
  }

  if (fields.priority !== order.priority) patch.priority = fields.priority;
  if (fields.status !== order.status) patch.status = fields.status;
  if (fields.dueDate !== calendarDay(order.dueDate)) {
    patch.dueDate = toDueDate(fields.dueDate);
  }

  return patch;
}

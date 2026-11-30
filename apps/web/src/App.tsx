import { useRef, useState } from "react";
import type { FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api.ts";
import { apiErrorMessage } from "./api-error.ts";
import { parseMe } from "./auth/auth-contract.ts";
import { getSession } from "./auth/session-store.ts";
import type { Session } from "./auth/session-store.ts";
import WorkOrderForm from "./work-orders/WorkOrderForm.tsx";
import {
  createWorkOrder,
  deleteWorkOrder,
  listWorkOrders,
  updateWorkOrder,
} from "./work-orders/work-orders.api.ts";
import {
  buildWorkOrderPatch,
  buildWorkOrderWrite,
  formatDueDate,
  PAGE_SIZE,
  PRIORITY_LABEL,
  STATUS_LABEL,
  workOrderFormFields,
} from "./work-orders/work-order-contract.ts";
import type {
  WorkOrder,
  WorkOrderFormFields,
  WorkOrderWrite,
} from "./work-orders/work-order-contract.ts";

type Operation =
  | { kind: "create"; input: WorkOrderWrite }
  | { kind: "update"; id: string; input: Partial<WorkOrderWrite> }
  | { kind: "delete"; id: string };

async function applyOperation(operation: Operation) {
  switch (operation.kind) {
    case "create":
      await createWorkOrder(operation.input);
      break;
    case "update":
      await updateWorkOrder(operation.id, operation.input);
      break;
    case "delete":
      await deleteWorkOrder(operation.id);
      break;
  }
}

const writeMessages = {
  create: "Orden creada.",
  update: "Orden actualizada.",
  delete: "Orden eliminada.",
};

export default function App({ session }: { session: Session }) {
  const client = useQueryClient();
  const owner = session.user.sub;
  const scope = ["work-orders", owner, session.id] as const;

  const [selectedView, setSelectedView] = useState<"mine" | "admin">("mine");
  const [offsets, setOffsets] = useState({ mine: 0, admin: 0 });
  const [editing, setEditing] = useState<WorkOrder | null>(null);
  const [fields, setFields] = useState<WorkOrderFormFields>(() =>
    workOrderFormFields(),
  );
  const [inputError, setInputError] = useState("");
  const [notice, setNotice] = useState("");
  const writing = useRef(false);

  const titleInput = () => document.getElementById("wo-title")?.focus();

  const identity = useQuery({
    queryKey: ["me", owner, session.id],
    async queryFn({ signal }) {
      const { data } = await api.get<unknown>("/auth/me", { signal });
      const user = parseMe(data);
      if (user.sub !== owner) {
        throw new Error("La API devolvió una identidad de otra cuenta.");
      }
      return user;
    },
    initialData: session.user,
    initialDataUpdatedAt: 0,
    staleTime: 0,
  });

  const admin = identity.isSuccess && identity.data.role === "ADMIN";
  const view = admin && selectedView === "admin" ? "admin" : "mine";
  const skip = offsets[view];

  const orders = useQuery({
    queryKey: [...scope, view, { skip, take: PAGE_SIZE }],
    queryFn: ({ signal }) => listWorkOrders(view, skip, PAGE_SIZE, signal),
    staleTime: view === "admin" ? 0 : 30_000,
  });

  function resetForm() {
    setEditing(null);
    setFields(workOrderFormFields());
    setInputError("");
  }

  const mutation = useMutation({
    mutationFn: applyOperation,
    onSuccess: async (_, operation) => {
      if (getSession()?.id !== session.id) return;
      if (operation.kind !== "delete" || operation.id === editing?.id) {
        resetForm();
      }
      if (operation.kind === "create") {
        setOffsets((pages) => ({ ...pages, mine: 0 }));
      }
      setNotice(writeMessages[operation.kind]);
      await client.invalidateQueries({ queryKey: scope });
    },
  });

  function clearFeedback() {
    setInputError("");
    setNotice("");
    mutation.reset();
  }

  async function write(operation: Operation) {
    if (writing.current) return;
    writing.current = true;
    clearFeedback();
    try {
      await mutation.mutateAsync(operation);
    } catch {
      // El estado isError de la mutación informa el error en la pantalla.
    } finally {
      writing.current = false;
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (view !== "mine" || writing.current) return;
    try {
      if (!editing) {
        void write({ kind: "create", input: buildWorkOrderWrite(fields) });
        return;
      }
      const input = buildWorkOrderPatch(fields, editing);
      if (Object.keys(input).length === 0) {
        clearFeedback();
        setInputError("Cambia al menos un campo para guardar la edición.");
        return;
      }
      void write({ kind: "update", id: editing.id, input });
    } catch (cause) {
      clearFeedback();
      setInputError(apiErrorMessage(cause));
    }
  }

  function edit(order: WorkOrder) {
    clearFeedback();
    setEditing(order);
    setFields(workOrderFormFields(order));
    titleInput();
  }

  async function refreshView() {
    if (view === "mine") {
      await Promise.all([identity.refetch(), orders.refetch()]);
      return;
    }
    const updated = await identity.refetch();
    if (updated.isSuccess && updated.data.role === "ADMIN") {
      await orders.refetch();
    }
  }

  const busy = mutation.isPending;
  const visibleOrders =
    view === "admin" &&
    (orders.isError || orders.isFetching || identity.isFetching)
      ? undefined
      : orders.data;

  return (
    <>
      <section className="panel toolbar" aria-label="Cuenta">
        <div className="account">
          <p>
            {identity.data.email}{" "}
            <strong className="role">
              {identity.isSuccess
                ? identity.data.role
                : "Rol pendiente de verificación"}
            </strong>
          </p>
          {identity.isError && (
            <p role="alert" className="error">
              {apiErrorMessage(identity.error)}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={() => void refreshView()}
          disabled={busy || identity.isFetching || orders.isFetching}
        >
          Actualizar
        </button>
      </section>

      {admin && (
        <nav className="actions" aria-label="Vistas de órdenes">
          <button
            type="button"
            aria-pressed={view === "mine"}
            disabled={busy}
            onClick={() => setSelectedView("mine")}
          >
            Mis órdenes
          </button>
          <button
            type="button"
            aria-pressed={view === "admin"}
            disabled={busy}
            onClick={() => setSelectedView("admin")}
          >
            Todas las órdenes
          </button>
        </nav>
      )}

      {inputError && (
        <p role="alert" className="error">
          {inputError}
        </p>
      )}
      {mutation.isError && (
        <p role="alert" className="error">
          {apiErrorMessage(mutation.error, true)}
        </p>
      )}
      {notice && <p role="status">{notice}</p>}

      <div className={view === "mine" ? "taskboard-grid" : "admin-grid"}>
        {view === "mine" && (
          <WorkOrderForm
            fields={fields}
            editing={editing !== null}
            busy={busy}
            onChange={setFields}
            onSubmit={submit}
            onCancel={() => {
              resetForm();
              clearFeedback();
              titleInput();
            }}
          />
        )}

        <section className="panel" aria-labelledby="work-order-list-heading">
          <h2 id="work-order-list-heading">
            {view === "mine" ? "Mis órdenes" : "Todas las órdenes"}
          </h2>
          {view === "admin" && (
            <p className="muted">Vista administrativa de solo lectura.</p>
          )}
          {orders.isFetching && (
            <p role="status">
              {orders.isPending
                ? "Cargando órdenes..."
                : "Actualizando órdenes..."}
            </p>
          )}
          {orders.isError && (
            <p role="alert" className="error">
              {apiErrorMessage(orders.error)} Usa Actualizar para volver a
              consultar.
              {visibleOrders && " Se muestra la última lectura correcta."}
            </p>
          )}
          {!orders.isError && visibleOrders?.length === 0 && (
            <p>
              {skip > 0
                ? "Esta página está vacía. Vuelve a la anterior."
                : "Todavía no hay órdenes."}
            </p>
          )}
          {visibleOrders && visibleOrders.length > 0 && (
            <ul className="task-list">
              {visibleOrders.map((order) => (
                <li className="task-item" key={order.id}>
                  <h3>{order.title}</h3>
                  {order.description && (
                    <p className="description">{order.description}</p>
                  )}
                  <p className="muted">
                    Patente: {order.vehiclePlate} · Costo: $
                    {order.estimatedCost.toLocaleString("es-CL")} ·{" "}
                    {PRIORITY_LABEL[order.priority]} ·{" "}
                    {STATUS_LABEL[order.status]} ·{" "}
                    {formatDueDate(order.dueDate)}
                  </p>
                  {view === "admin" && (
                    <p className="muted">Propietario: {order.ownerId}</p>
                  )}
                  {view === "mine" && order.ownerId === owner && (
                    <div className="actions">
                      <button
                        type="button"
                        disabled={busy}
                        aria-label={`Editar ${order.title}`}
                        onClick={() => edit(order)}
                      >
                        Editar
                      </button>
                      <button
                        type="button"
                        className="danger"
                        disabled={busy}
                        aria-label={`Eliminar ${order.title}`}
                        onClick={() => {
                          if (window.confirm(`¿Eliminar «${order.title}»?`)) {
                            void write({ kind: "delete", id: order.id });
                          }
                        }}
                      >
                        Eliminar
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          <nav className="actions pagination" aria-label="Páginas de órdenes">
            <button
              type="button"
              disabled={skip === 0 || orders.isFetching || busy}
              onClick={() =>
                setOffsets({
                  ...offsets,
                  [view]: Math.max(0, skip - PAGE_SIZE),
                })
              }
            >
              Anterior
            </button>
            <span>Página {skip / PAGE_SIZE + 1}</span>
            <button
              type="button"
              disabled={
                orders.isFetching ||
                orders.isError ||
                visibleOrders?.length !== PAGE_SIZE ||
                busy
              }
              onClick={() =>
                setOffsets({ ...offsets, [view]: skip + PAGE_SIZE })
              }
            >
              Siguiente
            </button>
          </nav>
        </section>
      </div>
    </>
  );
}

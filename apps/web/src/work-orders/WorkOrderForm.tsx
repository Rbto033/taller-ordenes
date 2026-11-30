import {
  MAX_DESCRIPTION,
  PRIORITY_LABEL,
  STATUS_LABEL,
} from "./work-order-contract.ts";
import type {
  Priority,
  WorkOrderFormFields,
  WorkOrderStatus,
} from "./work-order-contract.ts";
import type { FormEvent } from "react";

export default function WorkOrderForm({
  fields,
  editing,
  busy,
  onChange,
  onSubmit,
  onCancel,
}: {
  fields: WorkOrderFormFields;
  editing: boolean;
  busy: boolean;
  onChange: (fields: WorkOrderFormFields) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onCancel: () => void;
}) {
  return (
    <section className="panel" aria-labelledby="work-order-form-heading">
      <h2 id="work-order-form-heading">
        {editing ? "Editar orden" : "Nueva orden"}
      </h2>
      <form onSubmit={onSubmit}>
        <fieldset disabled={busy}>
          <label htmlFor="wo-title">Título</label>
          <input
            id="wo-title"
            name="title"
            required
            maxLength={200}
            value={fields.title}
            onChange={(event) =>
              onChange({ ...fields, title: event.target.value })
            }
          />

          <label htmlFor="wo-description">Descripción (opcional)</label>
          <textarea
            id="wo-description"
            name="description"
            rows={4}
            maxLength={MAX_DESCRIPTION}
            value={fields.description}
            onChange={(event) =>
              onChange({ ...fields, description: event.target.value })
            }
          />

          <div className="form-grid">
            <div>
              <label htmlFor="wo-plate">Patente</label>
              <input
                id="wo-plate"
                name="vehiclePlate"
                required
                maxLength={6}
                value={fields.vehiclePlate}
                aria-describedby="plate-help"
                onChange={(event) =>
                  onChange({ ...fields, vehiclePlate: event.target.value })
                }
              />
              <p id="plate-help" className="muted">
                Formato ABCD12 o AB1234.
              </p>
            </div>

            <div>
              <label htmlFor="wo-cost">Costo estimado (CLP, opcional)</label>
              <input
                id="wo-cost"
                name="estimatedCost"
                inputMode="numeric"
                value={fields.estimatedCost}
                onChange={(event) =>
                  onChange({ ...fields, estimatedCost: event.target.value })
                }
              />
            </div>
          </div>

          <div className="form-grid">
            <div>
              <label htmlFor="wo-priority">Prioridad</label>
              <select
                id="wo-priority"
                name="priority"
                value={fields.priority}
                onChange={(event) =>
                  onChange({
                    ...fields,
                    priority: event.target.value as Priority,
                  })
                }
              >
                {Object.entries(PRIORITY_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="wo-status">Estado</label>
              <select
                id="wo-status"
                name="status"
                value={fields.status}
                onChange={(event) =>
                  onChange({
                    ...fields,
                    status: event.target.value as WorkOrderStatus,
                  })
                }
              >
                {Object.entries(STATUS_LABEL).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label htmlFor="wo-due">Fecha límite (opcional)</label>
          <input
            id="wo-due"
            name="dueDate"
            type="date"
            min="0001-01-01"
            max="9999-12-31"
            value={fields.dueDate}
            onChange={(event) =>
              onChange({ ...fields, dueDate: event.target.value })
            }
          />

          <div className="actions">
            <button className="primary" type="submit">
              {busy
                ? "Procesando..."
                : editing
                  ? "Guardar cambios"
                  : "Crear orden"}
            </button>
            {editing && (
              <button type="button" onClick={onCancel}>
                Cancelar edición
              </button>
            )}
          </div>
        </fieldset>
      </form>
    </section>
  );
}

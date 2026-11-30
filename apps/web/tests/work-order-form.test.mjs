import assert from "node:assert/strict";
import test from "node:test";
import {
  buildWorkOrderPatch,
  buildWorkOrderWrite,
  formatDueDate,
  workOrderFormFields,
} from "../src/work-orders/work-order-contract.ts";

const fixture = {
  id: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d",
  ownerId: "3e8dbe3d-f82c-44ca-bf5c-e8c918a101c1",
  title: "Cambio de frenos",
  description: "Pastillas delanteras",
  vehiclePlate: "ABCD12",
  estimatedCost: 65000,
  priority: "HIGH",
  status: "IN_REPAIR",
  dueDate: "2026-12-10T18:35:00.000Z",
  createdAt: "2026-11-25T10:00:00.000Z",
  updatedAt: "2026-11-25T10:00:00.000Z",
};

test("la creación envía solo campos editables y usa medianoche UTC", () => {
  const input = buildWorkOrderWrite({
    ...workOrderFormFields(),
    title: "  Ajuste de embrague  ",
    vehiclePlate: "ab1234",
    estimatedCost: "45000",
    dueDate: "2026-12-10",
  });
  assert.deepEqual(input, {
    title: "Ajuste de embrague",
    description: null,
    vehiclePlate: "AB1234",
    estimatedCost: 45000,
    priority: "MEDIUM",
    status: "RECEIVED",
    dueDate: "2026-12-10T00:00:00.000Z",
  });
});

test("la edición preserva la hora previa si el día queda igual", () => {
  const fields = workOrderFormFields(fixture);
  assert.equal(fields.dueDate, "2026-12-10");
  assert.deepEqual(buildWorkOrderPatch(fields, fixture), {});
  assert.deepEqual(
    buildWorkOrderPatch({ ...fields, title: "Otro título" }, fixture),
    {
      title: "Otro título",
    },
  );
});

test("la edición envía null para limpiar opcionales y omite el resto", () => {
  const fields = workOrderFormFields(fixture);
  assert.deepEqual(
    buildWorkOrderPatch({ ...fields, description: "", dueDate: "" }, fixture),
    {
      description: null,
      dueDate: null,
    },
  );
});

test("rechaza fechas inexistentes, patentes inválidas y textos fuera de rango", () => {
  const fields = {
    ...workOrderFormFields(),
    title: "Orden válida",
    vehiclePlate: "ABCD12",
  };
  assert.throws(() =>
    buildWorkOrderWrite({ ...fields, dueDate: "2026-02-30" }),
  );
  assert.throws(() =>
    buildWorkOrderWrite({ ...fields, dueDate: "0000-12-10" }),
  );
  assert.throws(() =>
    buildWorkOrderWrite({ ...fields, description: "x".repeat(501) }),
  );
  assert.throws(() =>
    buildWorkOrderWrite({ ...fields, vehiclePlate: "123456" }),
  );
  assert.equal(
    buildWorkOrderWrite({ ...fields, dueDate: "2028-02-29" }).dueDate,
    "2028-02-29T00:00:00.000Z",
  );
});

test("la medianoche UTC y un horario del mismo día se muestran igual", () => {
  assert.equal(
    formatDueDate("2026-12-10T00:00:00.000Z"),
    formatDueDate(fixture.dueDate),
  );
  assert.equal(formatDueDate(null), "Sin fecha");
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  createWorkOrderInput,
  parseWorkOrder,
  parseWorkOrders,
} from "../src/work-orders/work-order-contract.ts";

const order = {
  id: "00000000-0000-4000-8000-000000000002",
  title: "Cambio de aceite",
  description: null,
  priority: "MEDIUM",
  status: "RECEIVED",
  dueDate: null,
  vehiclePlate: "ABCD12",
  estimatedCost: 45000,
  ownerId: "00000000-0000-4000-8000-000000000001",
  createdAt: "2026-10-15T12:00:00.000Z",
  updatedAt: "2026-10-15T12:00:00.000Z",
};

test("acepta un listado vacío como respuesta válida", () => {
  assert.deepEqual(parseWorkOrders([]), []);
});

test("acepta una orden completa con campos anulables", () => {
  assert.deepEqual(parseWorkOrders([order]), [order]);
});

test("rechaza un envoltorio que no pertenece al contrato", () => {
  assert.throws(() => parseWorkOrders({ items: [order] }), /arreglo JSON/);
});

test("rechaza una prioridad o estado desconocidos", () => {
  assert.throws(() => parseWorkOrder({ ...order, priority: "URGENT" }));
  assert.throws(() => parseWorkOrder({ ...order, status: "CLOSED" }));
});

test("rechaza una fecha inválida", () => {
  assert.throws(() => parseWorkOrder({ ...order, dueDate: "no-es-fecha" }));
});

test("no confunde un campo ausente con un null permitido", () => {
  const incomplete = { ...order };
  delete incomplete.description;
  assert.throws(() => parseWorkOrder(incomplete));
});

test("normaliza título y patente y envía solo los campos permitidos", () => {
  assert.deepEqual(createWorkOrderInput(" Estudiar ", " ab1234 ", "1000"), {
    title: "Estudiar",
    vehiclePlate: "AB1234",
    estimatedCost: 1000,
  });
});

test("rechaza un título compuesto por espacios", () => {
  assert.throws(() => createWorkOrderInput("   ", "ABCD12", ""), /1 y 200/);
});

test("acepta 200 caracteres y rechaza 201", () => {
  assert.equal(
    createWorkOrderInput("A".repeat(200), "ABCD12", "").title.length,
    200,
  );
  assert.throws(
    () => createWorkOrderInput("A".repeat(201), "ABCD12", ""),
    /1 y 200/,
  );
});

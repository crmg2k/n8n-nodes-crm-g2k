// The compiled n8n nodes against a fake CRM (a local server shaped like the API): the trigger subscribes and unsubscribes,
// what arrives comes out as the record, and the node sends each resource to its route and reports the row errors.
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { CrmG2k } = require("../dist/nodes/CrmG2k/CrmG2k.node");
const {
  CrmG2kTrigger,
} = require("../dist/nodes/CrmG2kTrigger/CrmG2kTrigger.node");
const { CrmG2kApi } = require("../dist/credentials/CrmG2kApi.credentials");

let servidor;
let base = "";
let peticiones = [];

before(async () => {
  servidor = http.createServer((req, res) => {
    let texto = "";
    req.on("data", (t) => (texto += t));
    req.on("end", () => {
      const cuerpo = texto ? JSON.parse(texto) : undefined;
      peticiones.push({
        metodo: req.method,
        ruta: req.url,
        cuerpo,
        clave: req.headers.authorization,
      });
      const ok = (data) => res.end(JSON.stringify({ ok: true, data }));
      res.setHeader("content-type", "application/json");
      if (req.method === "POST" && req.url === "/api/v1/suscripciones")
        return ok({ id: 41, modo: "suscripcion" });
      if (req.method === "GET" && req.url === "/api/v1/suscripciones")
        return ok([{ id: 41 }]);
      if (req.method === "DELETE" && req.url === "/api/v1/suscripciones/41")
        return ok(null);
      if (req.method === "POST" && req.url === "/api/v1/terceros") {
        const fila = cuerpo[0];
        return ok({
          filas: [
            fila.nombre_r_social
              ? {
                  fila: 1,
                  resultado: "nuevo",
                  tercero: 512,
                  nombre: fila.nombre_r_social,
                  errores: [],
                }
              : {
                  fila: 1,
                  resultado: "error",
                  tercero: null,
                  errores: ["Falta el NIF o el nombre"],
                },
          ],
        });
      }
      if (
        req.method === "POST" &&
        [
          "/api/v1/facturas",
          "/api/v1/cobros",
          "/api/v1/articulos",
          "/api/v1/clientes",
          "/api/v1/ofertas",
          "/api/v1/partes",
          "/api/v1/adjuntos",
          "/api/v1/incidencias",
        ].includes(req.url)
      )
        return ok({
          filas: [{ fila: 1, resultado: "nuevo", tercero: 512, errores: [] }],
        });
      const empresa = { id: 512, nif: "B12345674", nombre_r_social: "Talleres Levante", tipo_razon: "S" };
      if (req.method === "GET" && req.url === "/api/v1/terceros/512")
        return ok({ ...empresa, notas: "", personas: [], direcciones: [] });
      if (req.method === "GET" && req.url.startsWith("/api/v1/terceros")) return ok([empresa]);
      res.statusCode = 404;
      res.end(JSON.stringify({ ok: false, error: { mensaje: "No existe" } }));
    });
  });
  await new Promise((listo) => servidor.listen(0, "127.0.0.1", listo));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(() => servidor.close());

/** Lo que n8n da a un nodo: la credencial y una petición con ella (como hace n8n con «authenticate»). */
function contexto(parametros = {}, estatico = {}) {
  return {
    getCredentials: async () => ({ url: base, apiKey: "crm_1_buena" }),
    getNodeParameter: (nombre, _i, porDefecto) =>
      nombre in parametros ? parametros[nombre] : porDefecto,
    getWorkflowStaticData: () => estatico,
    logger: { warn: () => {}, debug: () => {}, info: () => {}, error: () => {} },
    getNodeWebhookUrl: () => "https://n8n.ejemplo.es/webhook/crm-g2k",
    getInputData: () => [{ json: {} }],
    getNode: () => ({
      name: "CRM G2K",
      type: "crmG2k",
      typeVersion: 1,
      parameters: {},
    }),
    continueOnFail: () => false,
    getBodyData: () => parametros.cuerpo,
    helpers: {
      returnJsonArray: (lista) => lista.map((json) => ({ json })),
      assertBinaryData: () => ({ fileName: "contrato.pdf" }),
      getBinaryDataBuffer: async () => Buffer.from("%PDF prueba"),
      httpRequestWithAuthentication: async (_credencial, o) => {
        const url = new URL(o.url);
        for (const [k, v] of Object.entries(o.qs ?? {}))
          url.searchParams.set(k, String(v));
        const r = await fetch(url, {
          method: o.method,
          headers: {
            authorization: "Bearer crm_1_buena",
            "content-type": "application/json",
          },
          body: o.body === undefined ? undefined : JSON.stringify(o.body),
        });
        return r.json();
      },
    },
  };
}

test("la credencial va como Bearer y se prueba con /yo", () => {
  const c = new CrmG2kApi();
  assert.equal(
    c.authenticate.properties.headers.Authorization,
    "=Bearer {{$credentials.apiKey}}",
  );
  assert.equal(c.test.request.url, "/yo");
});

test("el disparador se suscribe al activar el flujo y se da de baja al pararlo", async () => {
  peticiones = [];
  const t = new CrmG2kTrigger();
  const estatico = {};
  const ctx = contexto(
    { sucesos: ["tercero.alta", "tercero.cambio"] },
    estatico,
  );
  assert.equal(await t.webhookMethods.default.checkExists.call(ctx), false);
  assert.equal(await t.webhookMethods.default.create.call(ctx), true);
  assert.equal(estatico.suscripcion, 41);
  assert.deepEqual(peticiones[0].cuerpo, {
    url: "https://n8n.ejemplo.es/webhook/crm-g2k",
    sucesos: ["tercero.alta", "tercero.cambio"],
    plataforma: "n8n",
  });
  assert.equal(await t.webhookMethods.default.checkExists.call(ctx), true);
  await t.webhookMethods.default.delete.call(ctx);
  assert.equal(estatico.suscripcion, undefined);
  assert.equal(peticiones.at(-1).ruta, "/api/v1/suscripciones/41");
});

test("lo que llega del CRM sale como el tercero, con el suceso", async () => {
  const t = new CrmG2kTrigger();
  const r = await t.webhook.call(
    contexto({
      cuerpo: {
        id: 8841,
        suceso: "tercero.alta",
        fecha: "x",
        datos: { id: 512, nif: "B12345674" },
      },
    }),
  );
  assert.deepEqual(r.workflowData, [
    [
      {
        json: {
          id: 512,
          nif: "B12345674",
          suceso: "tercero.alta",
          fecha: "x",
          entrega: 8841,
          antes: null,
        },
      },
    ],
  ]);
});

test("Company: create or update with its additional fields, and the row's error", async () => {
  peticiones = [];
  const n = new CrmG2k();
  const [[creado]] = await n.execute.call(
    contexto({
      resource: "company",
      operation: "upsert",
      yourSystemId: "H-1",
      legalName: "Talleres Levante",
      additionalFields: { poblacion: "Valencia", email: "" },
    }),
  );
  assert.equal(creado.json.tercero, 512);
  assert.equal(peticiones[0].ruta, "/api/v1/terceros");
  assert.deepEqual(peticiones[0].cuerpo, [
    { id_externo: "H-1", nombre_r_social: "Talleres Levante", poblacion: "Valencia" },
  ]);
  await assert.rejects(
    n.execute.call(
      contexto({ resource: "company", operation: "upsert", additionalFields: { telefono01: "600" } }),
    ),
    /Falta el NIF o el nombre/,
  );
});

test("Company: get many by tax ID, simplified; get one from the list or by ID", async () => {
  peticiones = [];
  const n = new CrmG2k();
  const [lista] = await n.execute.call(
    contexto({ resource: "company", operation: "getAll", filters: { nif: "B12345674" }, limit: 10 }),
  );
  assert.deepEqual(lista[0].json, { id: 512, nif: "B12345674", nombre_r_social: "Talleres Levante" });
  assert.match(peticiones[0].ruta, /nif=B12345674/);
  assert.match(peticiones[0].ruta, /por_pagina=10/);
  const [[uno]] = await n.execute.call(
    contexto({ resource: "company", operation: "get", companyId: { __rl: true, mode: "list", value: "512" } }),
  );
  assert.equal(peticiones.at(-1).ruta, "/api/v1/terceros/512");
  assert.deepEqual(Object.keys(uno.json).sort(), ["id", "nif", "nombre_r_social", "notas"]);
  const [[crudo]] = await n.execute.call(
    contexto({ resource: "company", operation: "get", companyId: "512", simplify: false }),
  );
  assert.ok(crudo.json.personas);
});

test("the company list for the resource locator searches by name", async () => {
  peticiones = [];
  const n = new CrmG2k();
  const r = await n.methods.listSearch.buscarEmpresas.call(contexto(), "Levante");
  assert.deepEqual(r.results, [{ name: "Talleres Levante (B12345674)", value: "512" }]);
  assert.match(peticiones[0].ruta, /q=Levante/);
});

test("ERP Sales Document: an invoice with its line items and date; delete sends only its code", async () => {
  peticiones = [];
  const n = new CrmG2k();
  const [[f]] = await n.execute.call(
    contexto({
      resource: "erpSalesDocument",
      operation: "upsert",
      documentType: "facturas",
      code: "FV-12",
      customerCode: "C-7",
      date: "2026-11-20T00:00:00",
      number: "FV-2026-0012",
      additionalFields: { total: 1210, origen: "AL-1", origenTipo: "albaran" },
      lineItems: { lineItem: [{ articulo: "A1", titulo: "Tornillos", unidades: 2, base: 1000 }] },
    }),
  );
  assert.equal(f.json.resultado, "nuevo");
  assert.deepEqual(peticiones[0], {
    metodo: "POST",
    ruta: "/api/v1/facturas",
    clave: "Bearer crm_1_buena",
    cuerpo: [
      {
        codigo: "FV-12",
        codigo_cliente: "C-7",
        fecha: "2026-11-20",
        numero: "FV-2026-0012",
        total: 1210,
        origenes: [{ tipo: "albaran", codigo: "AL-1" }],
        lineas: [{ articulo: "A1", titulo: "Tornillos", unidades: 2, base: 1000 }],
      },
    ],
  });
  const [[q]] = await n.execute.call(
    contexto({
      resource: "erpSalesDocument",
      operation: "upsert",
      documentType: "ofertas",
      code: "OF-1",
      date: "2026-11-02",
      number: "P-7",
      additionalFields: { cliente: 7, su_referencia: "Obra" },
    }),
  );
  assert.equal(q.json.resultado, "nuevo");
  assert.equal(peticiones[1].ruta, "/api/v1/ofertas");
  assert.deepEqual(peticiones[1].cuerpo, [
    { codigo: "OF-1", fecha: "2026-11-02", numero: "P-7", cliente: 7, su_referencia: "Obra" },
  ]);
  const [[borrado]] = await n.execute.call(
    contexto({ resource: "erpSalesDocument", operation: "delete", documentType: "facturas", code: "FV-12" }),
  );
  assert.deepEqual(borrado.json, { deleted: true });
  assert.deepEqual(peticiones[2].cuerpo, [{ codigo: "FV-12", baja: "si" }]);
});

test("ERP Receivable: paid, with its due date; delete", async () => {
  peticiones = [];
  const n = new CrmG2k();
  await n.execute.call(
    contexto({
      resource: "erpReceivable",
      operation: "upsert",
      code: "R-1",
      dueDate: "2026-12-20",
      amount: 50,
      paid: true,
      additionalFields: { cliente: 7, devuelto: true },
    }),
  );
  assert.equal(peticiones[0].ruta, "/api/v1/cobros");
  assert.deepEqual(peticiones[0].cuerpo, [
    { codigo: "R-1", cliente: 7, vencimiento: "2026-12-20", importe: 50, pagado: "si", devuelto: "si" },
  ]);
  await n.execute.call(contexto({ resource: "erpReceivable", operation: "delete", code: "R-1" }));
  assert.deepEqual(peticiones[1].cuerpo, [{ codigo: "R-1", baja: "si" }]);
});

test("ERP Product goes with its groups; ERP Customer too, with its company", async () => {
  peticiones = [];
  const n = new CrmG2k();
  await n.execute.call(
    contexto({
      resource: "erpProduct",
      operation: "upsert",
      productCode: "A1",
      additionalFields: { titulo: "Tornillos", agrupaciones: "FER, TOR" },
    }),
  );
  assert.equal(peticiones[0].ruta, "/api/v1/articulos");
  assert.deepEqual(peticiones[0].cuerpo, [{ articulo: "A1", titulo: "Tornillos", agrupaciones: "FER, TOR" }]);
  await n.execute.call(
    contexto({
      resource: "erpCustomer",
      operation: "upsert",
      companyId: { __rl: true, mode: "id", value: "512" },
      customerCode: "C-7",
      additionalFields: { agrupaciones: "VIP", forma_pago: "TR" },
    }),
  );
  assert.equal(peticiones[1].ruta, "/api/v1/clientes");
  assert.deepEqual(peticiones[1].cuerpo, [{ tercero: 512, codigo: "C-7", agrupaciones: "VIP", forma_pago: "TR" }]);
  await n.execute.call(contexto({ resource: "erpProduct", operation: "delete", productCode: "A1" }));
  assert.deepEqual(peticiones[2].cuerpo, [{ articulo: "A1", baja: "si" }]);
});

test("ERP Work Order and ERP File go to their routes; the file in base64 with its name", async () => {
  peticiones = [];
  const n = new CrmG2k();
  await n.execute.call(
    contexto({
      resource: "erpWorkOrder",
      operation: "upsert",
      code: "PT-1",
      customerCode: "C-7",
      date: "2026-11-10T09:00:00",
      additionalFields: { titulo: "Revisión", minutos: 45, resuelto: true },
    }),
  );
  assert.equal(peticiones[0].ruta, "/api/v1/partes");
  assert.deepEqual(peticiones[0].cuerpo, [
    { codigo: "PT-1", codigo_cliente: "C-7", fecha: "2026-11-10", titulo: "Revisión", minutos: 45, resuelto: "si" },
  ]);
  await n.execute.call(
    contexto({ resource: "erpFile", operation: "upload", code: "D-1", belongsTo: "oferta", quoteCode: "OF-1" }),
  );
  assert.equal(peticiones[1].ruta, "/api/v1/adjuntos");
  assert.deepEqual(peticiones[1].cuerpo, [
    {
      codigo: "D-1",
      de: "oferta",
      oferta: "OF-1",
      nombre: "contrato.pdf",
      contenido: Buffer.from("%PDF prueba").toString("base64"),
    },
  ]);
});

test("Ticket: sends only what is filled in", async () => {
  peticiones = [];
  const n = new CrmG2k();
  await n.execute.call(
    contexto({
      resource: "ticket",
      operation: "upsert",
      ticketCode: "INC-1",
      companyId: { __rl: true, mode: "list", value: "512" },
      additionalFields: { estado: "cerrada" },
    }),
  );
  assert.equal(peticiones[0].ruta, "/api/v1/incidencias");
  assert.deepEqual(peticiones[0].cuerpo, [{ codigo: "INC-1", tercero: 512, estado: "cerrada" }]);
});

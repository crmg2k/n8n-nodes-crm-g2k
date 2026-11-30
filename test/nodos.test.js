// Los nodos de n8n, compilados, contra un CRM de pruebas (un servidor local con la forma de la API): el disparador se suscribe
// y se da de baja, lo que llega sale como el tercero, y la acción crea, busca y dice los errores de la fila.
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
      if (req.method === "GET" && req.url.startsWith("/api/v1/terceros"))
        return ok([{ id: 512, nif: "B12345674" }]);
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

test("la acción crea o actualiza, busca por NIF y dice el error de la fila", async () => {
  peticiones = [];
  const n = new CrmG2k();
  const [[creado]] = await n.execute.call(
    contexto({
      operacion: "guardar",
      id_externo: "H-1",
      nombre_r_social: "Talleres Levante",
    }),
  );
  assert.equal(creado.json.tercero, 512);
  assert.deepEqual(peticiones[0].cuerpo, [
    { id_externo: "H-1", nombre_r_social: "Talleres Levante" },
  ]);
  const [lista] = await n.execute.call(
    contexto({ operacion: "buscar", nifBuscado: "B12345674" }),
  );
  assert.equal(lista[0].json.id, 512);
  assert.match(peticiones.at(-1).ruta, /nif=B12345674/);
  await assert.rejects(
    n.execute.call(contexto({ operacion: "guardar", telefono01: "600" })),
    /Falta el NIF o el nombre/,
  );
});

test("la factura del ERP va con sus líneas y su fecha; el cobro, pagado; quitar manda solo su código", async () => {
  peticiones = [];
  const n = new CrmG2k();
  const [[f]] = await n.execute.call(
    contexto({
      operacion: "factura",
      codigoDocumento: "FV-12",
      codigoCliente: "C-7",
      fecha: "2026-11-20T00:00:00",
      numeroFactura: "FV-2026-0012",
      total: 1210,
      lineas: {
        linea: [
          { articulo: "A1", titulo: "Tornillos", unidades: 2, base: 1000 },
        ],
      },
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
        lineas: [
          { articulo: "A1", titulo: "Tornillos", unidades: 2, base: 1000 },
        ],
      },
    ],
  });
  await n.execute.call(
    contexto({
      operacion: "cobro",
      codigoDocumento: "R-1",
      numeroDeCliente: 7,
      vencimiento: "2026-12-20",
      importe: 50,
      pagado: true,
    }),
  );
  assert.deepEqual(peticiones[1].cuerpo, [
    {
      codigo: "R-1",
      cliente: 7,
      vencimiento: "2026-12-20",
      importe: 50,
      pagado: "si",
    },
  ]);
  await n.execute.call(
    contexto({ operacion: "factura", codigoDocumento: "FV-12", quitar: true }),
  );
  assert.deepEqual(peticiones[2].cuerpo, [{ codigo: "FV-12", baja: "si" }]);
});

test("el artículo del ERP va con sus agrupaciones; el cliente, también con las suyas", async () => {
  peticiones = [];
  const n = new CrmG2k();
  await n.execute.call(
    contexto({
      operacion: "articulo",
      articulo: "A1",
      tituloArticulo: "Tornillos",
      agrupaciones: "FER, TOR",
    }),
  );
  assert.deepEqual(peticiones[0].cuerpo, [
    { articulo: "A1", titulo: "Tornillos", agrupaciones: "FER, TOR" },
  ]);
  assert.equal(peticiones[0].ruta, "/api/v1/articulos");
  await n.execute.call(
    contexto({ operacion: "cliente", codigo: "C-7", agrupaciones: "VIP" }),
  );
  assert.deepEqual(peticiones[1].cuerpo, [
    { codigo: "C-7", agrupaciones: "VIP" },
  ]);
});

test("una oferta va a su ruta, con su referencia; una factura, con el albarán del que sale", async () => {
  peticiones = [];
  const n = new CrmG2k();
  await n.execute.call(
    contexto({
      operacion: "factura",
      documento: "ofertas",
      codigoDocumento: "OF-1",
      numeroDeCliente: 7,
      fecha: "2026-11-02",
      numeroFactura: "P-7",
      suReferencia: "Obra",
    }),
  );
  assert.equal(peticiones[0].ruta, "/api/v1/ofertas");
  assert.deepEqual(peticiones[0].cuerpo, [
    {
      codigo: "OF-1",
      cliente: 7,
      fecha: "2026-11-02",
      numero: "P-7",
      su_referencia: "Obra",
    },
  ]);
  await n.execute.call(
    contexto({
      operacion: "factura",
      codigoDocumento: "F-1",
      numeroDeCliente: 7,
      fecha: "2026-11-03",
      numeroFactura: "1",
      origen: "AL-1",
      origenDocumento: "albaran",
    }),
  );
  assert.equal(peticiones[1].ruta, "/api/v1/facturas");
  assert.deepEqual(peticiones[1].cuerpo[0].origenes, [
    { tipo: "albaran", codigo: "AL-1" },
  ]);
});

test("el parte va a su ruta; el archivo va en base64 con su nombre", async () => {
  peticiones = [];
  const n = new CrmG2k();
  await n.execute.call(
    contexto({
      operacion: "parte",
      codigoParte: "PT-1",
      clienteParte: "C-7",
      fechaParte: "2026-11-10T09:00:00",
      tituloParte: "Revisión",
      minutosParte: 45,
      resueltoParte: true,
    }),
  );
  assert.equal(peticiones[0].ruta, "/api/v1/partes");
  assert.deepEqual(peticiones[0].cuerpo, [
    {
      codigo: "PT-1",
      codigo_cliente: "C-7",
      titulo: "Revisión",
      fecha: "2026-11-10",
      minutos: 45,
      resuelto: "si",
    },
  ]);
  await n.execute.call(
    contexto({
      operacion: "archivo",
      codigoParte: "D-1",
      deArchivo: "oferta",
      ofertaArchivo: "OF-1",
    }),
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

test("la incidencia manda solo lo que llega", async () => {
  peticiones = [];
  const n = new CrmG2k();
  await n.execute.call(
    contexto({
      operacion: "incidencia",
      codigoIncidencia: "INC-1",
      terceroIncidencia: 512,
      estadoIncidencia: "cerrada",
    }),
  );
  assert.equal(peticiones[0].ruta, "/api/v1/incidencias");
  assert.deepEqual(peticiones[0].cuerpo, [
    { codigo: "INC-1", tercero: 512, estado: "cerrada" },
  ]);
});

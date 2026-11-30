// CRM G2K: create or update companies (they go through the CRM's flat import table, with its import rules), find them and
// get one. A company is matched by its ID in your system, its tax ID or its name. And data from your own ERP: which
// companies are customers, their sales documents with line items, receivables, products, work orders, files and tickets.
import {
	type IDataObject,
	type IExecuteFunctions,
	type INodeExecutionData,
	type INodeType,
	type INodeTypeDescription,
	NodeConnectionTypes,
	NodeOperationError,
} from 'n8n-workflow';
import { CREDENCIAL, pedir } from '../comun';

/** The company fields that can be sent, with their name in the API. */
const CAMPOS: Array<{ nombre: string; titulo: string; descripcion?: string }> = [
	{
		nombre: 'id_externo',
		titulo: 'Your System ID',
		descripcion:
			'The customer code in your ERP or app: the CRM uses it to recognise the company even if its tax ID or name change',
	},
	{ nombre: 'nombre_r_social', titulo: 'Legal Name' },
	{ nombre: 'nombre_comercial', titulo: 'Trade Name' },
	{ nombre: 'nif', titulo: 'Tax ID' },
	{ nombre: 'telefono01', titulo: 'Phone' },
	{ nombre: 'email', titulo: 'Email' },
	{ nombre: 'web', titulo: 'Website' },
	{ nombre: 'dir_nombre', titulo: 'Street' },
	{ nombre: 'dir_numero', titulo: 'Street Number' },
	{ nombre: 'codigo_postal', titulo: 'Postal Code' },
	{ nombre: 'poblacion', titulo: 'City' },
	{ nombre: 'contacto_nombre', titulo: 'Contact Name' },
	{ nombre: 'contacto_correo', titulo: 'Contact Email' },
];

interface FilaPasada {
	resultado: string;
	tercero: number | null;
	errores: string[];
}

const NO_GUARDADO = 'The CRM could not save it';

export class CrmG2k implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'CRM G2K',
		name: 'crmG2k',
		icon: 'file:crmg2k.svg',
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operacion"]}}',
		description:
			'Create, update and find companies in CRM G2K, and send data from your ERP: customers, sales documents, receivables, products, work orders, files and tickets',
		defaults: { name: 'CRM G2K' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: CREDENCIAL, required: true }],
		properties: [
			{
				displayName: 'Operation',
				name: 'operacion',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Create or Update Company',
						value: 'guardar',
						action: 'Create or update a company',
					},
					{
						name: 'Create or Update ERP Customer',
						value: 'cliente',
						action: 'Mark a company as a customer in the ERP',
					},
					{
						name: 'Create or Update ERP Product',
						value: 'articulo',
						action: 'Send a product from the ERP with its groups',
					},
					{
						name: 'Create or Update ERP Receivable',
						value: 'cobro',
						action: 'Send a receivable from the ERP',
					},
					{
						name: 'Create or Update ERP Sales Document',
						value: 'factura',
						action: 'Send an invoice delivery note sales order or quote from the ERP',
					},
					{
						name: 'Create or Update ERP Work Order',
						value: 'parte',
						action: 'Send a work order from the ERP',
					},
					{
						name: 'Create or Update Ticket',
						value: 'incidencia',
						action: 'Create or update a ticket',
					},
					{
						name: 'Find Companies',
						value: 'buscar',
						action: 'Find companies',
					},
					{
						name: 'Get Company',
						value: 'leer',
						action: 'Get a company',
					},
					{
						name: 'Upload ERP File',
						value: 'archivo',
						action: 'Upload a file from the ERP for a customer or a quote',
					},
				],
				default: 'guardar',
			},
			// ---------- Ticket ----------
			{
				displayName: 'Ticket Code in Your System',
				name: 'codigoIncidencia',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { operacion: ['incidencia'] } },
			},
			{
				displayName: 'Company ID',
				name: 'terceroIncidencia',
				type: 'number',
				default: 0,
				description: 'The company number in the CRM',
				displayOptions: { show: { operacion: ['incidencia'] } },
			},
			{
				displayName: 'Subject',
				name: 'tituloIncidencia',
				type: 'string',
				default: '',
				displayOptions: { show: { operacion: ['incidencia'] } },
			},
			{
				displayName: 'Description',
				name: 'descripcionIncidencia',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				displayOptions: { show: { operacion: ['incidencia'] } },
			},
			{
				displayName: 'Status',
				name: 'estadoIncidencia',
				type: 'options',
				options: [
					{ name: 'Closed', value: 'cerrada' },
					{ name: 'Open', value: 'abierta' },
					{ name: 'Unchanged', value: '' },
					{ name: 'Waiting for Customer', value: 'esperando' },
				],
				default: '',
				displayOptions: { show: { operacion: ['incidencia'] } },
			},
			{
				displayName: 'Resolution',
				name: 'solucionIncidencia',
				type: 'string',
				default: '',
				displayOptions: { show: { operacion: ['incidencia'] } },
			},
			// ---------- ERP work order and file ----------
			{
				displayName: 'Code in Your ERP',
				name: 'codigoParte',
				type: 'string',
				default: '',
				required: true,
				displayOptions: { show: { operacion: ['parte', 'archivo'] } },
			},
			{
				displayName: 'Customer Code in Your ERP',
				name: 'clienteParte',
				type: 'string',
				default: '',
				description: 'The one you sent with "Create or Update ERP Customer"',
				displayOptions: { show: { operacion: ['parte', 'archivo'] } },
			},
			{
				displayName: 'Date',
				name: 'fechaParte',
				type: 'dateTime',
				default: '',
				displayOptions: { show: { operacion: ['parte'] } },
			},
			{
				displayName: 'Title',
				name: 'tituloParte',
				type: 'string',
				default: '',
				displayOptions: { show: { operacion: ['parte', 'archivo'] } },
			},
			{
				displayName: 'Description',
				name: 'descripcionParte',
				type: 'string',
				typeOptions: { rows: 4 },
				default: '',
				displayOptions: { show: { operacion: ['parte'] } },
			},
			{
				displayName: 'Minutes',
				name: 'minutosParte',
				type: 'number',
				default: 0,
				displayOptions: { show: { operacion: ['parte'] } },
			},
			{
				displayName: 'Resolved',
				name: 'resueltoParte',
				type: 'boolean',
				default: false,
				description: 'Whether the work order is resolved',
				displayOptions: { show: { operacion: ['parte'] } },
			},
			{
				displayName: 'Belongs To',
				name: 'deArchivo',
				type: 'options',
				options: [
					{ name: 'Customer', value: 'cliente' },
					{ name: 'Quote', value: 'oferta' },
				],
				default: 'cliente',
				displayOptions: { show: { operacion: ['archivo'] } },
			},
			{
				displayName: 'Quote Code',
				name: 'ofertaArchivo',
				type: 'string',
				default: '',
				displayOptions: {
					show: { operacion: ['archivo'], deArchivo: ['oferta'] },
				},
			},
			{
				displayName: 'Input Binary Field',
				name: 'propiedadBinaria',
				type: 'string',
				default: 'data',
				hint: 'The name of the input binary field containing the file to upload',
				displayOptions: { show: { operacion: ['archivo'] } },
			},
			// ---------- ERP product: used by the automatic classifications ----------
			{
				displayName: 'Product Code',
				name: 'articulo',
				type: 'string',
				default: '',
				required: true,
				description: 'Up to 15 characters, as in the line items of your invoices',
				displayOptions: { show: { operacion: ['articulo'] } },
			},
			{
				displayName: 'Description',
				name: 'tituloArticulo',
				type: 'string',
				default: '',
				displayOptions: { show: { operacion: ['articulo'] } },
			},
			{
				displayName: 'Groups',
				name: 'agrupaciones',
				type: 'string',
				default: '',
				description:
					'The codes of its groups in your ERP, separated by commas (up to 3 characters each). Empty: left as they are.',
				displayOptions: { show: { operacion: ['articulo', 'cliente'] } },
			},
			{
				displayName: 'Payment Method Code',
				name: 'formaPagoCliente',
				type: 'string',
				default: '',
				description: 'Its code in your ERP (up to 3 characters). Empty: left as it is.',
				displayOptions: { show: { operacion: ['cliente'] } },
			},
			{
				displayName: 'Price List Code',
				name: 'tarifaCliente',
				type: 'string',
				default: '',
				description: 'Its code (up to 3 characters). Empty: left as it is.',
				displayOptions: { show: { operacion: ['cliente'] } },
			},
			{
				displayName: 'Credit Limit',
				name: 'riesgoAutorizado',
				type: 'string',
				default: '',
				description: 'Empty: left as it is',
				displayOptions: { show: { operacion: ['cliente'] } },
			},
			{
				displayName: 'Current Credit Used',
				name: 'riesgoActual',
				type: 'string',
				default: '',
				description: 'Empty: left as it is',
				displayOptions: { show: { operacion: ['cliente'] } },
			},
			// ---------- ERP sales document and receivable: type, key and customer ----------
			{
				displayName: 'Document Type',
				name: 'documento',
				type: 'options',
				options: [
					{ name: 'Delivery Note', value: 'albaranes' },
					{ name: 'Invoice', value: 'facturas' },
					{ name: 'Quote', value: 'ofertas' },
					{ name: 'Sales Order', value: 'pedidos' },
				],
				default: 'facturas',
				displayOptions: { show: { operacion: ['factura'] } },
			},
			{
				displayName: 'Code in Your ERP',
				name: 'codigoDocumento',
				type: 'string',
				default: '',
				required: true,
				description: 'Its key: it is used to update or remove it',
				displayOptions: { show: { operacion: ['factura', 'cobro'] } },
			},
			{
				displayName: 'Remove From CRM',
				name: 'quitar',
				type: 'boolean',
				default: false,
				description: 'Whether to remove it from the CRM instead of creating or updating it',
				displayOptions: {
					show: { operacion: ['factura', 'cobro', 'articulo'] },
				},
			},
			{
				displayName: 'Customer Code in Your ERP',
				name: 'codigoCliente',
				type: 'string',
				default: '',
				description: 'The one you sent with "Create or Update ERP Customer"',
				displayOptions: {
					show: { operacion: ['factura', 'cobro'], quitar: [false] },
				},
			},
			{
				displayName: 'Or Customer Number',
				name: 'numeroDeCliente',
				type: 'number',
				default: 0,
				displayOptions: {
					show: { operacion: ['factura', 'cobro'], quitar: [false] },
				},
			},
			{
				displayName: 'Date',
				name: 'fecha',
				type: 'dateTime',
				default: '',
				displayOptions: { show: { operacion: ['factura'], quitar: [false] } },
			},
			{
				displayName: 'Number',
				name: 'numeroFactura',
				type: 'string',
				default: '',
				description: 'With its series in front, if it has one (FV-2026-0012)',
				displayOptions: { show: { operacion: ['factura'], quitar: [false] } },
			},
			{
				displayName: 'Net Amount',
				name: 'bases',
				type: 'number',
				default: 0,
				description: 'With 0, the sum of the line items',
				displayOptions: { show: { operacion: ['factura'], quitar: [false] } },
			},
			{
				displayName: 'Total',
				name: 'total',
				type: 'number',
				default: 0,
				displayOptions: { show: { operacion: ['factura'], quitar: [false] } },
			},
			{
				displayName: 'Voided',
				name: 'anulada',
				type: 'boolean',
				default: false,
				description: 'Whether the document is voided',
				displayOptions: { show: { operacion: ['factura'], quitar: [false] } },
			},
			{
				displayName: 'Customer Reference',
				name: 'suReferencia',
				type: 'string',
				default: '',
				displayOptions: { show: { operacion: ['factura'], quitar: [false] } },
			},
			{
				displayName: 'Source Document Code',
				name: 'origen',
				type: 'string',
				default: '',
				description:
					'The code of the document it comes from, if any (the quote of a sales order, the delivery note of an invoice…)',
				displayOptions: { show: { operacion: ['factura'], quitar: [false] } },
			},
			{
				displayName: 'Source Document Type',
				name: 'origenDocumento',
				type: 'options',
				options: [
					{ name: 'Delivery Note', value: 'albaran' },
					{ name: 'Invoice', value: 'factura' },
					{ name: 'Quote', value: 'oferta' },
					{ name: 'Sales Order', value: 'pedido' },
				],
				default: 'oferta',
				displayOptions: { show: { operacion: ['factura'], quitar: [false] } },
			},
			{
				displayName: 'Line Items',
				name: 'lineas',
				type: 'fixedCollection',
				typeOptions: { multipleValues: true },
				default: {},
				placeholder: 'Add Line Item',
				displayOptions: { show: { operacion: ['factura'], quitar: [false] } },
				options: [
					{
						displayName: 'Line Item',
						name: 'linea',
						values: [
							{
								displayName: 'Product Code',
								name: 'articulo',
								type: 'string',
								default: '',
							},
							{
								displayName: 'Description',
								name: 'titulo',
								type: 'string',
								default: '',
							},
							{
								displayName: 'Quantity',
								name: 'unidades',
								type: 'number',
								default: 0,
							},
							{
								displayName: 'Net Amount',
								name: 'base',
								type: 'number',
								default: 0,
							},
						],
					},
				],
			},
			{
				displayName: 'Due Date',
				name: 'vencimiento',
				type: 'dateTime',
				default: '',
				displayOptions: { show: { operacion: ['cobro'], quitar: [false] } },
			},
			{
				displayName: 'Amount',
				name: 'importe',
				type: 'number',
				default: 0,
				displayOptions: { show: { operacion: ['cobro'], quitar: [false] } },
			},
			{
				displayName: 'Paid',
				name: 'pagado',
				type: 'boolean',
				default: false,
				description: 'Whether the receivable is paid',
				displayOptions: { show: { operacion: ['cobro'], quitar: [false] } },
			},
			{
				displayName: 'Returned',
				name: 'devuelto',
				type: 'boolean',
				default: false,
				description: 'Whether the payment was returned',
				displayOptions: { show: { operacion: ['cobro'], quitar: [false] } },
			},
			{
				displayName: 'Invoice Number',
				name: 'facturaNumero',
				type: 'string',
				default: '',
				displayOptions: { show: { operacion: ['cobro'], quitar: [false] } },
			},
			...CAMPOS.map((c) => ({
				displayName: c.titulo,
				name: c.nombre,
				type: 'string' as const,
				default: '',
				description: c.descripcion,
				displayOptions: { show: { operacion: ['guardar'] } },
			})),
			{
				displayName: 'Tax ID',
				name: 'nifBuscado',
				type: 'string',
				default: '',
				displayOptions: { show: { operacion: ['buscar'] } },
			},
			{
				displayName: 'Name (or Part of It)',
				name: 'q',
				type: 'string',
				default: '',
				displayOptions: { show: { operacion: ['buscar'] } },
			},
			{
				displayName: 'Company ID',
				name: 'terceroCliente',
				type: 'number',
				default: 0,
				description: 'The company number in the CRM (the one of the won deal); or leave 0 and fill in Your System ID',
				displayOptions: { show: { operacion: ['cliente'] } },
			},
			{
				displayName: 'Your System ID',
				name: 'idExternoCliente',
				type: 'string',
				default: '',
				displayOptions: { show: { operacion: ['cliente'] } },
			},
			{
				displayName: 'Customer Code in Your ERP',
				name: 'codigo',
				type: 'string',
				default: '',
				displayOptions: { show: { operacion: ['cliente'] } },
			},
			{
				displayName: 'Customer Number',
				name: 'numeroCliente',
				type: 'number',
				default: 0,
				description: 'If your ERP numbers its customers; with 0 the CRM sets it',
				displayOptions: { show: { operacion: ['cliente'] } },
			},
			{
				displayName: 'Company ID',
				name: 'tercero',
				type: 'number',
				default: 0,
				required: true,
				description: 'The company number in the CRM',
				displayOptions: { show: { operacion: ['leer'] } },
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const elementos = this.getInputData();
		const salida: INodeExecutionData[] = [];
		for (let i = 0; i < elementos.length; i++) {
			try {
				const operacion = this.getNodeParameter('operacion', i) as string;
				const texto = (nombre: string) => String(this.getNodeParameter(nombre, i, '') ?? '').trim();
				const numero = (nombre: string) => Number(this.getNodeParameter(nombre, i, 0)) || 0;
				// One row to the CRM; what could not be saved stays in the CRM with its reason, and is reported here
				const pasar = async (ruta: string, fila: IDataObject) => {
					const r = await pedir<{ filas: FilaPasada[] }>(this, 'POST', ruta, [fila]);
					const f = r.filas[0];
					if (!f || f.resultado === 'error')
						throw new NodeOperationError(this.getNode(), f?.errores.join('. ') || NO_GUARDADO, {
							itemIndex: i,
						});
					salida.push({ json: { ...f }, pairedItem: { item: i } });
				};

				if (operacion === 'guardar') {
					const fila: IDataObject = {};
					for (const c of CAMPOS) if (texto(c.nombre)) fila[c.nombre] = texto(c.nombre);
					await pasar('/terceros', fila);
				} else if (operacion === 'buscar') {
					const qs: IDataObject = { por_pagina: 25 };
					if (texto('nifBuscado')) qs.nif = texto('nifBuscado');
					if (texto('q')) qs.q = texto('q');
					const lista = await pedir<IDataObject[]>(this, 'GET', '/terceros', undefined, qs);
					for (const t of lista) salida.push({ json: t, pairedItem: { item: i } });
				} else if (operacion === 'cliente') {
					const fila: IDataObject = {};
					if (numero('terceroCliente')) fila.tercero = numero('terceroCliente');
					if (texto('idExternoCliente')) fila.id_externo = texto('idExternoCliente');
					if (texto('codigo')) fila.codigo = texto('codigo');
					if (numero('numeroCliente')) fila.cliente = numero('numeroCliente');
					if (texto('agrupaciones')) fila.agrupaciones = texto('agrupaciones');
					// The commercial terms, only when filled in (empty: left as they are)
					for (const [parametro, campo] of [
						['formaPagoCliente', 'forma_pago'],
						['tarifaCliente', 'tarifa'],
						['riesgoAutorizado', 'riesgo_autorizado'],
						['riesgoActual', 'riesgo_actual'],
					] as const) {
						if (texto(parametro)) fila[campo] = texto(parametro);
					}
					await pasar('/clientes', fila);
				} else if (operacion === 'incidencia') {
					const fila: IDataObject = { codigo: texto('codigoIncidencia') };
					if (numero('terceroIncidencia')) fila.tercero = numero('terceroIncidencia');
					if (texto('tituloIncidencia')) fila.titulo = texto('tituloIncidencia');
					if (texto('descripcionIncidencia')) fila.descripcion = texto('descripcionIncidencia');
					if (texto('estadoIncidencia')) fila.estado = texto('estadoIncidencia');
					if (texto('solucionIncidencia')) fila.solucion = texto('solucionIncidencia');
					await pasar('/incidencias', fila);
				} else if (operacion === 'parte' || operacion === 'archivo') {
					const fila: IDataObject = { codigo: texto('codigoParte') };
					if (texto('clienteParte')) fila.codigo_cliente = texto('clienteParte');
					if (texto('tituloParte')) fila.titulo = texto('tituloParte');
					let ruta = '/partes';
					if (operacion === 'parte') {
						fila.fecha = texto('fechaParte').slice(0, 10);
						if (texto('descripcionParte')) fila.descripcion = texto('descripcionParte');
						if (numero('minutosParte')) fila.minutos = numero('minutosParte');
						if (this.getNodeParameter('resueltoParte', i, false)) fila.resuelto = 'si';
					} else {
						// The file, from the item's binary field: base64 (up to 20 MB)
						ruta = '/adjuntos';
						const propiedad = texto('propiedadBinaria') || 'data';
						const binario = this.helpers.assertBinaryData(i, propiedad);
						const contenido = await this.helpers.getBinaryDataBuffer(i, propiedad);
						fila.de = texto('deArchivo') || 'cliente';
						if (fila.de === 'oferta') {
							fila.oferta = texto('ofertaArchivo');
							delete fila.codigo_cliente;
						}
						if (binario.fileName) fila.nombre = binario.fileName;
						fila.contenido = contenido.toString('base64');
					}
					await pasar(ruta, fila);
				} else if (operacion === 'articulo') {
					const articulo = texto('articulo');
					let fila: IDataObject = { articulo, baja: 'si' };
					if (!this.getNodeParameter('quitar', i, false)) {
						fila = { articulo };
						if (texto('tituloArticulo')) fila.titulo = texto('tituloArticulo');
						if (texto('agrupaciones')) fila.agrupaciones = texto('agrupaciones');
					}
					await pasar('/articulos', fila);
				} else if (operacion === 'factura' || operacion === 'cobro') {
					const dia = (nombre: string) => texto(nombre).slice(0, 10);
					const codigo = texto('codigoDocumento');
					let fila: IDataObject = { codigo, baja: 'si' };
					if (!this.getNodeParameter('quitar', i, false)) {
						fila = { codigo };
						if (texto('codigoCliente')) fila.codigo_cliente = texto('codigoCliente');
						if (numero('numeroDeCliente')) fila.cliente = numero('numeroDeCliente');
						if (operacion === 'factura') {
							fila.fecha = dia('fecha');
							fila.numero = texto('numeroFactura');
							if (numero('bases')) fila.bases = numero('bases');
							if (numero('total')) fila.total = numero('total');
							if (this.getNodeParameter('anulada', i, false)) fila.anulada = 'si';
							if (texto('suReferencia')) fila.su_referencia = texto('suReferencia');
							if (texto('origen'))
								fila.origenes = [{ tipo: texto('origenDocumento') || 'oferta', codigo: texto('origen') }];
							const lineas = (this.getNodeParameter('lineas', i, {}) as { linea?: IDataObject[] }).linea;
							if (lineas?.length) fila.lineas = lineas;
						} else {
							fila.vencimiento = dia('vencimiento');
							fila.importe = numero('importe');
							fila.pagado = this.getNodeParameter('pagado', i, false) ? 'si' : 'no';
							if (this.getNodeParameter('devuelto', i, false)) fila.devuelto = 'si';
							if (texto('facturaNumero')) fila.factura_numero = texto('facturaNumero');
						}
					}
					const documento = ['facturas', 'albaranes', 'pedidos', 'ofertas'].includes(texto('documento'))
						? texto('documento')
						: 'facturas';
					await pasar(operacion === 'factura' ? `/${documento}` : '/cobros', fila);
				} else {
					const tercero = this.getNodeParameter('tercero', i) as number;
					salida.push({
						json: await pedir<IDataObject>(this, 'GET', `/terceros/${tercero}`),
						pairedItem: { item: i },
					});
				}
			} catch (err) {
				if (this.continueOnFail()) {
					salida.push({ json: { error: (err as Error).message }, pairedItem: { item: i } });
					continue;
				}
				throw err instanceof NodeOperationError
					? err
					: new NodeOperationError(this.getNode(), err as Error, { itemIndex: i });
			}
		}
		return [salida];
	}
}

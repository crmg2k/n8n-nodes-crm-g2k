// CRM G2K: companies (create or update, get, get many) and tickets in the CRM, and data from your own ERP: customers, sales
// documents with line items, receivables, products, work orders and files. Rows go through the CRM's import rules: a company is
// matched by its ID in your system, its tax ID or its name.
import {
	type IDataObject,
	type IExecuteFunctions,
	type ILoadOptionsFunctions,
	type INodeExecutionData,
	type INodeListSearchResult,
	type INodeProperties,
	type INodeType,
	type INodeTypeDescription,
	NodeConnectionTypes,
	NodeOperationError,
} from 'n8n-workflow';
import { CREDENCIAL, pedir } from '../comun';

interface FilaPasada {
	resultado: string;
	tercero: number | null;
	errores: string[];
}

const NO_GUARDADO = 'The CRM could not save it';

/** The fields of a company kept by Simplify. */
const CAMPOS_SENCILLOS = [
	'id',
	'nombre_r_social',
	'nombre_comercial',
	'nif',
	'email',
	'telefono01',
	'telefono02',
	'web',
	'notas',
];

/** Shows a parameter only for these resource and operations. */
const en = (resource: string, operation: string[]) => ({
	show: { resource: [resource], operation },
});

/** The company, chosen from the list or by its ID in the CRM. */
const empresa = (
	resource: string,
	operation: string[],
	required: boolean,
	description: string,
): INodeProperties => ({
	displayName: 'Company',
	name: 'companyId',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required,
	description,
	displayOptions: en(resource, operation),
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			typeOptions: { searchListMethod: 'buscarEmpresas', searchable: true },
		},
		{
			displayName: 'By ID',
			name: 'id',
			type: 'string',
			placeholder: 'e.g. 512',
			validation: [
				{
					type: 'regex',
					properties: { regex: '^[0-9]+$', errorMessage: 'The company ID is a number' },
				},
			],
		},
	],
});

/** The customer code in your ERP, as sent with "ERP Customer: Create or Update". */
const codigoCliente = (resource: string, operation: string[]): INodeProperties => ({
	displayName: 'Customer Code in Your ERP',
	name: 'customerCode',
	type: 'string',
	default: '',
	description: 'The code you sent with ERP Customer: Create or Update',
	displayOptions: en(resource, operation),
});

const operaciones: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['company'] } },
		options: [
			{
				name: 'Create or Update',
				value: 'upsert',
				description: 'Create a new record, or update the current one if it already exists (upsert)',
				action: 'Create or update company',
			},
			{
				name: 'Get',
				value: 'get',
				description: 'Retrieve a company with its addresses and contacts',
				action: 'Get company',
			},
			{
				name: 'Get Many',
				value: 'getAll',
				description: 'Retrieve a list of companies, by name, tax ID or changes',
				action: 'Get many companies',
			},
		],
		default: 'upsert',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['ticket', 'erpCustomer', 'erpWorkOrder'] } },
		options: [
			{
				name: 'Create or Update',
				value: 'upsert',
				description: 'Create a new record, or update the current one if it already exists (upsert)',
				action: 'Create or update record',
			},
		],
		default: 'upsert',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['erpSalesDocument', 'erpReceivable', 'erpProduct'] } },
		options: [
			{
				name: 'Create or Update',
				value: 'upsert',
				description: 'Create a new record, or update the current one if it already exists (upsert)',
				action: 'Create or update record',
			},
			{
				name: 'Delete',
				value: 'delete',
				description: 'Remove the record from the CRM',
				action: 'Delete record',
			},
		],
		default: 'upsert',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['erpFile'] } },
		options: [
			{
				name: 'Upload',
				value: 'upload',
				description: 'Upload a file for a customer or a quote',
				action: 'Upload file',
			},
		],
		default: 'upload',
	},
];

const camposEmpresa: INodeProperties[] = [
	// ---------- Company: Create or Update ----------
	{
		displayName: 'Your System ID',
		name: 'yourSystemId',
		type: 'string',
		default: '',
		description:
			'The customer code in your ERP or app: the CRM uses it to recognise the company even if its tax ID or name change',
		displayOptions: en('company', ['upsert']),
	},
	{
		displayName: 'Legal Name',
		name: 'legalName',
		type: 'string',
		default: '',
		displayOptions: en('company', ['upsert']),
	},
	{
		displayName: 'Tax ID',
		name: 'taxId',
		type: 'string',
		default: '',
		displayOptions: en('company', ['upsert']),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: en('company', ['upsert']),
		options: [
			{ displayName: 'City', name: 'poblacion', type: 'string', default: '' },
			{ displayName: 'Contact Email', name: 'contacto_correo', type: 'string', placeholder: 'e.g. nathan@example.com', default: '' },
			{ displayName: 'Contact Name', name: 'contacto_nombre', type: 'string', placeholder: 'e.g. Nathan Smith', default: '' },
			{ displayName: 'Email', name: 'email', type: 'string', placeholder: 'e.g. nathan@example.com', default: '' },
			{ displayName: 'Phone', name: 'telefono01', type: 'string', default: '' },
			{ displayName: 'Postal Code', name: 'codigo_postal', type: 'string', default: '' },
			{ displayName: 'Street', name: 'dir_nombre', type: 'string', default: '' },
			{ displayName: 'Street Number', name: 'dir_numero', type: 'string', default: '' },
			{ displayName: 'Trade Name', name: 'nombre_comercial', type: 'string', default: '' },
			{ displayName: 'Website', name: 'web', type: 'string', placeholder: 'e.g. https://example.com', default: '' },
		],
	},
	// ---------- Company: Get ----------
	empresa('company', ['get'], true, 'The company to retrieve'),
	// ---------- Company: Get Many ----------
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		description: 'Whether to return all results or only up to a given limit',
		displayOptions: en('company', ['getAll']),
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		typeOptions: { minValue: 1 },
		default: 50,
		description: 'Max number of results to return',
		displayOptions: { show: { resource: ['company'], operation: ['getAll'], returnAll: [false] } },
	},
	{
		displayName: 'Filters',
		name: 'filters',
		type: 'collection',
		placeholder: 'Add Filter',
		default: {},
		displayOptions: en('company', ['getAll']),
		options: [
			{
				displayName: 'Changed Since',
				name: 'desde',
				type: 'dateTime',
				default: '',
				description: 'Only companies created or changed since this date',
			},
			{
				displayName: 'Name (or Part of It)',
				name: 'q',
				type: 'string',
				default: '',
				description: 'Searches the legal name and the trade name',
			},
			{ displayName: 'Tax ID', name: 'nif', type: 'string', default: '' },
		],
	},
	{
		displayName: 'Simplify',
		name: 'simplify',
		type: 'boolean',
		default: true,
		description: 'Whether to return a simplified version of the response instead of the raw data',
		displayOptions: en('company', ['get', 'getAll']),
	},
];

const camposIncidencia: INodeProperties[] = [
	{
		displayName: 'Ticket Code in Your System',
		name: 'ticketCode',
		type: 'string',
		default: '',
		required: true,
		description: 'The ticket key in your system: it is used to update it later',
		displayOptions: en('ticket', ['upsert']),
	},
	empresa('ticket', ['upsert'], false, 'The company the ticket belongs to'),
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: en('ticket', ['upsert']),
		options: [
			{ displayName: 'Description', name: 'descripcion', type: 'string', typeOptions: { rows: 4 }, default: '' },
			{ displayName: 'Resolution', name: 'solucion', type: 'string', default: '' },
			{
				displayName: 'Status',
				name: 'estado',
				type: 'options',
				options: [
					{ name: 'Closed', value: 'cerrada' },
					{ name: 'Open', value: 'abierta' },
					{ name: 'Waiting for Customer', value: 'esperando' },
				],
				default: 'abierta',
			},
			{ displayName: 'Subject', name: 'titulo', type: 'string', default: '' },
		],
	},
];

const camposCliente: INodeProperties[] = [
	empresa('erpCustomer', ['upsert'], false, 'The company in the CRM (for example, the one of the won deal). Or leave it empty and fill in Your System ID.'),
	{
		displayName: 'Your System ID',
		name: 'yourSystemId',
		type: 'string',
		default: '',
		description: 'The company ID in your system, if you sent it with Company: Create or Update',
		displayOptions: en('erpCustomer', ['upsert']),
	},
	{
		displayName: 'Customer Code in Your ERP',
		name: 'customerCode',
		type: 'string',
		default: '',
		displayOptions: en('erpCustomer', ['upsert']),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: en('erpCustomer', ['upsert']),
		options: [
			{ displayName: 'Credit Limit', name: 'riesgo_autorizado', type: 'string', default: '' },
			{ displayName: 'Current Credit Used', name: 'riesgo_actual', type: 'string', default: '' },
			{
				displayName: 'Customer Number',
				name: 'cliente',
				type: 'number',
				default: 0,
				description: 'If your ERP numbers its customers; if not, the CRM sets it',
			},
			{
				displayName: 'Groups',
				name: 'agrupaciones',
				type: 'string',
				default: '',
				description: 'The codes of its groups in your ERP, separated by commas (up to 3 characters each)',
			},
			{
				displayName: 'Payment Method Code',
				name: 'forma_pago',
				type: 'string',
				default: '',
				description: 'Its code in your ERP (up to 3 characters)',
			},
			{
				displayName: 'Price List Code',
				name: 'tarifa',
				type: 'string',
				default: '',
				description: 'Its code in your ERP (up to 3 characters)',
			},
		],
	},
];

const tiposDocumento = [
	{ name: 'Delivery Note', value: 'albaranes' },
	{ name: 'Invoice', value: 'facturas' },
	{ name: 'Quote', value: 'ofertas' },
	{ name: 'Sales Order', value: 'pedidos' },
];

const camposDocumento: INodeProperties[] = [
	{
		displayName: 'Document Type',
		name: 'documentType',
		type: 'options',
		options: tiposDocumento,
		default: 'facturas',
		displayOptions: en('erpSalesDocument', ['upsert', 'delete']),
	},
	{
		displayName: 'Code in Your ERP',
		name: 'code',
		type: 'string',
		default: '',
		required: true,
		description: 'The document key in your ERP: it is used to update or delete it',
		displayOptions: en('erpSalesDocument', ['upsert', 'delete']),
	},
	codigoCliente('erpSalesDocument', ['upsert']),
	{
		displayName: 'Date',
		name: 'date',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: en('erpSalesDocument', ['upsert']),
	},
	{
		displayName: 'Number',
		name: 'number',
		type: 'string',
		default: '',
		placeholder: 'e.g. FV-2026-0012',
		description: 'With its series in front, if it has one',
		displayOptions: en('erpSalesDocument', ['upsert']),
	},
	{
		displayName: 'Line Items',
		name: 'lineItems',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		default: {},
		placeholder: 'Add Line Item',
		displayOptions: en('erpSalesDocument', ['upsert']),
		options: [
			{
				displayName: 'Line Item',
				name: 'lineItem',
				values: [
					{ displayName: 'Description', name: 'titulo', type: 'string', default: '' },
					{ displayName: 'Net Amount', name: 'base', type: 'number', default: 0 },
					{ displayName: 'Product Code', name: 'articulo', type: 'string', default: '' },
					{ displayName: 'Quantity', name: 'unidades', type: 'number', default: 0 },
				],
			},
		],
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: en('erpSalesDocument', ['upsert']),
		options: [
			{ displayName: 'Customer Number', name: 'cliente', type: 'number', default: 0, description: 'Instead of the customer code' },
			{ displayName: 'Customer Reference', name: 'su_referencia', type: 'string', default: '' },
			{ displayName: 'Net Amount', name: 'bases', type: 'number', default: 0, description: 'If not set, the sum of the line items' },
			{
				displayName: 'Source Document Code',
				name: 'origen',
				type: 'string',
				default: '',
				description: 'The code of the document it comes from (the quote of a sales order, the delivery note of an invoice…)',
			},
			{
				displayName: 'Source Document Type',
				name: 'origenTipo',
				type: 'options',
				options: [
					{ name: 'Delivery Note', value: 'albaran' },
					{ name: 'Invoice', value: 'factura' },
					{ name: 'Quote', value: 'oferta' },
					{ name: 'Sales Order', value: 'pedido' },
				],
				default: 'oferta',
			},
			{ displayName: 'Total', name: 'total', type: 'number', default: 0 },
			{ displayName: 'Voided', name: 'anulada', type: 'boolean', default: false, description: 'Whether the document is voided' },
		],
	},
];

const camposCobro: INodeProperties[] = [
	{
		displayName: 'Code in Your ERP',
		name: 'code',
		type: 'string',
		default: '',
		required: true,
		description: 'The receivable key in your ERP: it is used to update or delete it',
		displayOptions: en('erpReceivable', ['upsert', 'delete']),
	},
	codigoCliente('erpReceivable', ['upsert']),
	{
		displayName: 'Due Date',
		name: 'dueDate',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: en('erpReceivable', ['upsert']),
	},
	{
		displayName: 'Amount',
		name: 'amount',
		type: 'number',
		default: 0,
		required: true,
		displayOptions: en('erpReceivable', ['upsert']),
	},
	{
		displayName: 'Paid',
		name: 'paid',
		type: 'boolean',
		default: false,
		description: 'Whether the receivable is paid',
		displayOptions: en('erpReceivable', ['upsert']),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: en('erpReceivable', ['upsert']),
		options: [
			{ displayName: 'Customer Number', name: 'cliente', type: 'number', default: 0, description: 'Instead of the customer code' },
			{ displayName: 'Invoice Number', name: 'factura_numero', type: 'string', default: '' },
			{ displayName: 'Returned', name: 'devuelto', type: 'boolean', default: false, description: 'Whether the payment was returned' },
		],
	},
];

const camposArticulo: INodeProperties[] = [
	{
		displayName: 'Product Code',
		name: 'productCode',
		type: 'string',
		default: '',
		required: true,
		description: 'Up to 15 characters, as in the line items of your invoices',
		displayOptions: en('erpProduct', ['upsert', 'delete']),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: en('erpProduct', ['upsert']),
		options: [
			{ displayName: 'Description', name: 'titulo', type: 'string', default: '' },
			{
				displayName: 'Groups',
				name: 'agrupaciones',
				type: 'string',
				default: '',
				description: 'The codes of its groups in your ERP, separated by commas (up to 3 characters each)',
			},
		],
	},
];

const camposParte: INodeProperties[] = [
	{
		displayName: 'Code in Your ERP',
		name: 'code',
		type: 'string',
		default: '',
		required: true,
		description: 'The work order key in your ERP: it is used to update it',
		displayOptions: en('erpWorkOrder', ['upsert']),
	},
	codigoCliente('erpWorkOrder', ['upsert']),
	{
		displayName: 'Date',
		name: 'date',
		type: 'dateTime',
		default: '',
		required: true,
		displayOptions: en('erpWorkOrder', ['upsert']),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: en('erpWorkOrder', ['upsert']),
		options: [
			{ displayName: 'Description', name: 'descripcion', type: 'string', typeOptions: { rows: 4 }, default: '' },
			{ displayName: 'Minutes', name: 'minutos', type: 'number', default: 0 },
			{ displayName: 'Resolved', name: 'resuelto', type: 'boolean', default: false, description: 'Whether the work order is resolved' },
			{ displayName: 'Title', name: 'titulo', type: 'string', default: '' },
		],
	},
];

const camposArchivo: INodeProperties[] = [
	{
		displayName: 'Code in Your ERP',
		name: 'code',
		type: 'string',
		default: '',
		required: true,
		description: 'The file key in your ERP: it is used to update it',
		displayOptions: en('erpFile', ['upload']),
	},
	{
		displayName: 'Belongs To',
		name: 'belongsTo',
		type: 'options',
		options: [
			{ name: 'Customer', value: 'cliente' },
			{ name: 'Quote', value: 'oferta' },
		],
		default: 'cliente',
		displayOptions: en('erpFile', ['upload']),
	},
	{
		displayName: 'Customer Code in Your ERP',
		name: 'customerCode',
		type: 'string',
		default: '',
		description: 'The code you sent with ERP Customer: Create or Update',
		displayOptions: { show: { resource: ['erpFile'], operation: ['upload'], belongsTo: ['cliente'] } },
	},
	{
		displayName: 'Quote Code',
		name: 'quoteCode',
		type: 'string',
		default: '',
		description: 'The code of the quote in your ERP',
		displayOptions: { show: { resource: ['erpFile'], operation: ['upload'], belongsTo: ['oferta'] } },
	},
	{
		displayName: 'Input Binary Field',
		name: 'binaryPropertyName',
		type: 'string',
		default: 'data',
		required: true,
		hint: 'The name of the input binary field containing the file to upload (up to 20 MB)',
		displayOptions: en('erpFile', ['upload']),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: en('erpFile', ['upload']),
		options: [{ displayName: 'Title', name: 'titulo', type: 'string', default: '' }],
	},
];

/** The API route of each resource that sends rows. */
const RUTAS: Record<string, string> = {
	company: '/terceros',
	ticket: '/incidencias',
	erpCustomer: '/clientes',
	erpReceivable: '/cobros',
	erpProduct: '/articulos',
	erpWorkOrder: '/partes',
	erpFile: '/adjuntos',
};

/** Only what has a value. */
function conValor(o: IDataObject): IDataObject {
	return Object.fromEntries(
		Object.entries(o).filter(([, v]) => v !== '' && v !== null && v !== undefined && v !== 0 && v !== false),
	);
}

const dia = (v: unknown) => String(v ?? '').slice(0, 10);

const sencillo = (t: IDataObject) =>
	Object.fromEntries(CAMPOS_SENCILLOS.filter((c) => t[c] !== undefined).map((c) => [c, t[c]]));

export class CrmG2k implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'CRM G2K',
		name: 'crmG2k',
		icon: { light: 'file:crmg2k.svg', dark: 'file:crmg2k.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Create, update and find companies and tickets in CRM G2K, and send data from your ERP: customers, sales documents, receivables, products, work orders and files',
		defaults: { name: 'CRM G2K' },
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [{ name: CREDENCIAL, required: true }],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Company', value: 'company' },
					{ name: 'ERP Customer', value: 'erpCustomer' },
					{ name: 'ERP File', value: 'erpFile' },
					{ name: 'ERP Product', value: 'erpProduct' },
					{ name: 'ERP Receivable', value: 'erpReceivable' },
					{ name: 'ERP Sales Document', value: 'erpSalesDocument' },
					{ name: 'ERP Work Order', value: 'erpWorkOrder' },
					{ name: 'Ticket', value: 'ticket' },
				],
				default: 'company',
			},
			...operaciones,
			...camposEmpresa,
			...camposIncidencia,
			...camposCliente,
			...camposDocumento,
			...camposCobro,
			...camposArticulo,
			...camposParte,
			...camposArchivo,
		],
	};

	methods = {
		listSearch: {
			async buscarEmpresas(this: ILoadOptionsFunctions, filter?: string): Promise<INodeListSearchResult> {
				const lista = await pedir<IDataObject[]>(this, 'GET', '/terceros', undefined, {
					por_pagina: 50,
					...(filter ? { q: filter } : {}),
				});
				return {
					results: lista.map((t) => ({
						name: `${String(t.nombre_r_social ?? t.nombre_comercial ?? t.id)}${t.nif ? ` (${String(t.nif)})` : ''}`,
						value: String(t.id),
					})),
				};
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const elementos = this.getInputData();
		const salida: INodeExecutionData[] = [];
		for (let i = 0; i < elementos.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const texto = (nombre: string) => String(this.getNodeParameter(nombre, i, '') ?? '').trim();
				const numero = (nombre: string) => Number(this.getNodeParameter(nombre, i, 0)) || 0;
				const extra = () => this.getNodeParameter('additionalFields', i, {}) as IDataObject;
				// The company of a resource locator (from the list or by ID); 0 if empty
				const empresaElegida = () => {
					const v = this.getNodeParameter('companyId', i, '', { extractValue: true }) as unknown;
					return Number(typeof v === 'object' && v !== null ? (v as IDataObject).value : v) || 0;
				};
				// One row to the CRM; what could not be saved stays in the CRM with its reason, and is reported here
				const pasar = async (ruta: string, fila: IDataObject): Promise<IDataObject> => {
					const r = await pedir<{ filas: FilaPasada[] }>(this, 'POST', ruta, [fila]);
					const f = r.filas[0];
					if (!f || f.resultado === 'error')
						throw new NodeOperationError(this.getNode(), f?.errores.join('. ') || NO_GUARDADO, { itemIndex: i });
					return { ...f };
				};
				const devolver = (json: IDataObject) => salida.push({ json, pairedItem: { item: i } });

				if (resource === 'company' && operation === 'get') {
					const t = await pedir<IDataObject>(this, 'GET', `/terceros/${empresaElegida()}`);
					devolver(this.getNodeParameter('simplify', i, true) ? sencillo(t) : t);
				} else if (resource === 'company' && operation === 'getAll') {
					const filtros = this.getNodeParameter('filters', i, {}) as IDataObject;
					const todos = this.getNodeParameter('returnAll', i, false) as boolean;
					const limite = todos ? Infinity : numero('limit') || 50;
					const simplificar = this.getNodeParameter('simplify', i, true) as boolean;
					const qs: IDataObject = conValor({
						q: String(filtros.q ?? '').trim(),
						nif: String(filtros.nif ?? '').trim(),
						desde: filtros.desde ? String(filtros.desde) : '',
					});
					let encontrados = 0;
					for (let pagina = 1; encontrados < limite; pagina++) {
						const porPagina = Math.min(100, limite - encontrados);
						const lista = await pedir<IDataObject[]>(this, 'GET', '/terceros', undefined, {
							...qs,
							pagina,
							por_pagina: porPagina,
						});
						for (const t of lista) devolver(simplificar ? sencillo(t) : t);
						encontrados += lista.length;
						if (lista.length < porPagina) break;
					}
				} else if (resource === 'company') {
					const fila = conValor({
						id_externo: texto('yourSystemId'),
						nombre_r_social: texto('legalName'),
						nif: texto('taxId'),
						...extra(),
					});
					devolver(await pasar(RUTAS.company, fila));
				} else if (resource === 'ticket') {
					const fila = conValor({ codigo: texto('ticketCode'), tercero: empresaElegida(), ...extra() });
					devolver(await pasar(RUTAS.ticket, fila));
				} else if (resource === 'erpCustomer') {
					const fila = conValor({
						tercero: empresaElegida(),
						id_externo: texto('yourSystemId'),
						codigo: texto('customerCode'),
						...extra(),
					});
					devolver(await pasar(RUTAS.erpCustomer, fila));
				} else if (resource === 'erpSalesDocument') {
					const tipo = tiposDocumento.some((t) => t.value === texto('documentType'))
						? texto('documentType')
						: 'facturas';
					const codigo = texto('code');
					if (operation === 'delete') {
						await pasar(`/${tipo}`, { codigo, baja: 'si' });
						devolver({ deleted: true });
						continue;
					}
					const { origen, origenTipo, ...resto } = extra();
					const fila = conValor({
						codigo,
						codigo_cliente: texto('customerCode'),
						fecha: dia(this.getNodeParameter('date', i, '')),
						numero: texto('number'),
						...resto,
					});
					if (fila.anulada) fila.anulada = 'si';
					if (origen) fila.origenes = [{ tipo: origenTipo || 'oferta', codigo: String(origen).trim() }];
					const lineas = (this.getNodeParameter('lineItems', i, {}) as { lineItem?: IDataObject[] }).lineItem;
					if (lineas?.length) fila.lineas = lineas;
					devolver(await pasar(`/${tipo}`, fila));
				} else if (resource === 'erpReceivable') {
					const codigo = texto('code');
					if (operation === 'delete') {
						await pasar(RUTAS.erpReceivable, { codigo, baja: 'si' });
						devolver({ deleted: true });
						continue;
					}
					const { devuelto, ...resto } = extra();
					const fila: IDataObject = {
						...conValor({ codigo, codigo_cliente: texto('customerCode'), ...resto }),
						vencimiento: dia(this.getNodeParameter('dueDate', i, '')),
						importe: numero('amount'),
						pagado: this.getNodeParameter('paid', i, false) ? 'si' : 'no',
					};
					if (devuelto) fila.devuelto = 'si';
					devolver(await pasar(RUTAS.erpReceivable, fila));
				} else if (resource === 'erpProduct') {
					const articulo = texto('productCode');
					if (operation === 'delete') {
						await pasar(RUTAS.erpProduct, { articulo, baja: 'si' });
						devolver({ deleted: true });
						continue;
					}
					devolver(await pasar(RUTAS.erpProduct, conValor({ articulo, ...extra() })));
				} else if (resource === 'erpWorkOrder') {
					const { resuelto, ...resto } = extra();
					const fila = conValor({
						codigo: texto('code'),
						codigo_cliente: texto('customerCode'),
						fecha: dia(this.getNodeParameter('date', i, '')),
						...resto,
					});
					if (resuelto) fila.resuelto = 'si';
					devolver(await pasar(RUTAS.erpWorkOrder, fila));
				} else if (resource === 'erpFile') {
					// The file, from the item's binary field: base64 (up to 20 MB)
					const propiedad = texto('binaryPropertyName') || 'data';
					const binario = this.helpers.assertBinaryData(i, propiedad);
					const contenido = await this.helpers.getBinaryDataBuffer(i, propiedad);
					const de = texto('belongsTo') || 'cliente';
					const fila = conValor({
						codigo: texto('code'),
						de,
						...(de === 'oferta' ? { oferta: texto('quoteCode') } : { codigo_cliente: texto('customerCode') }),
						...extra(),
						nombre: binario.fileName ?? '',
						contenido: contenido.toString('base64'),
					});
					devolver(await pasar(RUTAS.erpFile, fila));
				} else {
					throw new NodeOperationError(this.getNode(), `Unknown resource: ${resource}`, { itemIndex: i });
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

// Shared by both nodes: call the CRM API with the credential and read its { ok, data, error } response.
import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	ILoadOptionsFunctions,
} from 'n8n-workflow';

export const CREDENCIAL = 'crmG2kApi';

/** The events of the CRM queue. The value is the event name the CRM sends. */
export const SUCESOS = [
	{ name: 'Address: Created', value: 'direccion.alta' },
	{ name: 'Address: Deleted', value: 'direccion.baja' },
	{ name: 'Address: Updated', value: 'direccion.cambio' },
	{ name: 'Company: Created', value: 'tercero.alta' },
	{ name: 'Company: Deleted', value: 'tercero.baja' },
	{ name: 'Company: Merged', value: 'tercero.fusion' },
	{ name: 'Company: Updated', value: 'tercero.cambio' },
	{ name: 'Contact: Created', value: 'persona.alta' },
	{ name: 'Contact: Deleted', value: 'persona.baja' },
	{ name: 'Contact: Updated', value: 'persona.cambio' },
	{ name: 'Customer: Notes Updated', value: 'cliente.cambio' },
	{ name: 'Deal: Created', value: 'potencial.alta' },
	{ name: 'Deal: Lost', value: 'potencial.perdido' },
	{ name: 'Deal: Won', value: 'potencial.ganado' },
	{ name: 'Quote: Accepted', value: 'presupuesto.aceptado' },
	{ name: 'Quote: Created', value: 'presupuesto.alta' },
	{ name: 'Quote: Rejected', value: 'presupuesto.rechazado' },
	{ name: 'Quote: Updated', value: 'presupuesto.cambio' },
	{ name: 'Ticket: Created', value: 'incidencia.alta' },
	{ name: 'Ticket: Deleted', value: 'incidencia.baja' },
	{ name: 'Ticket: Updated', value: 'incidencia.cambio' },
];

interface Respuesta {
	ok?: boolean;
	data?: unknown;
	error?: { mensaje?: string };
}

/** One call to the CRM API; on an error response, throws its message. */
export async function pedir<T = unknown>(
	fn: IExecuteFunctions | IHookFunctions | ILoadOptionsFunctions,
	metodo: IHttpRequestMethods,
	ruta: string,
	cuerpo?: IDataObject | IDataObject[],
	qs?: IDataObject,
): Promise<T> {
	const credencial = await fn.getCredentials(CREDENCIAL);
	const base = String(credencial.url ?? 'https://crm.g2k.es').replace(/\/$/, '');
	const r = (await fn.helpers.httpRequestWithAuthentication.call(fn, CREDENCIAL, {
		method: metodo,
		url: `${base}/api/v1${ruta}`,
		body: cuerpo,
		qs,
		json: true,
	})) as Respuesta;
	if (!r || r.ok !== true) throw new Error(r?.error?.mensaje ?? 'CRM G2K did not respond as expected');
	return r.data as T;
}

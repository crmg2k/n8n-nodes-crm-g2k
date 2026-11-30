// CRM G2K Trigger: subscribes to the CRM queue when the workflow is activated and unsubscribes when it stops. It receives
// every change at once, including those made in the ERP. The CRM only calls public https addresses: a self-hosted n8n needs
// its public URL (WEBHOOK_URL).
import {
	type IHookFunctions,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
	NodeConnectionTypes,
} from 'n8n-workflow';
import { CREDENCIAL, pedir, SUCESOS } from '../comun';

interface Aviso {
	id?: number;
	suceso?: string;
	fecha?: string;
	datos?: Record<string, unknown>;
	antes?: Record<string, unknown>;
}

export class CrmG2kTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'CRM G2K Trigger',
		name: 'crmG2kTrigger',
		icon: { light: 'file:crmg2k.svg', dark: 'file:crmg2k.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["sucesos"].join(", ")}}',
		description: 'Starts the workflow when something changes in CRM G2K, also from the ERP',
		defaults: { name: 'CRM G2K Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: CREDENCIAL, required: true }],
		webhooks: [{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'crm-g2k' }],
		properties: [
			{
				displayName: 'Events',
				name: 'sucesos',
				type: 'multiOptions',
				options: SUCESOS,
				default: ['tercero.alta'],
				required: true,
				description: 'The changes the CRM notifies',
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const datos = this.getWorkflowStaticData('node');
				if (!datos.suscripcion) return false;
				try {
					const lista = await pedir<Array<{ id: number }>>(this, 'GET', '/suscripciones');
					return lista.some((s) => s.id === datos.suscripcion);
				} catch (error) {
					// The subscription will be created again
					this.logger.warn(`CRM G2K: could not check the subscription: ${(error as Error).message}`);
					return false;
				}
			},
			async create(this: IHookFunctions): Promise<boolean> {
				const url = this.getNodeWebhookUrl('default');
				const sucesos = this.getNodeParameter('sucesos') as string[];
				const r = await pedir<{ id: number }>(this, 'POST', '/suscripciones', {
					url,
					sucesos,
					plataforma: 'n8n',
				});
				this.getWorkflowStaticData('node').suscripcion = r.id;
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				const datos = this.getWorkflowStaticData('node');
				if (datos.suscripcion) {
					try {
						await pedir(this, 'DELETE', `/suscripciones/${datos.suscripcion as number}`);
					} catch (error) {
						// Usually it was already gone: nothing else to do
						this.logger.warn(`CRM G2K: could not delete the subscription: ${(error as Error).message}`);
					}
					delete datos.suscripcion;
				}
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const aviso = this.getBodyData() as Aviso;
		return {
			workflowData: [
				this.helpers.returnJsonArray([
					{
						...(aviso.datos ?? {}),
						suceso: aviso.suceso,
						fecha: aviso.fecha,
						entrega: aviso.id,
						antes: aviso.antes ?? null,
					},
				]),
			],
		};
	}
}

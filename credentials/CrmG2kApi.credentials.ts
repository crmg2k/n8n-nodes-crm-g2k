// Connection to CRM G2K: its address and an API key (Configuración › Integraciones). Sent on every call as
// «Authorization: Bearer …».
import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class CrmG2kApi implements ICredentialType {
	name = 'crmG2kApi';

	displayName = 'CRM G2K API';

	icon = {
		light: 'file:../nodes/CrmG2k/crmg2k.svg',
		dark: 'file:../nodes/CrmG2k/crmg2k.dark.svg',
	} as const;

	documentationUrl = 'https://github.com/crmg2k/n8n-nodes-crm-g2k#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'CRM URL',
			name: 'url',
			type: 'string',
			default: 'https://crm.g2k.es',
		},
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			description:
				'Create it in the CRM under Configuración (Settings) › Integraciones (Integrations) › Nueva clave (New key). It starts with crm_.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey}}' } },
	};

	test: ICredentialTestRequest = {
		request: { baseURL: '={{$credentials.url}}/api/v1', url: '/yo' },
	};
}

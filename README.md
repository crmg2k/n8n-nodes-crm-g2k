# n8n-nodes-crm-g2k

This is an n8n community node. It lets you use [CRM G2K](https://crm.g2k.es) in your n8n workflows.

CRM G2K is a sales CRM for businesses that connects with their ERP: companies, contacts, deals, quotes, support tickets, invoices and payments. With this node, n8n can react to every change in the CRM and send it data from any other system, including an ERP that is not G2K's.

[n8n](https://n8n.io/) is a [fair-code licensed](https://docs.n8n.io/sustainable-use-license/) workflow automation platform.

[Installation](#installation) · [Credentials](#credentials) · [Operations](#operations) · [Trigger](#trigger) · [Compatibility](#compatibility) · [Resources](#resources)

## Installation

Follow the [installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n community nodes documentation. In a self-hosted n8n: **Settings › Community Nodes › Install**, and type `n8n-nodes-crm-g2k`.

## Credentials

You need a CRM G2K account on a plan that includes the API (Profesional or Empresa) and an API key:

1. In CRM G2K, go to **Configuración (Settings) › Integraciones (Integrations) › Nueva clave (New key)**.
2. Tick the permissions the workflow needs and create the key. It starts with `crm_` and is shown only once.
3. In n8n, create a **CRM G2K API** credential with:
   - **CRM URL:** `https://crm.g2k.es` (or the address of your own CRM G2K server).
   - **API Key:** the key you just created.

The key is sent as `Authorization: Bearer …` on every call. n8n checks it when you save the credential.

## Operations

The **CRM G2K** node:

| Operation | What it does |
| --- | --- |
| Create or Update Company | Creates a company or updates it. It is matched by **Your System ID** (your customer code), then by tax ID, then by name, with the same rules as the CRM import. |
| Find Companies | Finds companies by tax ID or by name (or part of it). |
| Get Company | Gets one company by its ID in the CRM. |
| Create or Update Ticket | Creates a support ticket or updates it (subject, description, status, resolution), by its code in your system. |
| Create or Update ERP Customer | Marks a company as a customer in your ERP, with its customer code, groups, payment method, price list and credit limit. |
| Create or Update ERP Sales Document | Sends an invoice, delivery note, sales order or quote from your ERP, with its line items and the document it comes from. It can also remove it. |
| Create or Update ERP Receivable | Sends a receivable from your ERP: due date, amount, paid or returned. It can also remove it. |
| Create or Update ERP Product | Sends a product with its groups, used by the CRM's automatic classifications. It can also remove it. |
| Create or Update ERP Work Order | Sends a work order (date, title, minutes, resolved) for a customer. |
| Upload ERP File | Uploads a file from the item's binary field for a customer or a quote (up to 20 MB). |

When a row cannot be saved, the node fails with the CRM's reason. With **Continue On Fail**, the item carries an `error` field instead. The CRM's messages are in Spanish.

## Trigger

The **CRM G2K Trigger** node starts a workflow at once when something changes in the CRM, including changes made from the ERP. Choose the events:

- **Companies:** created, updated, deleted, merged.
- **Contacts** and **addresses:** created, updated, deleted.
- **Deals:** created, won, lost.
- **Tickets:** created, updated, deleted.
- **Quotes:** created, updated, accepted, rejected.
- **Customers:** notes updated.

When you activate the workflow, the node subscribes to the CRM; when you deactivate it, it unsubscribes. Each item has the record's data plus `suceso` (the event), `fecha` (when it happened), `entrega` (the delivery ID) and `antes` (the previous values, on updates).

The CRM only calls public **https** addresses. A self-hosted n8n needs a public URL (set `WEBHOOK_URL`).

## Compatibility

Uses the n8n nodes API version 1 (n8n 1.0 and later). It has no runtime dependencies.

## Resources

- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- [CRM G2K](https://crm.g2k.es)
- [CRM G2K API documentation](https://crm.g2k.es/developers.html)

## Development

```
npm install
npm run lint
npm test
```

`npm test` builds the nodes and runs them against a fake CRM. New versions are published by pushing a version tag (for example `0.1.1`): the **Publish** workflow publishes to npm with a provenance statement.

## Version history

- **0.1.1:** first version published from GitHub Actions, with a provenance statement.
- **0.1.0:** first version.

## License

[MIT](LICENSE)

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

The **CRM G2K** node, by resource:

| Resource | Operations | What it does |
| --- | --- | --- |
| Company | Create or Update, Get, Get Many | Creates a company or updates it: it is matched by **Your System ID** (your customer code), then by tax ID, then by name, with the same rules as the CRM import. Get returns it with its addresses and contacts; Get Many filters by name, tax ID or changes since a date. |
| Ticket | Create or Update | A support ticket (subject, description, status, resolution), by its code in your system. |
| ERP Customer | Create or Update | Marks a company as a customer in your ERP, with its customer code, groups, payment method, price list and credit limit. |
| ERP Sales Document | Create or Update, Delete | An invoice, delivery note, sales order or quote from your ERP, with its line items and the document it comes from. |
| ERP Receivable | Create or Update, Delete | A receivable from your ERP: due date, amount, paid or returned. |
| ERP Product | Create or Update, Delete | A product with its groups, used by the CRM's automatic classifications. |
| ERP Work Order | Create or Update | A work order (date, title, minutes, resolved) for a customer. |
| ERP File | Upload | A file from the item's binary field, for a customer or a quote (up to 20 MB). |

The ERP resources are for an ERP that is not G2K's: with G2K ERP, the CRM already reads it directly.

The company can be chosen from a searchable list or by its ID. **Get** and **Get Many** return a simplified company by default; turn off **Simplify** for all its data. **Delete** returns `{ "deleted": true }`.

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

- **0.2.1:** each action names its resource (for example, Create or update ticket, Delete ERP product).
- **0.2.0:** resource and operation structure, as in n8n's own nodes: Delete operations, Additional Fields, company list search, Get Many with Return All and Simplify, and the CRM G2K globe icon.
- **0.1.1:** first version published from GitHub Actions, with a provenance statement.
- **0.1.0:** first version.

## License

[MIT](LICENSE)

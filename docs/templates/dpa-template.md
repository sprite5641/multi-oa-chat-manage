# Data Processing Agreement (DPA)

> **Instructions:** Replace all `{{placeholder}}` values. This template governs the relationship between the tenant (Data Controller) and the OA Chat Center platform operator (Data Processor) under Thailand's PDPA B.E. 2562. Have this reviewed by a Thai-qualified legal practitioner before use.

---

**This Data Processing Agreement ("DPA")** is entered into between:

**Data Controller:**
{{tenantName}}, a company registered under the laws of Thailand, registration number {{tenantRegistrationNumber}}, with its registered address at {{tenantAddress}} ("Controller")

**Data Processor:**
{{platformOperatorName}}, a company registered under the laws of {{platformJurisdiction}}, registration number {{platformRegistrationNumber}}, with its registered address at {{platformAddress}} ("Processor")

(each a "Party", together the "Parties")

**Effective Date:** {{effectiveDate}}

---

## Article 1 — Definitions

1.1 **"PDPA"** means the Personal Data Protection Act B.E. 2562 (2019) of the Kingdom of Thailand and any subordinate regulations, notifications, and guidelines issued thereunder.

1.2 **"Personal Data"** has the meaning given in Section 6 of the PDPA: any information relating to a person which enables identification, directly or indirectly, of that person.

1.3 **"Processing"** means any operation performed on Personal Data, including collection, recording, storage, use, disclosure, or deletion.

1.4 **"Data Subject"** means an identified or identifiable natural person whose Personal Data is processed under this DPA — in this context, primarily the end-users (LINE users) who interact with the Controller's LINE Official Account.

1.5 **"Sub-processor"** means any third party engaged by the Processor to carry out specific Processing activities on behalf of the Controller.

1.6 **"Services"** means the LINE OA Chat Center platform services described in the Main Agreement between the Parties.

1.7 **"Main Agreement"** means the service agreement or terms of service governing the Controller's use of the Services, which this DPA supplements.

---

## Article 2 — Subject Matter, Duration, Nature and Purpose

2.1 **Subject Matter.** The Processor provides the Controller with a multi-tenant customer support platform that enables agents to receive, manage, and respond to messages from LINE users via the Controller's LINE Official Account(s).

2.2 **Duration.** This DPA is effective from the Effective Date and remains in force for the duration of the Main Agreement. Obligations regarding data deletion and return (Article 11) survive termination.

2.3 **Nature of Processing.** The Processor will Process Personal Data on behalf of the Controller, acting on the Controller's documented instructions. The nature of Processing includes: collection from LINE webhooks, storage, retrieval, display to agents, transmission to LINE, and deletion.

2.4 **Purpose.** The sole purpose of Processing under this DPA is to provide the Services as described in the Main Agreement — specifically, facilitating real-time customer support communications between the Controller's agents and the Controller's LINE-user customers.

---

## Article 3 — Types of Personal Data and Categories of Data Subjects

3.1 **Types of Personal Data** processed under this DPA:
- LINE User ID
- LINE Display Name
- LINE Profile Picture URL
- LINE Status Message
- Message content (text, images, video, audio, files, stickers, location data)
- Message metadata (timestamps, read status, message IDs)
- Technical logs (IP addresses of agents, session identifiers) — relates to the Controller's agents, not end-users

3.2 **Special Categories of Personal Data.** The Parties acknowledge that message content may incidentally contain special categories of Personal Data as defined in Section 26 of the PDPA (e.g., health information if a customer discusses medical matters in chat). The Controller, as Data Controller, is responsible for ensuring appropriate consents or legal bases exist for such Processing. The Processor has no visibility into message content for classification purposes and processes all content uniformly.

3.3 **Categories of Data Subjects:**
- End-users: Natural persons who send messages to the Controller's LINE Official Account
- Agents: The Controller's employees or contractors who use the platform (governed separately under the Controller's own employee data policies)

---

## Article 4 — Controller's Instructions

4.1 The Processor shall Process Personal Data only on documented instructions from the Controller, including with regard to transfers to third countries, unless required by applicable law.

4.2 The Controller's instructions are set out in: (a) this DPA; (b) the Main Agreement; (c) the Processor's published configuration options (e.g., data retention settings in the platform admin panel). The Controller acknowledges that choosing a retention period in the admin panel constitutes a documented instruction.

4.3 If the Processor believes an instruction violates the PDPA or other applicable law, it shall promptly notify the Controller. The Processor may suspend Processing of the affected data pending resolution.

---

## Article 5 — Processor's Obligations

5.1 **Confidentiality.** The Processor shall ensure that persons authorised to Process Personal Data are bound by appropriate confidentiality obligations.

5.2 **Security.** The Processor shall implement technical and organisational measures appropriate to the risk, including:
- Encryption of data in transit (TLS 1.2+) and at rest (AES-256)
- Per-tenant data isolation via PostgreSQL Row-Level Security (RLS)
- Per-tenant encryption key management via AWS KMS (one Data Encryption Key per tenant)
- Role-based access controls; agents can only access their tenant's data
- Audit logging of all data access events in the `audit_events` table
- Regular vulnerability assessments and penetration testing (at minimum annually)

5.3 **Assistance.** The Processor shall assist the Controller, taking into account the nature of Processing and the information available:
- In responding to Data Subject rights requests (access, rectification, erasure, portability) via the PDPA module in the platform
- In ensuring compliance with PDPA Sections 37–40 (security, DPIA, DPO, breach notification)
- In conducting Data Protection Impact Assessments (DPIA) where required

5.4 **Records.** The Processor shall maintain records of Processing activities carried out on behalf of the Controller as required by Section 39 of the PDPA.

---

## Article 6 — Sub-processors

6.1 The Controller grants the Processor general authorisation to engage Sub-processors. The current Sub-processor list is maintained at: **{{platformWebsiteUrl}}/legal/sub-processors**

6.2 **Current Sub-processors** include (as of the Effective Date):

| Sub-processor | Location | Purpose |
|---|---|---|
| Amazon Web Services, Inc. | Singapore (ap-southeast-1) | Cloud compute, database (RDS PostgreSQL), cache (ElastiCache Redis), object storage (via Cloudflare R2 API-compatible interface) |
| Cloudflare, Inc. | USA (data processed in Singapore PoP) | CDN, WAF, R2 object storage for message attachments |
| LINE Corporation | Japan | Messaging platform (webhooks, Push API) |
| Meilisearch SAS | France (self-hosted by Processor in Singapore) | Full-text search indexing |

6.3 The Processor shall notify the Controller at least **30 days** in advance of adding or replacing a Sub-processor. The Controller may object in writing within 14 days. If the Processor cannot accommodate the objection, the Controller may terminate the Main Agreement without penalty.

6.4 The Processor shall impose data protection obligations on Sub-processors equivalent to those in this DPA.

---

## Article 7 — International Data Transfers

7.1 Personal Data may be transferred to Singapore for storage and processing. The Processor relies on the following transfer mechanisms:
- For transfers to AWS Singapore: AWS Data Processing Addendum incorporating Standard Contractual Clauses (EU SCCs as reference; Thailand SCC guidelines to be followed when PDPC publishes them)
- For transfers to Cloudflare: Cloudflare DPA incorporating SCCs
- For transfers to LINE Corporation (Japan): LINE's published DPA and APEC CBPR framework participation

7.2 The Controller, by executing this DPA, provides documented instructions authorising these transfers.

---

## Article 8 — Audit Rights

8.1 The Processor shall make available all information reasonably necessary to demonstrate compliance with this DPA.

8.2 The Controller (or its appointed auditor) may conduct an audit of the Processor's data processing activities no more than once per year, upon 30 days' written notice, during business hours, and subject to reasonable confidentiality obligations.

8.3 The Processor may satisfy audit requests by providing:
- Its most recent ISO 27001 certificate or SOC 2 Type II report (where available)
- Responses to the Controller's written questionnaire
- Access to relevant audit logs via the platform admin panel

8.4 Costs of the audit shall be borne by the Controller unless the audit reveals material non-compliance, in which case the Processor shall bear reasonable audit costs.

---

## Article 9 — Personal Data Breach Notification

9.1 The Processor shall notify the Controller **without undue delay** and in any event within **72 hours** of becoming aware of a Personal Data Breach affecting the Controller's data.

9.2 Notification shall include, to the extent known:
- Nature of the breach (type of data affected, approximate number of Data Subjects)
- Contact details of the DPO or other contact for further information
- Likely consequences of the breach
- Measures taken or proposed to address the breach

9.3 The Processor shall document all breaches, including those not reported to the Controller, with reasons for non-notification.

9.4 The Controller acknowledges its own obligation to notify the PDPC within 72 hours of becoming aware (Section 37(1) PDPA). The Processor's notification under 9.1 triggers the Controller's awareness for this purpose.

---

## Article 10 — Data Subject Rights Assistance

10.1 The Processor shall provide the following tools to assist the Controller in responding to Data Subject rights requests under PDPA Chapter 3:

| Right | Platform feature |
|---|---|
| Access (Section 30) | Export job via Admin panel → PDPA → Export Contact Data |
| Erasure (Section 33) | Erasure job via Admin panel → PDPA → Erase Contact |
| Portability (Section 31) | NDJSON export included in the Access export job |
| Restriction (Section 34) | Contact can be flagged `is_blocked = true` to stop new message processing |

10.2 The Processor shall execute erasure requests within the platform within **24 hours** of the Controller triggering the erasure job. Erasure includes: all `messages`, `message_attachments` (including R2 objects), `contacts` PII fields, and related conversation records.

10.3 The Controller is solely responsible for verifying the identity of the Data Subject before submitting erasure or access requests.

---

## Article 11 — Return and Deletion of Data on Termination

11.1 Upon termination or expiry of the Main Agreement, the Processor shall:

(a) **Export:** Make available to the Controller a complete export of all Personal Data in NDJSON format within 30 days of termination notice. The export includes all conversations, messages, contacts, and attachment download links (presigned URLs valid for 7 days).

(b) **Deletion:** Following confirmation by the Controller that the export has been received and verified (or after 30 days if no response), permanently delete all Personal Data, including from backups, within a further 30 days.

(c) **KMS DEK destruction:** Schedule deletion of the tenant's Data Encryption Key in AWS KMS (with the minimum 7-day pending period required by AWS), providing cryptographic assurance that data encrypted with that key is unrecoverable.

(d) **Certification:** Provide a written certificate of deletion within 14 days of completion.

11.2 The Processor shall retain `audit_events` (which contain no message content PII — only action names, resource IDs, and timestamps) for 7 years to satisfy regulatory record-keeping obligations.

---

## Article 12 — Liability and Indemnification

12.1 Each Party shall be liable for damages caused by Processing that infringes the PDPA to the extent the Party is at fault.

12.2 The Processor shall not be liable for damages arising from the Controller's instructions, provided the Processor has promptly notified the Controller where it believed such instructions to be unlawful.

12.3 Limitations and caps on liability are set out in the Main Agreement.

---

## Article 13 — Governing Law and Dispute Resolution

13.1 This DPA is governed by and construed in accordance with the laws of the **Kingdom of Thailand**.

13.2 Any dispute arising from this DPA shall first be subject to good-faith negotiation between the Parties. If unresolved within 30 days, disputes shall be submitted to the courts of **Bangkok, Thailand** (or to arbitration under the Thai Arbitration Institute if agreed by both Parties).

---

## Article 14 — General

14.1 This DPA supplements the Main Agreement. In the event of conflict between this DPA and the Main Agreement regarding data protection, this DPA prevails.

14.2 If any provision of this DPA is found to be invalid or unenforceable, the remaining provisions shall remain in full force and effect.

14.3 The Processor may update this DPA to reflect changes in applicable law or Sub-processor arrangements, with 30 days' written notice to the Controller. Continued use of the Services after the notice period constitutes acceptance.

---

## Signatures

**For the Data Controller:**

Name: ___________________________
Title: ___________________________
Signature: ___________________________
Date: ___________________________

**For the Data Processor:**

Name: ___________________________
Title: ___________________________
Signature: ___________________________
Date: ___________________________

---

*This agreement references the Personal Data Protection Act B.E. 2562 (2019) of the Kingdom of Thailand. Sub-processor list URL: {{platformWebsiteUrl}}/legal/sub-processors*

---

## Annex A — Technical and Organisational Security Measures

The Processor implements the following measures (PDPA Section 37):

### A.1 Access Control
- Role-based access: TenantOwner, TenantAdmin, Agent — each scoped to their tenant only
- Multi-factor authentication (TOTP 2FA) available to all users
- Session management via secure HTTP-only cookies with server-side invalidation
- Agent sessions expire after [configurable idle timeout]

### A.2 Data Isolation
- PostgreSQL Row-Level Security (RLS) enforced at database level — cross-tenant queries return no rows even with a valid session
- `SET LOCAL app.current_tenant` GUC set per-request via middleware
- Separate AWS KMS Data Encryption Key per tenant

### A.3 Encryption
- Data in transit: TLS 1.2 minimum on all endpoints; HTTPS enforced
- Data at rest: AWS RDS encryption (AES-256); Redis ElastiCache encryption at rest
- Attachments: stored in Cloudflare R2 with server-side encryption

### A.4 Audit Logging
- All data access events recorded in `audit_events` with actor, action, resource, IP, timestamp
- Logs immutable (append-only via application layer); deletion requires KMS key destruction

### A.5 Availability and Recovery
- RDS Multi-AZ for < 60s failover; RPO < 1 second
- Redis ElastiCache Multi-AZ
- Daily automated backups retained for 7 days
- RTO target: < 30 minutes for full service restoration

### A.6 Vulnerability Management
- Dependency scanning on every CI build
- Annual penetration test by independent third party
- Security patches applied within 30 days of critical CVE disclosure

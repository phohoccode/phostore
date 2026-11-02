# Database design - Supabase PostgreSQL

```mermaid
erDiagram
 customers ||--o{ customer_links : owns
 customers ||--o{ orders : places
 categories ||--o{ supplier_products : groups
 supplier_products ||--o| store_products : maps
 store_products ||--o{ orders : sold_as
 orders ||--o{ payment_transactions : has
 orders ||--o| supplier_purchase_intents : creates
 supplier_purchase_intents ||--o{ purchase_attempts : attempts
 orders ||--o| fulfillments : produces
 fulfillments ||--o{ delivery_attempts : delivers
 worker_jobs }o--|| orders : references
 admin_users ||--o{ audit_logs : writes
 customers { uuid id PK; text email; timestamptz created_at }
 customer_links { uuid id PK; uuid customer_id FK; text telegram_user_id; text token_hash; timestamptz expires_at }
 categories { uuid id PK; text supplier_id UK; text name; boolean active }
 supplier_products { uuid id PK; text supplier_product_id UK; uuid category_id FK; numeric cost_price_vnd; int stock_qty; jsonb sanitized_metadata }
 store_products { uuid id PK; uuid supplier_product_id FK; bigint sale_price_vnd; boolean sellable; text display_name }
 orders { uuid id PK; text public_code UK; uuid customer_id FK; uuid store_product_id FK; bigint sale_price_snapshot_vnd; numeric cost_snapshot_vnd; int quantity; text payment_state; text purchase_state; text fulfillment_state }
 payment_transactions { uuid id PK; uuid order_id FK; text provider; text provider_event_id UK; text payos_order_code UK; bigint amount_vnd; text status }
 supplier_purchase_intents { uuid id PK; uuid order_id FK UK; text partner_ref UK; text state; timestamptz lease_until }
 purchase_attempts { uuid id PK; uuid intent_id FK; int attempt_no; text outcome; text supplier_order_code }
 fulfillments { uuid id PK; uuid order_id FK UK; bytea ciphertext; bytea nonce; bytea auth_tag; text key_version; text state }
 delivery_attempts { uuid id PK; uuid fulfillment_id FK; text channel; int attempt_no; text outcome }
 worker_jobs { uuid id PK; text kind; uuid aggregate_id; text state; timestamptz lease_until; int attempts }
 admin_users { uuid id PK; text auth_subject UK; text role; boolean active }
 audit_logs { uuid id PK; uuid admin_user_id FK; text action; text aggregate_type; uuid aggregate_id; jsonb metadata }
```

Use UUID primary keys; unique supplier product ID, public order code, provider event/transaction IDs, payOS order code, partner_ref, one intent per order and one fulfillment per order. Money is integer VND; snapshots are immutable; positive quantity and sale price are enforced. RLS allows customers only their own orders/fulfillment, admins operational access, and worker server-only access. Store no raw token; store one-time link hash, expiry and attempt count.

Migrations: P01 core schema/RLS/settings; P02 catalog fields/fixtures; P03 customer links and read models; P04 payment dedupe; P05 jobs/purchase/delivery/encryption; P06 admin reports/audit; P07 concurrency and security review.

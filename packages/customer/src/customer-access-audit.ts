import type { PoolClient } from 'pg';

export class CustomerAccessAudit {
  async linksIssued(client: PoolClient, count: number): Promise<void> {
    await client.query(
      "INSERT INTO audit_logs(action,aggregate_type,metadata) VALUES('CUSTOMER_LINKS_ISSUED','customer_access',jsonb_build_object('count',$1::int))",
      [count],
    );
  }

  async linkRedeemed(client: PoolClient, orderId: string): Promise<void> {
    await client.query(
      "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) VALUES('CUSTOMER_LINK_REDEEMED','order',$1,'{}')",
      [orderId],
    );
  }

  async zipGenerated(client: PoolClient, orderId: string): Promise<void> {
    await client.query(
      "INSERT INTO audit_logs(action,aggregate_type,aggregate_id,metadata) VALUES('CUSTOMER_ZIP_GENERATED','order',$1,'{}')",
      [orderId],
    );
  }
}

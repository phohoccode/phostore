import { loadFulfillmentKeyring } from '@sumistore/security';
import type { ApiV2Config } from '../../common/config/config.js';

export function fulfillmentKeyring(config: ApiV2Config) {
  return loadFulfillmentKeyring({
    FULFILLMENT_ENCRYPTION_KEY_VERSION: config.API_V2_FULFILLMENT_KEY_VERSION,
    FULFILLMENT_ENCRYPTION_KEY_BASE64: config.API_V2_FULFILLMENT_ENCRYPTION_KEY,
    FULFILLMENT_KEYRING_FILE: config.API_V2_FULFILLMENT_KEYRING_FILE,
  });
}

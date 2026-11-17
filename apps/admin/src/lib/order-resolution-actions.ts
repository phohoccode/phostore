import type {
  AdminOrderResolutionDto,
  RefundAdminAction,
  RefundAdminActionInput,
} from '@sumistore/contracts';
import type { AdminDataProvider } from './admin-data-provider';

export interface ResolutionMutationOptions {
  provider: Pick<AdminDataProvider, 'updateOrderResolution'>;
  resolution: AdminOrderResolutionDto;
  action: RefundAdminAction;
  input?: Omit<RefundAdminActionInput, 'revision'>;
  onSuccess: (updated: AdminOrderResolutionDto) => void | Promise<void>;
  onError: (error: unknown) => void | Promise<void>;
}

/** Shared optimistic-lock and mutation lifecycle for resolution actions. */
export async function executeResolutionMutation(
  options: ResolutionMutationOptions,
): Promise<boolean> {
  const { resolution, action } = options;
  if (resolution.revision == null) return false;
  try {
    const input: RefundAdminActionInput & { revision: number } = {
      ...(options.input ?? {}),
      revision: resolution.revision,
    };
    const updated = await options.provider.updateOrderResolution(resolution.orderId, action, input);
    await options.onSuccess(updated);
    return true;
  } catch (error) {
    await options.onError(error);
    return false;
  }
}

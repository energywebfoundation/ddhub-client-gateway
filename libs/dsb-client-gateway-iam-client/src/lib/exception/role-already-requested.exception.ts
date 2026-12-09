import { HttpStatus } from '@nestjs/common';
import {
  BaseException,
  DsbClientGatewayErrors,
} from '@dsb-client-gateway/dsb-client-gateway-errors';

export class RoleAlreadyRequestedException extends BaseException {
  public code: DsbClientGatewayErrors;

  constructor(role: string, status: 'pending' | 'approved') {
    super(
      `Role ${role} is already ${status}`,
      DsbClientGatewayErrors.IAM_ROLE_ALREADY_REQUESTED,
      { role, status },
      HttpStatus.CONFLICT
    );
  }
}

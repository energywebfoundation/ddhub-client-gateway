import { HttpStatus } from '@nestjs/common';
import {
  BaseException,
  DsbClientGatewayErrors,
} from '@dsb-client-gateway/dsb-client-gateway-errors';

export class AssociationKeyNotRegisteredException extends BaseException {
  public code: DsbClientGatewayErrors;

  constructor(associationKeys: string[]) {
    super(
      'Association keys could not be registered with the Message Broker',
      DsbClientGatewayErrors.BIP39_ASSOCIATION_KEY_NOT_REGISTERED,
      { associationKeys },
      HttpStatus.BAD_GATEWAY
    );
  }
}

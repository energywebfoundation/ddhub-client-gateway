import { HttpStatus } from '@nestjs/common';
import {
  DsbClientGatewayErrors,
  ValidationException,
} from '@dsb-client-gateway/dsb-client-gateway-errors';
import { UserRole } from '@dsb-client-gateway/ddhub-client-gateway-user-roles';
import { SecretsEngineService } from '@dsb-client-gateway/dsb-client-gateway-secrets-engine';
import { UserApiKeyController } from './user-apiKey.controller';

describe('UserApiKeyController', () => {
  let secretsEngineService: jest.Mocked<SecretsEngineService>;
  let controller: UserApiKeyController;

  beforeEach(() => {
    secretsEngineService = {
      userExists: jest.fn(),
      getUserAuthDetails: jest.fn(),
      setUserPassword: jest.fn(),
    } as unknown as jest.Mocked<SecretsEngineService>;

    controller = new UserApiKeyController(secretsEngineService);
  });

  describe('setUserPassword()', () => {
    it.each([
      ['a username shorter than 4 characters', 'abc', 'password'],
      ['a username longer than 64 characters', 'u'.repeat(65), 'password'],
      ['a password shorter than 4 characters', 'operator01', 'abc'],
      ['a password longer than 128 characters', 'operator01', 'p'.repeat(129)],
      ['a missing password', 'operator01', undefined],
    ])('rejects %s', async (_, username, password) => {
      await expect(
        controller.setUserPassword(username, password, UserRole.MESSAGING)
      ).rejects.toMatchObject({
        code: DsbClientGatewayErrors.VALIDATION_FAILED,
        httpCode: HttpStatus.BAD_REQUEST,
      });

      expect(secretsEngineService.setUserPassword).not.toHaveBeenCalled();
    });

    it('creates an account at the length limits', async () => {
      secretsEngineService.userExists.mockResolvedValue(false);

      await controller.setUserPassword(
        'u'.repeat(64),
        'p'.repeat(4),
        UserRole.MESSAGING
      );

      expect(secretsEngineService.setUserPassword).toHaveBeenCalledWith(
        'u'.repeat(64),
        'pppp',
        UserRole.MESSAGING
      );
    });
  });

  it('reports which field is invalid', async () => {
    const error = await controller
      .setUserPassword('abc', 'password', UserRole.MESSAGING)
      .catch((e) => e);

    expect(error).toBeInstanceOf(ValidationException);
    expect(error.additionalDetails).toEqual({
      errors: ['username must be a string of 4 to 64 characters'],
    });
  });

  describe('updateUserPassword()', () => {
    it('rejects a password shorter than 4 characters', async () => {
      await expect(
        controller.updateUserPassword('operator01', 'abc')
      ).rejects.toMatchObject({
        code: DsbClientGatewayErrors.VALIDATION_FAILED,
        httpCode: HttpStatus.BAD_REQUEST,
      });

      expect(secretsEngineService.setUserPassword).not.toHaveBeenCalled();
    });

    it('changes the password when it is long enough', async () => {
      secretsEngineService.userExists.mockResolvedValue(true);
      secretsEngineService.getUserAuthDetails.mockResolvedValue({
        username: 'operator01',
        password: 'old-password',
        role: UserRole.MESSAGING,
      });

      await controller.updateUserPassword('operator01', 'new-password');

      expect(secretsEngineService.setUserPassword).toHaveBeenCalledWith(
        'operator01',
        'new-password',
        UserRole.MESSAGING
      );
    });
  });
});

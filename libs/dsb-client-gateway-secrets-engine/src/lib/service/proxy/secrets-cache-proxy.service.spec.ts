import { SecretsCacheProxyService } from './secrets-cache-proxy.service';
import { SecretsEngineService, UserRole } from '../../secrets-engine.interface';

describe('SecretsCacheProxyService', () => {
  const createEngine = () =>
    ({
      getAllUsers: jest.fn().mockResolvedValue([
        { username: 'admin01', password: 'old-password', role: UserRole.ADMIN },
      ]),
      getUserAuthDetails: jest.fn(),
      getCertificateDetails: jest.fn().mockResolvedValue(null),
      getPrivateKey: jest.fn().mockResolvedValue(null),
      getRSAPrivateKey: jest.fn().mockResolvedValue(null),
      getMnemonic: jest.fn().mockResolvedValue(null),
    } as unknown as jest.Mocked<SecretsEngineService>);

  let engine: jest.Mocked<SecretsEngineService>;
  let service: SecretsCacheProxyService;

  beforeEach(async () => {
    engine = createEngine();
    service = new SecretsCacheProxyService(engine);

    await service.init();
  });

  describe('getUserAuthDetails()', () => {
    it('returns the password stored now, not the one cached at startup', async () => {
      engine.getUserAuthDetails.mockResolvedValue({
        username: 'admin01',
        password: 'new-password',
        role: UserRole.ADMIN,
      });

      await expect(service.getUserAuthDetails('admin01')).resolves.toEqual({
        username: 'admin01',
        password: 'new-password',
        role: UserRole.ADMIN,
      });
    });

    it('returns null for a user deleted after startup', async () => {
      engine.getUserAuthDetails.mockResolvedValue(null);

      await expect(service.getUserAuthDetails('admin01')).resolves.toBeNull();
    });

    it('returns a user created after startup', async () => {
      engine.getUserAuthDetails.mockResolvedValue({
        username: 'operator01',
        password: 'secret',
        role: UserRole.MESSAGING,
      } as never);

      await expect(service.getUserAuthDetails('operator01')).resolves.toEqual({
        username: 'operator01',
        password: 'secret',
        role: UserRole.MESSAGING,
      });
    });

    it('returns null when the secrets engine fails', async () => {
      engine.getUserAuthDetails.mockRejectedValue(new Error('not found'));

      await expect(service.getUserAuthDetails('admin01')).resolves.toBeNull();
    });

    it('keeps authentication enabled when a lookup fails', async () => {
      engine.getUserAuthDetails.mockResolvedValue(null);

      await service.getUserAuthDetails('admin01');

      expect(service.isAuthEnabled()).toBe(true);
    });
  });
});

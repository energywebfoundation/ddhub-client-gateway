import { SecretsCacheProxyService } from './secrets-cache-proxy.service';
import { SecretsEngineService, UserRole } from '../../secrets-engine.interface';

describe('SecretsCacheProxyService users', () => {
  // Simulates an engine whose listing lags behind writes, like AWS ListSecrets,
  // while single-user reads always see the latest write.
  const buildEngine = (listed: { username: string; password: string; role: string }[]) => {
    const stored = new Map(listed.map((user) => [user.username, user]));

    return {
      setUserPassword: jest.fn().mockImplementation(async (username, password, role) => {
        stored.set(username, { username, password, role });
      }),
      deleteUser: jest.fn().mockImplementation(async (username) => {
        stored.delete(username);
      }),
      getAllUsers: jest.fn().mockImplementation(async () => [...listed]),
      getUserAuthDetails: jest.fn().mockImplementation(async (username) => stored.get(username) ?? null),
    };
  };

  it('should list a new user even when the engine listing does not show it yet', async () => {
    const engine = buildEngine([{ username: 'existing', password: 'p', role: UserRole.ADMIN }]);
    const proxy = new SecretsCacheProxyService(engine as any);

    await proxy.setUserPassword('operator01', 'pass', UserRole.MESSAGING);

    expect(engine.setUserPassword).toBeCalledWith('operator01', 'pass', UserRole.MESSAGING);
    expect(await proxy.getAllUsers()).toEqual([
      { username: 'existing', password: 'p', role: UserRole.ADMIN },
      { username: 'operator01', password: 'pass', role: UserRole.MESSAGING },
    ]);
    expect(await proxy.getUserAuthDetails('operator01')).toEqual({
      username: 'operator01',
      password: 'pass',
      role: UserRole.MESSAGING,
    });
  });

  it('should drop a deleted user even when the engine listing still shows it', async () => {
    const engine = buildEngine([{ username: 'operator01', password: 'pass', role: UserRole.ADMIN }]);
    const proxy = new SecretsCacheProxyService(engine as any);
    await proxy.refreshUsersData();

    await proxy.deleteUser('operator01');

    expect(await proxy.getAllUsers()).toEqual([]);
    expect(await proxy.getUserAuthDetails('operator01')).toBeNull();
  });

  it('should leave the cache unchanged when the write fails', async () => {
    const engine = buildEngine([]);
    engine.setUserPassword.mockRejectedValue(new Error('AccessDenied'));
    const proxy = new SecretsCacheProxyService(engine as any);

    await expect(proxy.setUserPassword('operator01', 'pass', UserRole.ADMIN)).rejects.toThrow('AccessDenied');
    expect(await proxy.getAllUsers()).toEqual([]);
  });
});

describe('SecretsCacheProxyService getUserAuthDetails()', () => {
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

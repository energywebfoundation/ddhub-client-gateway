import { Injectable, Logger } from '@nestjs/common';
import {
  ApiKeyDetails,
  ApiKeyValidationResult,
  CertificateDetails,
  SecretsEngineService,
  SetCertificateDetailsResponse,
  SetPrivateKeyResponse,
  SetRSAPrivateKeyResponse,
  UserDetails,
  UserRole,
  UsersList,
} from '../../secrets-engine.interface';

@Injectable()
export class SecretsCacheProxyService extends SecretsEngineService {
  protected readonly logger = new Logger(SecretsCacheProxyService.name);

  protected readonly cachedObjects: {
    certificate: CertificateDetails | null;
    privateKey: string | null;
    rsaPrivateKey: string | null;
    mnemonic: string | null;
    users: Record<string, { password: string; role: string }>;
  } = {
      certificate: null,
      rsaPrivateKey: null,
      privateKey: null,
      mnemonic: null,
      users: {},
    };

  constructor(protected readonly secretsEngineService: SecretsEngineService) {
    super();
  }

  public async onModuleInit(): Promise<void> {
    this.logger.log('init');
  }

  public async refreshPrivateKey(): Promise<void> {
    this.logger.log('refreshing private key');

    this.cachedObjects.privateKey =
      await this.secretsEngineService.getPrivateKey();
  }

  public async refreshRsaPrivateKey(): Promise<void> {
    this.logger.log('refreshing RSA private key');

    this.cachedObjects.rsaPrivateKey =
      await this.secretsEngineService.getRSAPrivateKey();
  }

  public async getAllUsers(): Promise<UsersList> {
    return Object.entries(this.cachedObjects.users).map(([key, value]) => {
      return {
        username: key,
        password: value.password,
        role: value.role,
      };
    });
  }

  public async refreshUsersData(): Promise<void> {
    const users: UsersList = await this.secretsEngineService.getAllUsers();
    this.cachedObjects.users = {};
    for (const user of users) {
      this.cachedObjects.users[user.username] = {
        password: user.password,
        role: user.role,
      };
    }
  }

  /**
   * Reads the account from the secrets engine on every call, so that a user
   * deleted or a password changed through another instance takes effect here
   * straight away. The local cache is only refreshed with the result.
   */
  public async getUserAuthDetails(username: string): Promise<UserDetails> {
    let details: UserDetails | null = null;

    try {
      details = await this.secretsEngineService.getUserAuthDetails(username);
    } catch (e) {
      this.logger.warn(`failed to read user ${username}: ${e?.message}`);
    }

    if (!details || !details.password) {
      return null;
    }

    this.cachedObjects.users[username] = {
      password: details.password,
      role: details.role,
    };

    return {
      role: details.role,
      password: details.password,
      username,
    };
  }

  public async refreshMnemonic(): Promise<void> {
    this.logger.log('refreshing mnemonic');

    this.cachedObjects.mnemonic = await this.secretsEngineService.getMnemonic();
  }

  public async refreshCertificate(): Promise<void> {
    this.logger.log('refreshing certificate');

    this.cachedObjects.certificate =
      await this.secretsEngineService.getCertificateDetails();
  }

  public async init(): Promise<void> {
    await Promise.all([
      this.refreshCertificate(),
      this.refreshPrivateKey(),
      this.refreshRsaPrivateKey(),
      this.refreshMnemonic(),
      this.refreshUsersData(),
    ]);
  }

  public async deleteAll(): Promise<void> {
    this.cachedObjects.certificate = undefined;
    this.cachedObjects.privateKey = undefined;
    this.cachedObjects.rsaPrivateKey = undefined;

    await this.secretsEngineService.deleteAll();
  }

  public async getCertificateDetails(): Promise<CertificateDetails | null> {
    this.logger.debug('getting certificate details');

    return this.cachedObjects.certificate;
  }

  public async getPrivateKey(): Promise<string | null> {
    this.logger.debug('getting private key');

    return this.cachedObjects.privateKey;
  }

  public async getRSAPrivateKey(): Promise<string | null> {
    this.logger.debug('getting RSA private key');

    return this.cachedObjects.rsaPrivateKey;
  }

  public async setCertificateDetails(
    details: CertificateDetails
  ): Promise<SetCertificateDetailsResponse> {
    this.logger.debug('setting certificate details');

    const response: SetCertificateDetailsResponse =
      await this.secretsEngineService.setCertificateDetails(details);

    this.cachedObjects.certificate = details;

    return response;
  }

  public async setPrivateKey(
    privateKey: string
  ): Promise<SetPrivateKeyResponse> {
    this.logger.debug('setting private key');

    const response: SetPrivateKeyResponse =
      await this.secretsEngineService.setPrivateKey(privateKey);

    this.cachedObjects.privateKey = privateKey;

    return response;
  }

  public async setRSAPrivateKey(
    privateKey: string
  ): Promise<SetRSAPrivateKeyResponse> {
    this.logger.debug('setting RSA private key');

    const response: SetPrivateKeyResponse =
      await this.secretsEngineService.setRSAPrivateKey(privateKey);

    this.cachedObjects.rsaPrivateKey = privateKey;

    return response;
  }

  public async getMnemonic(): Promise<string | null> {
    return this.cachedObjects.mnemonic;
  }

  public async setMnemonic(mnemonic: string): Promise<string> {
    const response: string = await this.secretsEngineService.setMnemonic(
      mnemonic
    );

    this.cachedObjects.mnemonic = mnemonic;

    return response;
  }

  public async userExists(username: string): Promise<boolean> {
    return this.secretsEngineService.userExists(username);
  }

  public async setUserPassword(username: string, password: string, role: UserRole): Promise<void> {
    await this.secretsEngineService.setUserPassword(username, password, role);
    await this.refreshUsersData();
    // Listing can lag behind a write (AWS ListSecrets is eventually
    // consistent), so apply the change the write just confirmed.
    this.cachedObjects.users[username] = { password, role };
  }

  public async deleteUser(username: string): Promise<void> {
    await this.secretsEngineService.deleteUser(username);
    await this.refreshUsersData();
    delete this.cachedObjects.users[username];
  }

  public async createApiKey(name: string, daysValid: number, role?: string): Promise<ApiKeyDetails> {
    return this.secretsEngineService.createApiKey(name, daysValid, role);
  }

  public async updateApiKey(apiKey: string, name: string, daysValid: number, role?: string): Promise<ApiKeyDetails> {
    return this.secretsEngineService.updateApiKey(apiKey, name, daysValid, role);
  }

  public async deleteApiKey(apiKey: string): Promise<boolean> {
    return this.secretsEngineService.deleteApiKey(apiKey);
  }

  public async getApiKey(apiKey: string): Promise<ApiKeyDetails> {
    return this.secretsEngineService.getApiKey(apiKey);
  }

  public async getAllApiKeys(): Promise<ApiKeyDetails[]> {
    return this.secretsEngineService.getAllApiKeys();
  }

  public async validateApiKey(apiKey: string): Promise<ApiKeyValidationResult> {
    return this.secretsEngineService.validateApiKey(apiKey);
  }

  public isAuthEnabled(): boolean {
    return Object.values(this.cachedObjects.users).some(user => user.role !== UserRole.MESSAGING);
  }
}

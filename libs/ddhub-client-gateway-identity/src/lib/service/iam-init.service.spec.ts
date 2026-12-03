import { Test, TestingModule } from '@nestjs/testing';
import { IamService } from '@dsb-client-gateway/dsb-client-gateway-iam-client';
import { SecretsEngineService } from '@dsb-client-gateway/dsb-client-gateway-secrets-engine';
import { IamInitService } from './iam-init.service';

const iamServiceMock = {
  setup: jest.fn(),
};

const secretsEngineMock = {
  getPrivateKey: jest.fn(),
};

describe('IamInitService', () => {
  let service: IamInitService;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        IamInitService,
        { provide: IamService, useValue: iamServiceMock },
        { provide: SecretsEngineService, useValue: secretsEngineMock },
      ],
    }).compile();

    service = module.get<IamInitService>(IamInitService);
  });

  it('should set up IAM when a private key is available', async () => {
    secretsEngineMock.getPrivateKey.mockResolvedValueOnce('private-key');

    await service.onModuleInit();

    expect(iamServiceMock.setup).toBeCalledTimes(1);
    expect(iamServiceMock.setup).toBeCalledWith('private-key');
  });

  it('should skip IAM setup without error when no private key is available (e.g. vault sealed)', async () => {
    secretsEngineMock.getPrivateKey.mockResolvedValueOnce(null);

    await expect(service.onModuleInit()).resolves.toBeUndefined();

    expect(iamServiceMock.setup).not.toBeCalled();
  });
});

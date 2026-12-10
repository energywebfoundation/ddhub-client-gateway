import { execFileSync } from 'child_process';
import { mkdtempSync, readFileSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { HttpStatus } from '@nestjs/common';
import {
  DsbClientGatewayErrors,
  ValidationException,
} from '@dsb-client-gateway/dsb-client-gateway-errors';
import { Test, TestingModule } from '@nestjs/testing';
import { CertificateService } from './certificate.service';
import { SecretsEngineService } from '@dsb-client-gateway/dsb-client-gateway-secrets-engine';
import { TlsAgentService } from '@dsb-client-gateway/ddhub-client-gateway-tls-agent';
import { ConfigService } from '@nestjs/config';
import {
  Events,
  EventsService,
} from '@dsb-client-gateway/ddhub-client-gateway-events';

/**
 * Generates a throwaway self-signed certificate and key for the test run.
 * Nothing is committed: the files live in a temporary directory.
 */
const generateCertificate = (): { certificate: string; privateKey: string } => {
  const dir = mkdtempSync(join(tmpdir(), 'cgw-cert-test-'));
  const keyPath = join(dir, 'key.pem');
  const certPath = join(dir, 'cert.pem');

  try {
    execFileSync(
      'openssl',
      [
        'req',
        '-x509',
        '-newkey',
        'rsa:2048',
        '-nodes',
        '-keyout',
        keyPath,
        '-out',
        certPath,
        '-days',
        '1',
        '-subj',
        '/CN=cgw-test',
      ],
      { stdio: 'ignore' }
    );

    return {
      certificate: readFileSync(certPath, 'utf8'),
      privateKey: readFileSync(keyPath, 'utf8'),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

const toFile = (content: string): Express.Multer.File =>
  ({ buffer: Buffer.from(content) } as Express.Multer.File);

const mockSecretsEngineService = {
  setCertificateDetails: jest.fn(),
};

const mockTlsAgentService = {
  get: jest.fn(),
  create: jest.fn(),
};

const mockConfigService = {
  get: jest.fn(),
};

const mockEventsService = {
  triggerEvent: jest.fn(),
  emitEvent: jest.fn(),
};

describe('CertificateService', () => {
  let service: CertificateService;
  let error: Error | null;
  let result: unknown;

  beforeEach(async () => {
    jest.resetAllMocks();

    error = null;
    result = null;

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CertificateService,
        {
          provide: SecretsEngineService,
          useValue: mockSecretsEngineService,
        },
        {
          provide: TlsAgentService,
          useValue: mockTlsAgentService,
        },
        {
          provide: ConfigService,
          useValue: mockConfigService,
        },
        {
          provide: EventsService,
          useValue: mockEventsService,
        },
      ],
    }).compile();

    service = module.get<CertificateService>(CertificateService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('isMTLSConfigured()', () => {
    describe('should return true for disabled mTLS', () => {
      beforeEach(async () => {
        mockConfigService.get = jest.fn().mockImplementationOnce(() => false);

        try {
          result = await service.isMTLSConfigured();
        } catch (e) {
          error = e;
        }
      });

      it('should call config service to obtain mTLS information', () => {
        expect(mockConfigService.get).toBeCalledTimes(1);
        expect(mockConfigService.get).toBeCalledWith('MTLS_ENABLED');
      });

      it('should not call tls agent service', () => {
        expect(mockTlsAgentService.get).toBeCalledTimes(0);
      });

      it('should execute', () => {
        expect(error).toBeNull();
        expect(result).toBeTruthy();
      });
    });

    describe('should return true for created agent', () => {
      beforeEach(async () => {
        mockConfigService.get = jest.fn().mockImplementationOnce(() => true);

        mockTlsAgentService.get = jest.fn().mockImplementationOnce(() => {
          return {
            id: 1, // we don't need to return anything special here as it's not validated in code
          };
        });

        try {
          result = await service.isMTLSConfigured();
        } catch (e) {
          error = e;
        }
      });

      it('should call config service to obtain mTLS information', () => {
        expect(mockConfigService.get).toBeCalledTimes(1);
        expect(mockConfigService.get).toBeCalledWith('MTLS_ENABLED');
      });

      it('should call tls agent service', () => {
        expect(mockTlsAgentService.get).toBeCalledTimes(1);
      });

      it('should execute', () => {
        expect(error).toBeNull();
        expect(result).toBeTruthy();
      });
    });
  });

  describe('configureMTLS()', () => {
    describe('should create agent', () => {
      beforeEach(async () => {
        mockTlsAgentService.create = jest
          .fn()
          .mockImplementationOnce(async () => null);

        mockTlsAgentService.get = jest.fn().mockImplementationOnce(async () => {
          return {
            id: 1, // we don't need to return anything special here as it's not validated in code
          };
        });

        try {
          result = await service.configureMTLS();
        } catch (e) {
          error = e;
        }
      });

      it('should execute', () => {
        expect(error).toBeNull();
        expect(result).toBeTruthy();
      });

      it('should call create agent', () => {
        expect(mockTlsAgentService.create).toBeCalledTimes(1);
      });

      it('should call get agent after creation', () => {
        expect(mockTlsAgentService.get).toBeCalledTimes(1);
      });
    });
  });

  describe('save()', () => {
    const first = generateCertificate();
    const second = generateCertificate();

    describe('should save certificate', () => {
      beforeEach(async () => {
        try {
          await service.save(
            toFile(first.certificate),
            toFile(first.privateKey),
            toFile(second.certificate)
          );
        } catch (e) {
          error = e;
        }
      });

      it('should execute', () => {
        expect(error).toBeNull();
      });

      it('should store certificate information in secrets engine', () => {
        expect(mockSecretsEngineService.setCertificateDetails).toBeCalledTimes(
          1
        );
        expect(mockSecretsEngineService.setCertificateDetails).toBeCalledWith({
          caCertificate: second.certificate,
          certificate: first.certificate,
          privateKey: first.privateKey,
        });
      });

      it('should emit events', () => {
        expect(mockEventsService.triggerEvent).toBeCalledTimes(1);
        expect(mockEventsService.triggerEvent).toBeCalledWith(
          Events.CERTIFICATE_CHANGED
        );

        expect(mockEventsService.emitEvent).toBeCalledTimes(1);
        expect(mockEventsService.emitEvent).toBeCalledWith(
          Events.CERTIFICATE_CHANGED
        );
      });
    });

    describe.each([
      {
        name: 'the certificate is not a PEM certificate',
        files: () => [toFile('not a certificate'), toFile(first.privateKey)],
        message: 'certificate is not a valid PEM certificate',
      },
      {
        name: 'the private key is not a PEM private key',
        files: () => [toFile(first.certificate), toFile('not a key')],
        message: 'privateKey is not a valid PEM private key without a password',
      },
      {
        name: 'the private key belongs to another certificate',
        files: () => [toFile(first.certificate), toFile(second.privateKey)],
        message: 'privateKey does not match the certificate',
      },
      {
        name: 'the CA certificate is not a PEM certificate',
        files: () => [
          toFile(first.certificate),
          toFile(first.privateKey),
          toFile('not a certificate'),
        ],
        message: 'caCertificate is not a valid PEM certificate',
      },
    ])('should reject the upload when $name', ({ files, message }) => {
      beforeEach(async () => {
        const [certificate, privateKey, caCertificate] = files();

        try {
          await service.save(certificate, privateKey, caCertificate);
        } catch (e) {
          error = e;
        }
      });

      it('should throw a 400 validation error', () => {
        expect(error).toBeInstanceOf(ValidationException);
        expect(error).toMatchObject({
          code: DsbClientGatewayErrors.VALIDATION_FAILED,
          httpCode: HttpStatus.BAD_REQUEST,
          additionalDetails: { errors: [message] },
        });
      });

      it('should not store anything', () => {
        expect(mockSecretsEngineService.setCertificateDetails).toBeCalledTimes(
          0
        );
      });

      it('should not emit events', () => {
        expect(mockEventsService.triggerEvent).toBeCalledTimes(0);
        expect(mockEventsService.emitEvent).toBeCalledTimes(0);
      });
    });
  });
});

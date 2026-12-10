import { createPrivateKey, KeyObject, X509Certificate } from 'crypto';
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { SecretsEngineService } from '@dsb-client-gateway/dsb-client-gateway-secrets-engine';
import 'multer';
import { TlsAgentService } from '@dsb-client-gateway/ddhub-client-gateway-tls-agent';
import { ConfigService } from '@nestjs/config';
import { Agent } from 'https';
import {
  Events,
  EventsService,
} from '@dsb-client-gateway/ddhub-client-gateway-events';
import { ValidationException } from '@dsb-client-gateway/dsb-client-gateway-errors';

@Injectable()
export class CertificateService {
  protected readonly logger = new Logger(CertificateService.name);

  constructor(
    protected readonly secretsEngineService: SecretsEngineService,
    protected readonly tlsAgentService: TlsAgentService,
    protected readonly configService: ConfigService,
    protected readonly eventsService: EventsService
  ) {}

  public async isMTLSConfigured(): Promise<boolean> {
    if (!this.configService.get<boolean>('MTLS_ENABLED')) {
      this.logger.debug('mTLS disabled');

      return true;
    }

    const agent: Agent | undefined = this.tlsAgentService.get();

    if (agent) {
      this.logger.debug('mTLS Agent configured, bypass');

      return true;
    }
    return false;
  }

  public async configureMTLS(): Promise<boolean> {
    this.logger.debug('attempting to configure mTLS Agent');

    await this.tlsAgentService.create();

    const agentAfterCreation: Agent | undefined = this.tlsAgentService.get();

    return !!agentAfterCreation;
  }

  public async save(
    cert: Express.Multer.File,
    privateKey: Express.Multer.File,
    caCertificate?: Express.Multer.File
  ): Promise<void> {
    const certificateString = this.readUploadedFile(cert, 'certificate');
    const privateKeyString = this.readUploadedFile(privateKey, 'privateKey');
    const caCertificateString = caCertificate
      ? this.readUploadedFile(caCertificate, 'caCertificate')
      : null;

    this.validateCertificateFiles(
      certificateString,
      privateKeyString,
      caCertificateString
    );

    await this.secretsEngineService.setCertificateDetails({
      caCertificate: caCertificateString,
      certificate: certificateString,
      privateKey: privateKeyString,
    });

    await this.eventsService.triggerEvent(Events.CERTIFICATE_CHANGED);
    await this.eventsService.emitEvent(Events.CERTIFICATE_CHANGED);
  }

  /**
   * Rejects files that would only fail later, when the gateway connects to
   * the Message Broker: unreadable PEM content, a password-protected key, or a
   * private key that does not belong to the certificate.
   */
  protected validateCertificateFiles(
    certificate: string,
    privateKey: string,
    caCertificate: string | null
  ): void {
    let parsedCertificate: X509Certificate;
    let parsedPrivateKey: KeyObject;

    try {
      parsedCertificate = new X509Certificate(certificate);
    } catch {
      throw new ValidationException(['certificate is not a valid PEM certificate']);
    }

    try {
      parsedPrivateKey = createPrivateKey(privateKey);
    } catch {
      throw new ValidationException(['privateKey is not a valid PEM private key without a password']);
    }

    if (!parsedCertificate.checkPrivateKey(parsedPrivateKey)) {
      throw new ValidationException(['privateKey does not match the certificate']);
    }

    if (caCertificate !== null) {
      try {
        new X509Certificate(caCertificate);
      } catch {
        throw new ValidationException(['caCertificate is not a valid PEM certificate']);
      }
    }
  }

  private readUploadedFile(
    file: Express.Multer.File,
    fieldName: string
  ): string {
    if (!file?.buffer) {
      throw new BadRequestException(
        `Uploaded ${fieldName} file is empty or unreadable`
      );
    }

    return file.buffer.toString('utf8');
  }
}

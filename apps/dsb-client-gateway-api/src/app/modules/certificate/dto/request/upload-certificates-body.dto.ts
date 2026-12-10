import { ApiProperty } from '@nestjs/swagger';

/**
 * Swagger-only description of the multipart form accepted by
 * `POST /certificate`. The files themselves are read by
 * `FileFieldsInterceptor` in the controller, not by this DTO.
 */
export class UploadCertificateBodyDto {
  @ApiProperty({
    type: 'string',
    format: 'binary',
    description: [
      'The certificate of the gateway in PEM format (it starts with `-----BEGIN CERTIFICATE-----`), usually a `.pem` file. Required.',
    ].join('\n'),
  })
  certificate: string;

  @ApiProperty({
    type: 'string',
    format: 'binary',
    description: [
      'The private key that belongs to `certificate`, in PEM format without a password, usually a `.key` file. Required. It is stored securely and never returned by the API.',
    ].join('\n'),
  })
  privateKey: string;

  @ApiProperty({
    type: 'string',
    format: 'binary',
    required: false,
    description: [
      'Optional CA certificate in PEM format, usually a `.crt` file. Only for a Message Broker with a private certificate authority.',
      '- Leaving it out removes one uploaded earlier.',
    ].join('\n'),
  })
  caCertificate: string;
}

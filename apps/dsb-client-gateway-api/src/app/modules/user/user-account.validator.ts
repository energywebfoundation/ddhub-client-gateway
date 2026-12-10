import { ValidationException } from '@dsb-client-gateway/dsb-client-gateway-errors';

export const USERNAME_MIN_LENGTH = 4;
export const USERNAME_MAX_LENGTH = 64;
export const PASSWORD_MIN_LENGTH = 4;
export const PASSWORD_MAX_LENGTH = 128;

const assertLength = (
  field: string,
  value: unknown,
  min: number,
  max: number
): void => {
  if (typeof value !== 'string' || value.length < min || value.length > max) {
    throw new ValidationException([
      `${field} must be a string of ${min} to ${max} characters`,
    ]);
  }
};

/**
 * Applies the same username and password limits as login, so an account
 * cannot be created or changed into one that can never log in.
 */
export const assertUserAccountFields = (
  username: unknown,
  password: unknown
): void => {
  assertLength('username', username, USERNAME_MIN_LENGTH, USERNAME_MAX_LENGTH);
  assertLength('password', password, PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH);
};

export const assertPasswordField = (password: unknown): void => {
  assertLength('password', password, PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH);
};

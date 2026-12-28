import pino, { type DestinationStream, type Logger } from "pino";

export interface LoggerOptions {
  service: string;
  level?: string;
  env?: string;
  destination?: DestinationStream;
}

const REDACT = {
  paths: [
    "password",
    "*.password",
    "*.*.password",
    "*.*.*.password",
    "token",
    "*.token",
    "*.*.token",
    "*.*.*.token",
    "authorization",
    "*.authorization",
    "*.*.authorization",
    "*.*.*.authorization",
    "headers.authorization",
    "req.headers.authorization",
    "cookie",
    "*.cookie",
    "*.*.cookie",
    "*.*.*.cookie",
    "set-cookie",
    "*.set-cookie",
    "*.*.set-cookie",
    "*.*.*.set-cookie",
    "secret",
    "*.secret",
    "*.*.secret",
    "*.*.*.secret",
    "config",
    "*.config",
    "api_key",
    "*.api_key",
    "*.*.api_key",
    "*.*.*.api_key",
    "apiKey",
    "*.apiKey",
    "*.*.apiKey",
    "*.*.*.apiKey",
    "key_hash",
    "*.key_hash",
    "*.*.key_hash",
    "*.*.*.key_hash",
    "password_hash",
    "*.password_hash",
    "*.*.password_hash",
    "*.*.*.password_hash",
  ],
  censor: "[redacted]",
};

export function createLogger(options: LoggerOptions): Logger {
  return pino(
    {
      level: options.level ?? "info",
      base: {
        service: options.service,
        ...(options.env === undefined ? {} : { env: options.env }),
      },
      redact: REDACT,
      timestamp: pino.stdTimeFunctions.isoTime,
    },
    options.destination,
  );
}

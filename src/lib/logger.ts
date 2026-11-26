import pino from "pino";

const level = process.env.LOG_LEVEL ?? "info";

export const logger = pino({
  level,
  redact: {
    paths: [
      "req.headers.authorization",
      "req.headers['private-token']",
      "req.headers['x-gitlab-token']",
      "req.headers.cookie",
      "*.token",
      "*.secret",
      "*.password",
      "*.secretKey",
      "*.clientSecret",
      "*.variables.*.value",
    ],
    censor: "[REDACTED]",
  },
});

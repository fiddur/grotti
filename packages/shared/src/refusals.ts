export const refusals = {
  bad_request: 400,
  not_signed_in: 401,
  not_allowed: 403,
  not_found: 404,
  conflict: 409,
  deleted: 410,
  too_large: 413,
  app_too_old: 426,
  too_many: 429,
  failed: 500,
  not_built: 501,
  other_server_failed: 502,
} as const

export type RefusalCode = keyof typeof refusals

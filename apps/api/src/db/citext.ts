import { customType } from 'drizzle-orm/pg-core';

// Postgres CITEXT type (case-insensitive text)
export const citext = customType<{ data: string }>({
  dataType() {
    return 'citext';
  },
});

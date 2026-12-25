import type { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1766500000000 implements MigrationInterface {
  name = 'InitialSchema1766500000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query('CREATE EXTENSION IF NOT EXISTS "pgcrypto"');
    await q.query(`
      CREATE TABLE users (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        email varchar(320) NOT NULL UNIQUE,
        "passwordHash" text NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now()
      )`);
    await q.query(`
      CREATE TABLE refresh_tokens (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        "tokenHash" varchar(64) NOT NULL UNIQUE,
        "expiresAt" timestamptz NOT NULL,
        "usedAt" timestamptz,
        "revokedAt" timestamptz
      )`);
    await q.query('CREATE INDEX refresh_tokens_user ON refresh_tokens ("userId")');
    await q.query(`
      CREATE TABLE meetings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        title varchar(200) NOT NULL,
        notes text NOT NULL DEFAULT '',
        bookmarks integer[] NOT NULL DEFAULT '{}',
        seconds integer NOT NULL,
        "audioFileName" varchar(100) NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "deletedAt" timestamptz
      )`);
    await q.query('CREATE INDEX meetings_user_created ON meetings ("userId", "createdAt" DESC)');
    await q.query(`
      CREATE TABLE transcript_lines (
        id serial PRIMARY KEY,
        "meetingId" uuid NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
        sequence integer NOT NULL,
        track varchar(6) NOT NULL,
        "startSeconds" double precision NOT NULL,
        text text NOT NULL,
        error text
      )`);
    await q.query(
      'CREATE INDEX transcript_lines_meeting ON transcript_lines ("meetingId", sequence)',
    );
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query('DROP TABLE transcript_lines');
    await q.query('DROP TABLE meetings');
    await q.query('DROP TABLE refresh_tokens');
    await q.query('DROP TABLE users');
  }
}

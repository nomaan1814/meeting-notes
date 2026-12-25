import type { MigrationInterface, QueryRunner } from 'typeorm';

export class NotesAndTranscriptStatus1766600000000 implements MigrationInterface {
  name = 'NotesAndTranscriptStatus1766600000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE meetings
        ADD COLUMN "aiNotesStatus" varchar(12) NOT NULL DEFAULT 'pending',
        ADD COLUMN "aiNotes" jsonb,
        ADD COLUMN "aiNotesGeneratedAt" timestamptz,
        ADD COLUMN "transcriptStatus" varchar(12) NOT NULL DEFAULT 'ready',
        ADD COLUMN "transcribeDone" integer,
        ADD COLUMN "transcribeTotal" integer`);
    // Meetings made before this: say what their transcript really is
    await q.query(`
      UPDATE meetings m SET "transcriptStatus" = 'missing'
      WHERE NOT EXISTS (
        SELECT 1 FROM transcript_lines t WHERE t."meetingId" = m.id AND t.error IS NULL AND btrim(t.text) <> '')`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
      ALTER TABLE meetings
        DROP COLUMN "aiNotesStatus", DROP COLUMN "aiNotes", DROP COLUMN "aiNotesGeneratedAt",
        DROP COLUMN "transcriptStatus", DROP COLUMN "transcribeDone", DROP COLUMN "transcribeTotal"`);
  }
}

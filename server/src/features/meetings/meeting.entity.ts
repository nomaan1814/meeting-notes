import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { TranscriptLine } from './transcript-line.entity';

@Entity('meetings')
export class Meeting {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text', default: '' })
  notes: string;

  /** Seconds from the start of the meeting */
  @Column({ type: 'integer', array: true, default: () => "'{}'" })
  bookmarks: number[];

  @Column({ type: 'integer' })
  seconds: number;

  /** The file in AUDIO_DIR. The audio itself is not in the database. */
  @Column({ type: 'varchar', length: 100 })
  audioFileName: string;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  /** Set when the meeting is in the trash */
  @Column({ type: 'timestamptz', nullable: true })
  deletedAt: Date | null;

  @OneToMany(() => TranscriptLine, (line) => line.meeting)
  lines: TranscriptLine[];
}

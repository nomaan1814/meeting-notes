import { Column, Entity, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { Meeting } from './meeting.entity';

@Entity('transcript_lines')
export class TranscriptLine {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ type: 'uuid' })
  meetingId: string;

  @ManyToOne(() => Meeting, (meeting) => meeting.lines, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'meetingId' })
  meeting: Meeting;

  @Column({ type: 'integer' })
  sequence: number;

  @Column({ type: 'varchar', length: 6 })
  track: 'mic' | 'system' | 'mixed';

  @Column({ type: 'double precision' })
  startSeconds: number;

  @Column({ type: 'text' })
  text: string;

  @Column({ type: 'text', nullable: true })
  error: string | null;
}

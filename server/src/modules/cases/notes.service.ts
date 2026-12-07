/** Internal notes: for the firm only, never for the portal. */
import type { CaseNote as CaseNoteDto, CreateCaseNote, Paginated } from '@casebridge/shared';
import { AppError } from '../../middleware/errors.js';
import { forbidden, loadCase, type CaseActor } from './access.js';
import { toNoteDto, userNames } from './dto.js';
import { CaseNoteModel } from './notes.model.js';
import { recordCase } from './record.js';

export function createNoteService() {
  return {
    async list(
      caseId: string,
      { page, limit }: { page: number; limit: number },
      actor: CaseActor,
    ): Promise<Paginated<CaseNoteDto>> {
      const record = await loadCase(caseId, actor);
      await recordCase(actor, 'case.notes.view', record._id);
      const filter = { caseId: record._id, isActive: true };
      const [notes, total] = await Promise.all([
        CaseNoteModel.find(filter)
          .sort({ createdAt: -1, _id: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .lean(),
        CaseNoteModel.countDocuments(filter),
      ]);
      const names = await userNames(notes.map((note) => note.authorId));
      return { items: notes.map((n) => toNoteDto(n, names, actor)), page, limit, total };
    },

    async add(caseId: string, input: CreateCaseNote, actor: CaseActor): Promise<CaseNoteDto> {
      const record = await loadCase(caseId, actor, { write: true });
      const note = await CaseNoteModel.create({
        caseId: record._id,
        body: input.body,
        authorId: actor.id,
      });
      await recordCase(actor, 'case.note.create', record._id, { noteId: note.id });
      return toNoteDto(note.toObject(), await userNames([actor.id]), actor);
    },

    /** The author or an Admin may take a note off the case. It is kept, not deleted. */
    async hide(noteId: string, actor: CaseActor): Promise<void> {
      const note = await CaseNoteModel.findById(noteId).lean();
      if (!note) throw new AppError(404, 'NOT_FOUND', 'Note not found.');
      await loadCase(note.caseId, actor, { write: true });
      if (actor.role !== 'admin' && note.authorId.toString() !== actor.id) throw forbidden();
      await CaseNoteModel.updateOne({ _id: note._id }, { isActive: false });
      await recordCase(actor, 'case.note.hide', note.caseId, { noteId });
    },
  };
}

export type NoteService = ReturnType<typeof createNoteService>;

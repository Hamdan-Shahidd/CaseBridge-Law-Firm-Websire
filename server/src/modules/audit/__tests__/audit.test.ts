import { describe, expect, it } from 'vitest';
import { useTestDatabase } from '../../../test/db.js';
import { AuditLogModel } from '../model.js';
import { audit } from '../service.js';

useTestDatabase();

describe('audit log', () => {
  it('records who did what to which record', async () => {
    await audit({
      action: 'user.view',
      userId: '000000000000000000000001',
      entity: 'user',
      entityId: '000000000000000000000002',
      ip: '127.0.0.1',
    });

    const entry = await AuditLogModel.findOne().lean();
    expect(entry).toMatchObject({ action: 'user.view', entity: 'user', ip: '127.0.0.1' });
    expect(entry?.at).toBeInstanceOf(Date);
  });

  it('cannot be changed or deleted through the model', async () => {
    await audit({ action: 'auth.login', entity: 'user' });
    const entry = await AuditLogModel.findOne();

    await expect(AuditLogModel.updateOne({}, { action: 'x' })).rejects.toThrow(/append-only/);
    await expect(AuditLogModel.updateMany({}, { action: 'x' })).rejects.toThrow(/append-only/);
    await expect(AuditLogModel.findOneAndUpdate({}, { action: 'x' })).rejects.toThrow(
      /append-only/,
    );
    await expect(AuditLogModel.deleteOne({})).rejects.toThrow(/append-only/);
    await expect(AuditLogModel.deleteMany({})).rejects.toThrow(/append-only/);
    await expect(AuditLogModel.findOneAndDelete({})).rejects.toThrow(/append-only/);
    await expect(AuditLogModel.replaceOne({}, { action: 'x', entity: 'user' })).rejects.toThrow(
      /append-only/,
    );
    entry!.action = 'changed';
    await expect(entry!.save()).rejects.toThrow(/append-only/);
    await expect(entry!.deleteOne()).rejects.toThrow(/append-only/);

    expect(await AuditLogModel.countDocuments({ action: 'auth.login' })).toBe(1);
  });
});
